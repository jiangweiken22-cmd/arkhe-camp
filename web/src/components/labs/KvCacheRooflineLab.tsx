import React, { useMemo, useState } from 'react';
import { IconCpu, IconShieldCheck } from '@/components/Icons';

export interface KvCacheRooflineLabProps {
  lang: 'zh' | 'en';
}

type ModelPresetId = '7b' | '32b' | '70b';
type WeightPrecisionId = 'fp16' | 'int8' | 'int4';
type KvPrecisionId = 'fp16' | 'fp8';
type HardwarePresetId = 'm4_max_64' | 'rtx_4090_24' | 'a100_80';

interface ModelSpec {
  id: ModelPresetId;
  label: string;
  archNoteZh: string;
  archNoteEn: string;
  paramsB: number;
  layers: number;
  qHeads: number;
  kvHeads: number;
  headDim: number;
  hiddenDim: number;
}

interface HardwareSpec {
  id: HardwarePresetId;
  labelZh: string;
  labelEn: string;
  vramGB: number;
  bandwidthGBs: number;
  fp16Tflops: number;
}

const MODEL_SPECS: Record<ModelPresetId, ModelSpec> = {
  '7b': {
    id: '7b',
    label: '7B (GQA 28L)',
    archNoteZh: '28 层 · 28 Q 头 / 4 KV 头 (7:1 GQA) · head_dim 128',
    archNoteEn: '28 layers · 28 Q / 4 KV heads (7:1 GQA) · head_dim 128',
    paramsB: 7.6,
    layers: 28,
    qHeads: 28,
    kvHeads: 4,
    headDim: 128,
    hiddenDim: 3584,
  },
  '32b': {
    id: '32b',
    label: '32B (GQA 64L)',
    archNoteZh: '64 层 · 40 Q 头 / 8 KV 头 (5:1 GQA) · head_dim 128',
    archNoteEn: '64 layers · 40 Q / 8 KV heads (5:1 GQA) · head_dim 128',
    paramsB: 32.5,
    layers: 64,
    qHeads: 40,
    kvHeads: 8,
    headDim: 128,
    hiddenDim: 5120,
  },
  '70b': {
    id: '70b',
    label: '70B (GQA 80L)',
    archNoteZh: '80 层 · 64 Q 头 / 8 KV 头 (8:1 GQA) · head_dim 128',
    archNoteEn: '80 layers · 64 Q / 8 KV heads (8:1 GQA) · head_dim 128',
    paramsB: 70.6,
    layers: 80,
    qHeads: 64,
    kvHeads: 8,
    headDim: 128,
    hiddenDim: 8192,
  },
};

const HARDWARE_SPECS: Record<HardwarePresetId, HardwareSpec> = {
  m4_max_64: {
    id: 'm4_max_64',
    labelZh: 'Apple M4 Max 64GB',
    labelEn: 'Apple M4 Max 64GB',
    vramGB: 64,
    bandwidthGBs: 546,
    fp16Tflops: 54,
  },
  rtx_4090_24: {
    id: 'rtx_4090_24',
    labelZh: 'RTX 4090 24GB',
    labelEn: 'RTX 4090 24GB',
    vramGB: 24,
    bandwidthGBs: 1008,
    fp16Tflops: 165,
  },
  a100_80: {
    id: 'a100_80',
    labelZh: 'NVIDIA A100 80GB',
    labelEn: 'NVIDIA A100 80GB',
    vramGB: 80,
    bandwidthGBs: 2039,
    fp16Tflops: 312,
  },
};

const CONTEXT_STEPS = [2048, 4096, 8192, 16384, 32768, 65536, 131072];

const WEIGHT_BYTES: Record<WeightPrecisionId, number> = {
  fp16: 2.0,
  int8: 1.0,
  int4: 0.5,
};

const KV_BYTES: Record<KvPrecisionId, number> = {
  fp16: 2.0,
  fp8: 1.0,
};

function formatContextLabel(tokens: number): string {
  return `${Math.round(tokens / 1024)}K`;
}

export const KvCacheRooflineLab: React.FC<KvCacheRooflineLabProps> = ({ lang }) => {
  const t = (zh: string, en: string) => (lang === 'en' ? en : zh);

  const [modelId, setModelId] = useState<ModelPresetId>('32b');
  const [weightPrec, setWeightPrec] = useState<WeightPrecisionId>('int4');
  const [kvPrec, setKvPrec] = useState<KvPrecisionId>('fp16');
  const [contextIdx, setContextIdx] = useState<number>(3); // 16384 (16K)
  const [batchSize, setBatchSize] = useState<number>(8);
  const [hwId, setHwId] = useState<HardwarePresetId>('m4_max_64');

  const model = MODEL_SPECS[modelId];
  const hw = HARDWARE_SPECS[hwId];
  const seqLen = CONTEXT_STEPS[contextIdx] ?? 16384;

  const metrics = useMemo(() => {
    const GIB = 1024 * 1024 * 1024;
    const wBytes = WEIGHT_BYTES[weightPrec];
    const kBytes = KV_BYTES[kvPrec];

    // Exact model weight memory & KV-cache memory
    const weightBytesTotal = model.paramsB * 1e9 * wBytes;
    const kvBytesTotal =
      2 * model.layers * model.kvHeads * model.headDim * seqLen * batchSize * kBytes;

    const weightsGB = weightBytesTotal / GIB;
    const kvGB = kvBytesTotal / GIB;
    const runtimeOverheadGB = 0.8 + weightsGB * 0.04;
    const totalGB = weightsGB + kvGB + runtimeOverheadGB;
    const isOom = totalGB > hw.vramGB;
    const headroomGB = hw.vramGB - totalGB;
    const kvSharePct = totalGB > 0 ? (kvGB / totalGB) * 100 : 0;

    // Roofline physics (using ~75% sustained compute utilization & ~82% sustained HBM BW)
    const effPeakTflops = hw.fp16Tflops * 0.75;
    const effBwGBs = hw.bandwidthGBs * 0.82;
    const ridgePoint = (hw.fp16Tflops * 1000) / hw.bandwidthGBs; // FLOPs / Byte

    // Prefill: process batch * seqLen tokens in parallel
    // Linear projections 2 * N * B * S + attention 4 * L * B * S^2 * Q * D
    const prefillFlops =
      2 * model.paramsB * 1e9 * batchSize * seqLen +
      4 * model.layers * batchSize * seqLen * seqLen * model.qHeads * model.headDim;
    const prefillBytes = weightBytesTotal + kvBytesTotal;
    const prefillAI = prefillFlops / Math.max(1, prefillBytes);
    const prefillTflops = Math.min(effPeakTflops, (effBwGBs * prefillAI) / 1000);
    const ttftMs = (prefillFlops / (prefillTflops * 1e12)) * 1000;
    const prefillBound: 'compute' | 'memory' = prefillAI >= ridgePoint ? 'compute' : 'memory';

    // Decode: 1 new token per sequence in batch; must stream all weights + full KV cache
    const decodeFlops =
      2 * model.paramsB * 1e9 * batchSize +
      4 * model.layers * batchSize * seqLen * model.qHeads * model.headDim;
    const decodeBytes = weightBytesTotal + kvBytesTotal;
    const decodeAI = decodeFlops / Math.max(1, decodeBytes);
    const decodeTflops = Math.min(effPeakTflops, (effBwGBs * decodeAI) / 1000);
    const decodeStepSec = decodeFlops / (decodeTflops * 1e12);
    const decodeTokPerSecPerUser = 1 / Math.max(1e-6, decodeStepSec);
    const decodeAggregateTokPerSec = batchSize * decodeTokPerSecPerUser;
    const decodeBound: 'compute' | 'memory' = decodeAI >= ridgePoint ? 'compute' : 'memory';

    return {
      weightsGB,
      kvGB,
      runtimeOverheadGB,
      totalGB,
      isOom,
      headroomGB,
      kvSharePct,
      ridgePoint,
      prefillAI,
      prefillTflops,
      ttftMs,
      prefillBound,
      decodeAI,
      decodeTflops,
      decodeTokPerSecPerUser,
      decodeAggregateTokPerSec,
      decodeBound,
    };
  }, [model, hw, weightPrec, kvPrec, seqLen, batchSize]);

  // SVG Roofline log-log projection
  const svgW = 540;
  const svgH = 268;
  const padL = 54;
  const padR = 20;
  const padT = 20;
  const padB = 40;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const minLogX = Math.log10(0.25);
  const maxLogX = Math.log10(4096);
  const minLogY = Math.log10(0.1);
  const maxLogY = Math.log10(600);

  const mapX = (ai: number) => {
    const clamped = Math.max(0.25, Math.min(4096, ai));
    return padL + ((Math.log10(clamped) - minLogX) / (maxLogX - minLogX)) * plotW;
  };
  const mapY = (tflops: number) => {
    const clamped = Math.max(0.1, Math.min(600, tflops));
    return padT + (1 - (Math.log10(clamped) - minLogY) / (maxLogY - minLogY)) * plotH;
  };

  const ridgeX = mapX(metrics.ridgePoint);
  const roofPeakY = mapY(hw.fp16Tflops);
  const leftEdgeY = mapY((hw.bandwidthGBs * 0.25) / 1000);
  const decodeX = mapX(metrics.decodeAI);
  const decodeY = mapY(metrics.decodeTflops);
  const prefillX = mapX(metrics.prefillAI);
  const prefillY = mapY(metrics.prefillTflops);

  // Stacked VRAM bar percentages scaled to max(vramGB, totalGB)
  const vramScaleMax = Math.max(hw.vramGB, metrics.totalGB) * 1.05;
  const wPct = (metrics.weightsGB / vramScaleMax) * 100;
  const kvPct = (metrics.kvGB / vramScaleMax) * 100;
  const ohPct = (metrics.runtimeOverheadGB / vramScaleMax) * 100;
  const capPct = (hw.vramGB / vramScaleMax) * 100;

  return (
    <div className="ai-labs-container" data-testid="lab-kv-roofline">
      {/* Header */}
      <div className="section-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 10,
          }}
        >
          <div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="chip chip-ai-core">
                <IconCpu size={13} /> {t('实验 03 · 推理系统显存与 Roofline 瓶颈', 'Lab 03 · KV-Cache & Roofline')}
              </span>
              <span className="chip num">KV = 2 * L * H_kv * D * S * B * bytes</span>
            </div>
            <h2 className="h2" style={{ marginTop: 8 }}>
              {t(
                'KV-Cache 显存爆炸、量化与 Roofline 性能天花板实验室',
                'KV-Cache VRAM, Quantization & Roofline Bottleneck Lab',
              )}
            </h2>
            <p className="small muted" style={{ marginTop: 4, maxWidth: '80ch' }}>
              {t(
                '自由组合模型尺寸、权重/KV 量化精度、上下文长度、并发 Batch 与芯片硬件，实时测算显存是否 OOM，并在对数坐标 Roofline 图上直接看清 Prefill（算力瓶颈）与 Decode（访存带宽瓶颈）的本质分野。',
                'Configure model scale, weight and KV quantization, context length, batch size, and accelerator hardware to detect OOM cliffs and plot Prefill vs Decode live on a log-log Roofline chart.',
              )}
            </p>
          </div>
          <span
            className={`chip num ${metrics.isOom ? 'chip-caution' : 'chip-evidence'}`}
            style={
              metrics.isOom
                ? {
                    background: '#fdebeb',
                    borderColor: '#e5383b',
                    color: '#b4232a',
                    fontWeight: 700,
                  }
                : undefined
            }
            data-testid="kv-oom-badge"
          >
            {metrics.isOom
              ? t(
                  `显存溢出 OOM (+${Math.abs(metrics.headroomGB).toFixed(1)} GB)`,
                  `OOM Overflow (+${Math.abs(metrics.headroomGB).toFixed(1)} GB)`,
                )
              : t(
                  `显存充裕 (剩余 ${metrics.headroomGB.toFixed(1)} GB)`,
                  `Fits in VRAM (${metrics.headroomGB.toFixed(1)} GB free)`,
                )}
          </span>
        </div>

        {/* Stacked VRAM Ceiling Bar */}
        <div
          style={{
            background: 'var(--paper)',
            border: '1px solid var(--rule)',
            borderRadius: 'var(--r-sm)',
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
            <span className="xs" style={{ fontWeight: 700 }}>
              {t(
                `总显存占用: ${metrics.totalGB.toFixed(2)} GB / ${hw.vramGB} GB (${t(hw.labelZh, hw.labelEn)})`,
                `Total Memory Footprint: ${metrics.totalGB.toFixed(2)} GB / ${hw.vramGB} GB (${hw.labelEn})`,
              )}
            </span>
            <span className="xs num muted">
              {t('模型权重', 'Weights')} {metrics.weightsGB.toFixed(2)} GB | KV-Cache{' '}
              <strong>{metrics.kvGB.toFixed(2)} GB</strong> ({metrics.kvSharePct.toFixed(1)}%) |{' '}
              {t('运行缓存', 'Workspace')} {metrics.runtimeOverheadGB.toFixed(2)} GB
            </span>
          </div>

          <div
            style={{
              position: 'relative',
              height: 22,
              borderRadius: 8,
              background: 'var(--paper-3)',
              overflow: 'hidden',
              display: 'flex',
            }}
          >
            <div
              style={{
                width: `${wPct}%`,
                background: '#0f5c66',
                height: '100%',
                transition: 'width 180ms ease',
              }}
              title={`Weights: ${metrics.weightsGB.toFixed(2)} GB`}
            />
            <div
              style={{
                width: `${kvPct}%`,
                background: metrics.isOom ? '#e5383b' : '#c84b15',
                height: '100%',
                transition: 'width 180ms ease',
              }}
              title={`KV-Cache: ${metrics.kvGB.toFixed(2)} GB`}
            />
            <div
              style={{
                width: `${ohPct}%`,
                background: '#a9a59b',
                height: '100%',
                transition: 'width 180ms ease',
              }}
              title={`Runtime Overhead: ${metrics.runtimeOverheadGB.toFixed(2)} GB`}
            />
            {/* Hardware VRAM limit marker */}
            <div
              style={{
                position: 'absolute',
                left: `${Math.min(99.5, capPct)}%`,
                top: 0,
                bottom: 0,
                width: 2,
                background: '#18181b',
              }}
              title={`${hw.vramGB} GB Hardware Limit`}
            />
          </div>

          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }} className="xs muted">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: '#0f5c66' }} />
              {t('模型权重', 'Model Weights')}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 2,
                  background: metrics.isOom ? '#e5383b' : '#c84b15',
                }}
              />
              {t('KV-Cache 显存', 'KV-Cache')}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 10, height: 10, borderRadius: 2, background: '#a9a59b' }} />
              {t('激活/运行时开销', 'Runtime Workspace')}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <span style={{ width: 2, height: 11, background: '#18181b' }} />
              {t(`硬件显存红线 (${hw.vramGB} GB)`, `VRAM Ceiling (${hw.vramGB} GB)`)}
            </span>
          </div>
        </div>

        {metrics.isOom && (
          <div
            style={{
              background: '#fdebeb',
              border: '1px solid #f1b5b7',
              borderRadius: 'var(--r-sm)',
              padding: '10px 12px',
              color: '#b4232a',
            }}
            className="xs"
            data-testid="kv-oom-warning-box"
          >
            <strong>{t('OOM 警报: 推理进程将被 CUDA/Metal 强杀。', 'OOM Alert: Inference worker will crash with Out-Of-Memory. ')}</strong>
            {t(
              `当前需求 ${metrics.totalGB.toFixed(1)} GB 超过 ${hw.labelZh} 的 ${hw.vramGB} GB 上限。建议开启权重 INT4、将 KV-Cache 降至 FP8，或缩小并发 Batch / 上下文窗口。`,
              `Required ${metrics.totalGB.toFixed(1)} GB exceeds ${hw.labelEn} (${hw.vramGB} GB). Quantize weights to INT4, switch KV-Cache to FP8, or lower batch/context.`,
            )}
          </div>
        )}
      </div>

      {/* Main Two-Column: Controls & Roofline Chart */}
      <div className="ai-lab-two-col">
        {/* Left: Configuration Controls */}
        <div className="section-card">
          <h3 className="h3">{t('A. 模型架构、量化精度与硬件配置', 'A. Model, Quantization & Hardware Controls')}</h3>

          {/* Model Preset */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="xs" style={{ fontWeight: 700 }}>
              {t('1. 模型参数规模 (真实 GQA 架构)', '1. Model Preset (Real GQA Architecture)')}
            </span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(['7b', '32b', '70b'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`btn btn-sm ${modelId === id ? 'btn-ink' : 'btn-outline'}`}
                  onClick={() => setModelId(id)}
                  data-testid={`kv-model-${id}`}
                >
                  {MODEL_SPECS[id].label}
                </button>
              ))}
            </div>
            <span className="xs muted num">{t(model.archNoteZh, model.archNoteEn)}</span>
          </div>

          {/* Weight & KV Precision */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="xs" style={{ fontWeight: 700 }}>
                {t('2. 权重精度 (Weight)', '2. Weight Precision')}
              </span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(['fp16', 'int8', 'int4'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`btn btn-sm ${weightPrec === p ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => setWeightPrec(p)}
                    data-testid={`kv-weight-${p}`}
                  >
                    {p.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <span className="xs" style={{ fontWeight: 700 }}>
                {t('3. KV-Cache 精度', '3. KV-Cache Precision')}
              </span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(['fp16', 'fp8'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`btn btn-sm ${kvPrec === p ? 'btn-primary' : 'btn-outline'}`}
                    onClick={() => setKvPrec(p)}
                    data-testid={`kv-prec-${p}`}
                  >
                    {p.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Hardware Preset */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="xs" style={{ fontWeight: 700 }}>
              {t('4. 目标推理硬件', '4. Hardware Accelerator')}
            </span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(['m4_max_64', 'rtx_4090_24', 'a100_80'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  className={`btn btn-sm ${hwId === id ? 'btn-ink' : 'btn-outline'}`}
                  onClick={() => setHwId(id)}
                  data-testid={`kv-hw-${id}`}
                >
                  {t(HARDWARE_SPECS[id].labelZh, HARDWARE_SPECS[id].labelEn)}
                </button>
              ))}
            </div>
            <span className="xs muted num" style={{ fontFamily: 'var(--font-mono)' }}>
              VRAM {hw.vramGB} GB | BW {hw.bandwidthGBs} GB/s | Peak {hw.fp16Tflops} TFLOP/s | Ridge{' '}
              {metrics.ridgePoint.toFixed(1)} FLOP/B
            </span>
          </div>

          {/* Sliders: Context Length & Batch Size */}
          <div className="ai-slider-group">
            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>
                  {t('5. 上下文长度 Context Length', '5. Context Length')}
                </span>
                <strong className="num" style={{ fontFamily: 'var(--font-mono)' }}>
                  {formatContextLabel(seqLen)} ({seqLen.toLocaleString()} tokens)
                </strong>
              </span>
              <input
                type="range"
                min={0}
                max={CONTEXT_STEPS.length - 1}
                step={1}
                value={contextIdx}
                onChange={(e) => setContextIdx(Number(e.target.value))}
                data-testid="kv-context-slider"
              />
              <div
                className="xs weak num"
                style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)' }}
              >
                {CONTEXT_STEPS.map((s) => (
                  <span key={s}>{formatContextLabel(s)}</span>
                ))}
              </div>
            </label>

            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>
                  {t('6. 并发请求数 Batch Size', '6. Concurrent Batch Size')}
                </span>
                <strong className="num" style={{ fontFamily: 'var(--font-mono)' }}>
                  {batchSize} {t('路并发', 'seqs')}
                </strong>
              </span>
              <input
                type="range"
                min={1}
                max={64}
                step={1}
                value={batchSize}
                onChange={(e) => setBatchSize(Number(e.target.value))}
                data-testid="kv-batch-slider"
              />
            </label>
          </div>

          {/* Exact Formula Breakdown */}
          <div className="ai-lab-subbox xs num" style={{ fontFamily: 'var(--font-mono)' }}>
            <div>
              weights_GB = {model.paramsB}B * {WEIGHT_BYTES[weightPrec]}B / 1024^3 ={' '}
              <strong>{metrics.weightsGB.toFixed(2)} GB</strong>
            </div>
            <div>
              kv_GB = 2 * {model.layers} * {model.kvHeads} * {model.headDim} * {seqLen} * {batchSize} *{' '}
              {KV_BYTES[kvPrec]}B / 1024^3 = <strong>{metrics.kvGB.toFixed(2)} GB</strong>
            </div>
          </div>
        </div>

        {/* Right: SVG Log-Log Roofline Chart & Latency/Throughput KPIs */}
        <div className="section-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <h3 className="h3">{t('B. Roofline 对数坐标瓶颈图与实测估算', 'B. Log-Log Roofline Chart & Throughput Estimates')}</h3>
            <span className="chip num" style={{ fontFamily: 'var(--font-mono)' }}>
              Ridge = {metrics.ridgePoint.toFixed(0)} FLOP/B
            </span>
          </div>

          {/* 4 KPI cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 8,
            }}
          >
            <div className="ai-lab-subbox">
              <span className="xs muted">{t('预填充首字延迟 (TTFT)', 'Estimated TTFT (Prefill)')}</span>
              <strong className="num" style={{ fontSize: 17, color: 'var(--ai-core-ink)' }} data-testid="kv-ttft-val">
                {metrics.ttftMs >= 1000
                  ? `${(metrics.ttftMs / 1000).toFixed(2)} s`
                  : `${metrics.ttftMs.toFixed(0)} ms`}
              </strong>
              <span className="xs weak num">
                AI = {metrics.prefillAI.toFixed(1)} FLOP/B ({metrics.prefillBound === 'compute' ? t('算力受限', 'Compute-Bound') : t('带宽受限', 'Memory-Bound')})
              </span>
            </div>

            <div className="ai-lab-subbox">
              <span className="xs muted">{t('解码吞吐 (单路 / 系统总计)', 'Decode Throughput (User / Total)')}</span>
              <strong className="num" style={{ fontSize: 17, color: 'var(--signal-ink)' }} data-testid="kv-decode-tps">
                {metrics.decodeTokPerSecPerUser.toFixed(1)} / {metrics.decodeAggregateTokPerSec.toFixed(0)} tok/s
              </strong>
              <span className="xs weak num">
                AI = {metrics.decodeAI.toFixed(2)} FLOP/B ({metrics.decodeBound === 'compute' ? t('算力受限', 'Compute-Bound') : t('带宽受限', 'Memory-Bound')})
              </span>
            </div>
          </div>

          {/* SVG Roofline Log-Log Plot */}
          <div
            style={{
              background: 'var(--paper)',
              border: '1px solid var(--rule)',
              borderRadius: 'var(--r-sm)',
              padding: 8,
            }}
          >
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              style={{ width: '100%', height: 'auto', display: 'block' }}
              role="img"
              aria-label={t('Roofline 对数性能瓶颈图', 'Roofline log-log arithmetic intensity chart')}
            >
              {/* Shaded Regions */}
              <rect
                x={padL}
                y={padT}
                width={Math.max(0, ridgeX - padL)}
                height={plotH}
                fill="#fff4ed"
                fillOpacity={0.75}
              />
              <rect
                x={ridgeX}
                y={padT}
                width={Math.max(0, padL + plotW - ridgeX)}
                height={plotH}
                fill="#eaf5f6"
                fillOpacity={0.75}
              />

              {/* Region Labels */}
              <text x={padL + 8} y={padT + 14} fontSize={10} fontWeight={700} fill="#a63c0e">
                {t('访存带宽受限区 (Memory-Bound)', 'Memory-Bandwidth-Bound')}
              </text>
              <text
                x={svgW - padR - 8}
                y={padT + 14}
                fontSize={10}
                fontWeight={700}
                fill="#0b4951"
                textAnchor="end"
              >
                {t('算力受限区 (Compute-Bound)', 'Compute-Bound')}
              </text>

              {/* Y Grid (log ticks) */}
              {[0.1, 1, 10, 100, 500].map((val) => {
                const gy = mapY(val);
                return (
                  <g key={val}>
                    <line
                      x1={padL}
                      y1={gy}
                      x2={svgW - padR}
                      y2={gy}
                      stroke="#e6e0d5"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padL - 6}
                      y={gy + 3}
                      fontSize={9}
                      fill="#71717a"
                      textAnchor="end"
                      fontFamily="var(--font-mono)"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* X Grid (log ticks) */}
              {[0.5, 1, 4, 16, 64, 256, 1024, 4096].map((val) => {
                const gx = mapX(val);
                return (
                  <g key={val}>
                    <line
                      x1={gx}
                      y1={padT}
                      x2={gx}
                      y2={padT + plotH}
                      stroke="#e6e0d5"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={gx}
                      y={padT + plotH + 14}
                      fontSize={9}
                      fill="#71717a"
                      textAnchor="middle"
                      fontFamily="var(--font-mono)"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* Axes */}
              <line x1={padL} y1={padT} x2={padL} y2={padT + plotH} stroke="#52525b" />
              <line x1={padL} y1={padT + plotH} x2={svgW - padR} y2={padT + plotH} stroke="#52525b" />

              {/* Ridge vertical line */}
              <line
                x1={ridgeX}
                y1={padT}
                x2={ridgeX}
                y2={padT + plotH}
                stroke="#52525b"
                strokeWidth={1.1}
                strokeDasharray="4 4"
              />

              {/* Roofline Ceiling Polyline */}
              <polyline
                fill="none"
                stroke="#18181b"
                strokeWidth={2.4}
                points={`${padL},${leftEdgeY} ${ridgeX},${roofPeakY} ${svgW - padR},${roofPeakY}`}
              />
              <circle cx={ridgeX} cy={roofPeakY} r={3.5} fill="#18181b" />

              {/* Decode operating point */}
              <line
                x1={decodeX}
                y1={decodeY}
                x2={decodeX}
                y2={padT + plotH}
                stroke="#c84b15"
                strokeDasharray="2 2"
                strokeOpacity={0.6}
              />
              <circle cx={decodeX} cy={decodeY} r={6} fill="#c84b15" stroke="#ffffff" strokeWidth={1.8} />
              <text
                x={Math.min(svgW - padR - 86, decodeX + 9)}
                y={Math.max(padT + 28, decodeY - 8)}
                fontSize={10}
                fontWeight={700}
                fill="#a63c0e"
                fontFamily="var(--font-mono)"
              >
                Decode ({metrics.decodeAI.toFixed(1)})
              </text>

              {/* Prefill operating point */}
              <line
                x1={prefillX}
                y1={prefillY}
                x2={prefillX}
                y2={padT + plotH}
                stroke="#0f5c66"
                strokeDasharray="2 2"
                strokeOpacity={0.6}
              />
              <circle cx={prefillX} cy={prefillY} r={6} fill="#0f5c66" stroke="#ffffff" strokeWidth={1.8} />
              <text
                x={Math.max(padL + 10, prefillX - 10)}
                y={Math.min(padT + plotH - 10, prefillY + 18)}
                fontSize={10}
                fontWeight={700}
                fill="#0b4951"
                textAnchor="end"
                fontFamily="var(--font-mono)"
              >
                Prefill ({metrics.prefillAI > 999 ? `${(metrics.prefillAI / 1000).toFixed(1)}k` : metrics.prefillAI.toFixed(0)})
              </text>

              {/* Axis Titles */}
              <text
                x={padL + plotW / 2}
                y={svgH - 6}
                fontSize={10}
                fontWeight={700}
                fill="#52525b"
                textAnchor="middle"
              >
                {t('算术强度 Arithmetic Intensity (FLOPs / Byte, 对数轴)', 'Arithmetic Intensity (FLOPs / Byte, log10)')}
              </text>
              <text
                x={14}
                y={padT + plotH / 2}
                fontSize={10}
                fontWeight={700}
                fill="#52525b"
                textAnchor="middle"
                transform={`rotate(-90, 14, ${padT + plotH / 2})`}
              >
                TFLOP/s (log10)
              </text>
            </svg>
          </div>

          <div className="ai-lab-evidence-box xs" style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
            <IconShieldCheck size={15} />
            <span>
              {t(
                `系统洞察: Decode 每吐 1 个 token 都必须把 ${metrics.weightsGB.toFixed(1)} GB 权重与 ${metrics.kvGB.toFixed(1)} GB KV-Cache 从显存搬一遍，因此落在左侧“访存带宽受限区”。增大并发 Batch 能摊薄权重搬运、把 Decode 点往右推，但长上下文下 KV-Cache 会先撞上显存红线。`,
                `Systems insight: Every Decode token streams ${metrics.weightsGB.toFixed(1)} GB of weights plus ${metrics.kvGB.toFixed(1)} GB of KV-Cache from HBM, pinning Decode in the memory-bound zone. Larger batch sizes amortize weight reads and push Decode rightward until KV-Cache hits the VRAM wall.`,
              )}
            </span>
          </div>
        </div>
      </div>

      <footer className="xs weak" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <span>
          {t(
            '开源许可署名: Reference: harvard-edge/cs249r_book/mlsysim (Apache-2.0) & datawhalechina/hugging-infra (CC BY 4.0).',
            'Attribution: Reference: harvard-edge/cs249r_book/mlsysim (Apache-2.0) & datawhalechina/hugging-infra (CC BY 4.0).',
          )}
        </span>
        <span className="num">K6 · MLSys & Inference Engineering</span>
      </footer>
    </div>
  );
};
