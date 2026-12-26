import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { TrackConfig } from '@/config/tracks';
import { useI18n } from '@/i18n';
import {
  ATTENTION_HEADS,
  ATTENTION_PRESETS,
  DIFFUSION_PATTERNS,
  EMBEDDING_CONCEPTS,
  NEXT_TOKEN_PRESETS,
  RAG_SAMPLE_DOCUMENT,
  REASONING_CASES,
  VIBE_CODING_STAGES,
  computeBpeMergeSteps,
  computeDiffusionStep,
  computeSelfAttention,
  computeSoftmaxTopP,
  embedQueryText,
  runSlidingWindowRag,
  sampleFromDistribution,
  tokenizeBpeGreedy,
  type AttentionHeadId,
  type DiffusionPatternId,
  type FrontierDomainItem,
} from '@/data/aiEnlightenmentData';
import type {
  BuildBenchZone,
  KnowledgeCardData,
  LectureData,
  ProjectRecord,
  RangeData,
} from '@/types/domain';
import { isAiCoreCard, markAiLabVisited } from '@/utils/dualCore';
import { AiFrontierGallery } from '@/components/AiFrontierGallery';
import { HardcoreLabsSuite, type HardcoreLabId } from '@/components/labs/HardcoreLabsSuite';
import {
  TRANSFORMER_KINGDOM_WORLDS,
  TransformerKingdomModal,
} from '@/components/TransformerKingdomModal';
import {
  SPARK_HEARTH_CHAPTERS,
  SparkHearthModal,
  type SparkHearthChapter,
} from '@/components/SparkHearthModal';
import type { CourseLabTabId, ExtendedLabTabId } from '@/data/coursePaths';
import {
  IconBook,
  IconCheck,
  IconCpu,
  IconGrid,
  IconRefresh,
  IconShieldCheck,
  IconSpark,
  IconTool,
} from '@/components/Icons';

export type AiHubHallId = 'labs' | 'frontier' | 'curriculum';

const HARDCORE_LAB_IDS: ReadonlySet<string> = new Set<HardcoreLabId>([
  'micrograd',
  'rlvr',
  'kv_roofline',
  'ai_margin',
  'agent_eval',
]);

function isHardcoreLabId(id?: string): id is HardcoreLabId {
  return Boolean(id && HARDCORE_LAB_IDS.has(id));
}

export interface AiEnlightenmentHubProps {
  project: ProjectRecord;
  trackConfig: TrackConfig;
  allCards: KnowledgeCardData[];
  lectures: LectureData[];
  ranges: RangeData[];
  initialHall?: AiHubHallId;
  initialLab?: ExtendedLabTabId;
  initialLabTab?: ExtendedLabTabId;
  onOpenBuildBench: (zone: BuildBenchZone, card?: KnowledgeCardData) => void;
  onBackToWorkbench?: (station?: 1) => void;
  onAdoptFrontierToStation1?: (domain: FrontierDomainItem) => void;
}

const TOKENIZER_PRESETS = [
  { id: 'strawberry', label: 'strawberry', text: 'strawberry' },
  { id: 'bag-alert', label: '书包防丢器', text: '书包防丢器 2026 帮同学找回保温杯' },
  { id: 'ai-founder', label: 'AI创始人', text: 'AI创始人用 transformer 和 Spec-First 造原型' },
];

type RagModeId = 'closed_book' | 'too_small' | 'balanced_rag';

const CLUSTER_COLORS: Record<string, string> = {
  campus: '#c84b15',
  nature: '#1b7f56',
  ai: '#0f5c66',
  craft: '#7c5295',
};

/**
 * D11 一级核心视图：AI 原理与前沿馆（React.lazy 独立分包）
 * - 馆区一：四大原生真实算法交互实验（分词与温度、自注意力聚光灯、2D 语义星空与开卷 RAG、慢思考与扩散去噪）
 * - 馆区二：全球 20 大前沿 AI 研究与应用启发馆
 * - 馆区三：AI 原理与 5 阶段 Vibe Coding 修炼全景图
 */
export const AiEnlightenmentHub: React.FC<AiEnlightenmentHubProps> = ({
  project,
  trackConfig,
  allCards,
  lectures,
  ranges,
  initialHall = 'labs',
  initialLab = 'tokenizer',
  initialLabTab,
  onOpenBuildBench,
  onBackToWorkbench,
  onAdoptFrontierToStation1,
}) => {
  const { tr, isEn } = useI18n();
  const aiCfg = trackConfig.aiCore;
  const isExplorer = aiCfg.copyVariant === 'explorer';
  const requestedLab: ExtendedLabTabId = initialLabTab ?? initialLab ?? 'tokenizer';

  const [hall, setHall] = useState<AiHubHallId>(initialHall);
  const [labTier, setLabTier] = useState<'foundations' | 'hardcore'>(() =>
    isHardcoreLabId(requestedLab) ? 'hardcore' : 'foundations',
  );
  const [activeLab, setActiveLab] = useState<CourseLabTabId>(() =>
    isHardcoreLabId(requestedLab) ? 'tokenizer' : requestedLab,
  );
  const [activeHardcoreLab, setActiveHardcoreLab] = useState<HardcoreLabId>(() =>
    isHardcoreLabId(requestedLab) ? requestedLab : 'micrograd',
  );
  const [tkModalOpen, setTkModalOpen] = useState(false);
  const [tkInitialWorld, setTkInitialWorld] = useState<number>(0);
  const [shModalOpen, setShModalOpen] = useState(false);
  const [shInitialChapter, setShInitialChapter] = useState<SparkHearthChapter>(1);
  const [shInitialCodex, setShInitialCodex] = useState(false);

  const openTransformerKingdom = (world = 0) => {
    setTkInitialWorld(world);
    setTkModalOpen(true);
  };

  const openSparkHearth = (opts?: { chapter?: SparkHearthChapter; codex?: boolean }) => {
    setShInitialChapter(opts?.chapter ?? 1);
    setShInitialCodex(Boolean(opts?.codex));
    setShModalOpen(true);
  };

  useEffect(() => {
    setHall(initialHall);
  }, [initialHall]);

  useEffect(() => {
    const nextTarget: ExtendedLabTabId = initialLabTab ?? initialLab ?? 'tokenizer';
    if (isHardcoreLabId(nextTarget)) {
      setLabTier('hardcore');
      setActiveHardcoreLab(nextTarget);
    } else {
      setLabTier('foundations');
      setActiveLab(nextTarget);
    }
  }, [initialLab, initialLabTab]);

  useEffect(() => {
    if (hall === 'labs') {
      markAiLabVisited(project.id, labTier === 'hardcore' ? activeHardcoreLab : activeLab);
    }
  }, [hall, labTier, activeLab, activeHardcoreLab, project.id]);

  // ── 馆区过滤出的已发布 AI 核心卡与前沿视野卡 ──────────────
  const trackAiCards = useMemo(
    () => allCards.filter((c) => c.tracks.includes(trackConfig.track) && isAiCoreCard(c)),
    [allCards, trackConfig.track],
  );
  const loadedVisionCards = useMemo(
    () => trackAiCards.filter((c) => c.domain === 'vision'),
    [trackAiCards],
  );

  // ==================== Lab 1: Tokenizer & Temperature ====================
  const [tokenInput, setTokenInput] = useState('书包防丢器 2026 strawberry 帮同学找回保温杯');
  const [showBpeMerges, setShowBpeMerges] = useState(false);
  const [nextPresetId, setNextPresetId] = useState(NEXT_TOKEN_PRESETS[0].id);
  const [temperature, setTemperature] = useState(0.7);
  const [topP, setTopP] = useState(0.9);
  const [sampleHistory, setSampleHistory] = useState<string[]>([]);

  const tokenized = useMemo(() => tokenizeBpeGreedy(tokenInput), [tokenInput]);
  const bpeMerges = useMemo(() => computeBpeMergeSteps(tokenInput, 4), [tokenInput]);

  const activeNextPreset =
    NEXT_TOKEN_PRESETS.find((p) => p.id === nextPresetId) ?? NEXT_TOKEN_PRESETS[0];
  const softmaxResult = useMemo(
    () => computeSoftmaxTopP(activeNextPreset.candidates, temperature, topP),
    [activeNextPreset, temperature, topP],
  );

  const sampleCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const tok of sampleHistory) {
      map.set(tok, (map.get(tok) ?? 0) + 1);
    }
    return map;
  }, [sampleHistory]);

  const handleSampleOnce = () => {
    const picked = sampleFromDistribution(softmaxResult.items);
    if (picked) setSampleHistory((prev) => [picked, ...prev].slice(0, 40));
  };

  const handleSampleBatch = () => {
    const batch: string[] = [];
    for (let i = 0; i < 20; i++) {
      const picked = sampleFromDistribution(softmaxResult.items);
      if (picked) batch.push(picked);
    }
    setSampleHistory((prev) => [...batch, ...prev].slice(0, 60));
  };

  // ==================== Lab 2: Self-Attention Spotlight ====================
  const [attnPresetId, setAttnPresetId] = useState(ATTENTION_PRESETS[0].id);
  const [attnHead, setAttnHead] = useState<AttentionHeadId>('coreference');
  const [causalMask, setCausalMask] = useState(false);
  const activeAttnPreset =
    ATTENTION_PRESETS.find((p) => p.id === attnPresetId) ?? ATTENTION_PRESETS[0];
  const [queryTokenIdx, setQueryTokenIdx] = useState(activeAttnPreset.defaultQueryIdx);

  useEffect(() => {
    setQueryTokenIdx(activeAttnPreset.defaultQueryIdx);
  }, [activeAttnPreset.id, activeAttnPreset.defaultQueryIdx]);

  const attnResult = useMemo(
    () => computeSelfAttention(activeAttnPreset.tokens, attnHead, causalMask),
    [activeAttnPreset.tokens, attnHead, causalMask],
  );
  const safeQueryIdx = Math.min(queryTokenIdx, activeAttnPreset.tokens.length - 1);
  const activeWeightsRow = attnResult.weights[safeQueryIdx] ?? [];
  const topTargets = useMemo(
    () =>
      activeAttnPreset.tokens
        .map((tok, idx) => ({ tok, idx, weight: activeWeightsRow[idx] ?? 0 }))
        .sort((a, b) => b.weight - a.weight)
        .slice(0, 3),
    [activeAttnPreset.tokens, activeWeightsRow],
  );

  // ==================== Lab 3: Embedding Galaxy & RAG Chunking ====================
  const [galaxyQuery, setGalaxyQuery] = useState('同学把保温杯忘在窗台，纸箱太脏不敢翻');
  const galaxyEmbedding = useMemo(() => embedQueryText(galaxyQuery), [galaxyQuery]);

  const [ragMode, setRagMode] = useState<RagModeId>('balanced_rag');
  const [chunkSize, setChunkSize] = useState(70);
  const [chunkOverlap, setChunkOverlap] = useState(15);
  const [ragTopK, setRagTopK] = useState(2);
  const [ragQuery, setRagQuery] = useState('保温杯为什么没拿？重买花了多少钱？');

  const applyRagMode = (mode: RagModeId) => {
    setRagMode(mode);
    if (mode === 'too_small') {
      setChunkSize(30);
      setChunkOverlap(0);
    } else if (mode === 'balanced_rag') {
      setChunkSize(70);
      setChunkOverlap(15);
    }
  };

  const ragResult = useMemo(
    () => runSlidingWindowRag(RAG_SAMPLE_DOCUMENT, chunkSize, chunkOverlap, ragTopK, ragQuery),
    [chunkSize, chunkOverlap, ragTopK, ragQuery],
  );

  // ==================== Lab 4: Reasoning Stepper & Diffusion Canvas ====================
  const [reasonCaseId, setReasonCaseId] = useState(REASONING_CASES[0].id);
  const activeReasonCase =
    REASONING_CASES.find((c) => c.id === reasonCaseId) ?? REASONING_CASES[0];
  const [reasonStep, setReasonStep] = useState(1);

  useEffect(() => {
    setReasonStep(1);
  }, [activeReasonCase.id]);

  const [diffPatternId, setDiffPatternId] = useState<DiffusionPatternId>('sunrise');
  const [diffStep, setDiffStep] = useState(4);
  const DIFF_MAX_STEPS = 20;
  const diffOutput = useMemo(
    () => computeDiffusionStep(diffPatternId, diffStep, DIFF_MAX_STEPS),
    [diffPatternId, diffStep],
  );

  const denoiseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const noiseCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const drawPixelGrid = (canvas: HTMLCanvasElement | null, pixels: string[]) => {
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const dim = 12;
      const cell = canvas.width / dim;
      for (let i = 0; i < pixels.length; i++) {
        const r = Math.floor(i / dim);
        const c = i % dim;
        ctx.fillStyle = pixels[i];
        ctx.fillRect(c * cell, r * cell, Math.ceil(cell), Math.ceil(cell));
      }
    };
    if (hall === 'labs' && activeLab === 'reasoning') {
      drawPixelGrid(denoiseCanvasRef.current, diffOutput.pixels);
      drawPixelGrid(noiseCanvasRef.current, diffOutput.noisePreview);
    }
  }, [hall, activeLab, diffOutput]);

  const usedReasoningTokens = activeReasonCase.steps
    .slice(0, reasonStep)
    .reduce((acc, s) => acc + s.tokensUsed, 0);

  return (
    <div className="ai-hub-page" data-testid="ai-enlightenment-hub">
      {/* ── 顶部双核定位 Hero ──────────────────────────────── */}
      <header className="ai-hub-hero">
        <div className="ai-hub-hero-main">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <span className="chip chip-ai-core">
              <IconCpu size={13} /> {tr('核心一 · AI 原理 · Vibe Coding · 前沿视野', 'Core 1 · AI Principles · Spec-First · Frontier')}
            </span>
            <span className="chip">{trackConfig.label}</span>
            <span className="chip chip-evidence">{tr('零黑盒本地真实算法', 'Deterministic In-Browser Labs')}</span>
          </div>
          <h1 className="h1" style={{ marginTop: 8 }}>
            {aiCfg.hubTitle}
          </h1>
          <p className="small muted" style={{ marginTop: 4, maxWidth: '68ch' }}>
            {aiCfg.hubSubtitle}
          </p>
          <p className="xs muted" style={{ marginTop: 6 }}>
            <IconShieldCheck size={13} /> {aiCfg.hubDisclaimer}
          </p>
        </div>

        <div className="ai-hub-hero-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onOpenBuildBench('prototype')}
            data-testid="hub-go-buildbench-btn"
          >
            <IconTool size={15} />
            {tr('去 AI 造物台实战', 'Open AI Build Bench')}
          </button>
          {onBackToWorkbench && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onBackToWorkbench(1)}
              data-testid="hub-go-station1-btn"
            >
              {tr('回到第 ① 站立项', 'Back to Station 01')}
            </button>
          )}
        </div>
      </header>

      {/* ── 三大主题馆导航 ─────────────────────────────────── */}
      <nav className="ai-hub-hall-tabs" role="tablist" aria-label={tr('AI 原理与前沿馆分区', 'AI Principles Hub Sections')}>
        <button
          type="button"
          role="tab"
          aria-selected={hall === 'labs'}
          className={`btn btn-sm ${hall === 'labs' ? 'btn-ink' : 'btn-outline'}`}
          onClick={() => setHall('labs')}
          data-testid="hub-hall-labs"
        >
          <IconCpu size={15} />
          {tr('馆区一 · 9 大 AI 原理与硬核实验室', 'Hall 1 · 9 Deterministic AI Labs')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={hall === 'frontier'}
          className={`btn btn-sm ${hall === 'frontier' ? 'btn-ink' : 'btn-outline'}`}
          onClick={() => setHall('frontier')}
          data-testid="hub-hall-frontier"
        >
          <IconGrid size={15} />
          {tr('馆区二 · 20 大前沿 AI 启发馆', 'Hall 2 · 20 Frontier AI Domains')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={hall === 'curriculum'}
          className={`btn btn-sm ${hall === 'curriculum' ? 'btn-ink' : 'btn-outline'}`}
          onClick={() => setHall('curriculum')}
          data-testid="hub-hall-curriculum"
        >
          <IconBook size={15} />
          {tr('馆区三 · 5 阶 Vibe Coding 与课程全景', 'Hall 3 · 5-Stage Engineering Roadmap')}
        </button>
      </nav>

      {/* ==================== 馆区一：9 大原生交互式 AI 原理与硬核实验室 ==================== */}
      {hall === 'labs' && (
        <section className="ai-labs-container" data-testid="ai-principle-labs">
          {/* 双精选互动知识小游戏：Transformer 王国大冒险 (2D) + 星火字堡：移动炉心城堡 (3D) */}
          <div
            data-testid="hub-dual-minigames-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
              gap: 12,
            }}
          >
            {/* 小游戏 1：Transformer 王国大冒险（2D 5 大世界深度拆解） */}
            <div
              className="section-card"
              data-testid="hub-transformer-kingdom-card"
              style={{
                borderColor: 'var(--ai-core-edge)',
                background: 'linear-gradient(135deg, var(--ai-core-wash) 0%, var(--surface) 60%, var(--signal-20) 100%)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 0,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span className="chip chip-ai-core">
                      <IconSpark size={12} />
                      {tr('2D 互动知识小游戏 · 零 API 离线可玩', '2D Knowledge Mini-Game · Zero-API Offline')}
                    </span>
                    <span className="chip num">{tr('5 大世界 · 分关深挖', '5 Playable Worlds')}</span>
                  </div>
                  <h2 className="h3" style={{ marginTop: 2 }}>
                    {tr('Transformer 王国大冒险（5 大世界）', 'Transformer Kingdom (5 Worlds)')}
                  </h2>
                  <p className="xs muted" style={{ maxWidth: '64ch' }}>
                    {tr(
                      '把 BPE 切词与词向量、RoPE 位置编码、多头自注意力与因果遮罩、残差与 KV-Cache 显存压缩、温度与投机解码串成 5 座可动手闯关的互动世界，配合 9 大实验台逐站拆解核心细节。',
                      'Play through 5 interactive worlds covering BPE tokenization, RoPE positional encoding, multi-head self-attention with causal masking, residuals with KV-Cache/GQA, and temperature or speculative decoding alongside the 9 browser labs.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  data-testid="hub-tk-overworld-btn"
                  onClick={() => openTransformerKingdom(0)}
                >
                  <IconSpark size={14} />
                  {tr('进入 5 大世界大地图', 'Open 5-World Overworld')}
                </button>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: 8,
                }}
              >
                {TRANSFORMER_KINGDOM_WORLDS.map((world) => (
                  <button
                    key={world.id}
                    type="button"
                    data-testid={`hub-tk-world-${world.id}`}
                    onClick={() => openTransformerKingdom(world.id)}
                    style={{
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: 'var(--r-btn)',
                      border: '1px solid var(--ai-core-edge)',
                      background: 'var(--surface)',
                      color: 'var(--ink)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                  >
                    <strong className="xs" style={{ color: 'var(--ai-core-ink)' }}>
                      {isEn ? world.titleEn : world.titleZh}
                    </strong>
                    <span className="xs muted">{isEn ? world.conceptEn : world.conceptZh}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* 小游戏 2：星火字堡：移动炉心城堡（3D Three.js 全链路畅玩） */}
            <div
              className="section-card"
              data-testid="hub-spark-hearth-card"
              style={{
                borderColor: '#e8b982',
                background: 'linear-gradient(135deg, #fff7ed 0%, var(--surface) 62%, #fef3c7 100%)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 0,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <span
                      className="chip"
                      style={{
                        background: '#ffedd5',
                        borderColor: '#f0b97a',
                        color: '#9a3412',
                      }}
                    >
                      <IconSpark size={12} />
                      {tr('3D Three.js 小游戏 · 零 API 离线可玩', '3D Three.js Mini-Game · Zero-API Offline')}
                    </span>
                    <span className="chip num">{tr('3 幕闯关 · 炉温旋钮 · 8 站图鉴', '3 Chapters · Live Temp · 8-Lab Codex')}</span>
                  </div>
                  <h2 className="h3" style={{ marginTop: 2 }}>
                    {tr('星火字堡：移动炉心城堡（3D）', 'Spark Hearth: Moving Word-Castle (3D)')}
                  </h2>
                  <p className="xs muted" style={{ maxWidth: '64ch' }}>
                    {tr(
                      '与《Transformer 王国大冒险》分关深挖互补：在会走会飞的 3D 城堡中连续体验 3 幕互动剧情（饥饿城堡、真假苹果因果遮罩、失控炉温与自回归长句接力），可实时旋动炉温 T 观察幻觉、打乱门牌号位置编码、切换故事与专业术语，并内置 8 站交互式大模型原理图鉴。',
                      'Complements Transformer Kingdom with 3 playable 3D Three.js chapters (Hungry Castle, Two-Apples Causal Mask, and Runaway Furnace & Word Relay). Turn the live Temperature dial to trigger and tame hallucinations, test positional scrambling, toggle Story/Pro terms, and explore 8 interactive LLM Codex labs.',
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  data-testid="launch-spark-hearth-btn"
                  onClick={() => openSparkHearth({ chapter: 1 })}
                  style={{
                    background: '#b45309',
                    borderColor: '#92400e',
                    color: '#ffffff',
                  }}
                >
                  <IconSpark size={14} />
                  {tr('启动 3D 移动字堡冒险', 'Launch 3D Word-Castle')}
                </button>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: 8,
                }}
              >
                {SPARK_HEARTH_CHAPTERS.map((chapter) => (
                  <button
                    key={chapter.id}
                    type="button"
                    data-testid={`hub-sh-chapter-${chapter.id}`}
                    onClick={() => openSparkHearth({ chapter: chapter.id })}
                    style={{
                      textAlign: 'left',
                      padding: '8px 10px',
                      borderRadius: 'var(--r-btn)',
                      border: '1px solid #ecc69b',
                      background: 'var(--surface)',
                      color: 'var(--ink)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 3,
                    }}
                  >
                    <strong className="xs" style={{ color: '#9a3412' }}>
                      {isEn ? chapter.titleEn : chapter.titleZh}
                    </strong>
                    <span className="xs muted">{isEn ? chapter.conceptEn : chapter.conceptZh}</span>
                  </button>
                ))}

                <button
                  type="button"
                  data-testid="hub-sh-codex"
                  onClick={() => openSparkHearth({ codex: true })}
                  style={{
                    textAlign: 'left',
                    padding: '8px 10px',
                    borderRadius: 'var(--r-btn)',
                    border: '1px solid #d97706',
                    background: '#fffbeb',
                    color: 'var(--ink)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 3,
                  }}
                >
                  <strong className="xs" style={{ color: '#92400e' }}>
                    {tr('8 站互动图鉴', '8-Station LLM Codex')}
                  </strong>
                  <span className="xs muted">
                    {tr(
                      '切词 · 词向量 · 位置 · 注意力 · 因果遮罩 · FFN/残差 · 炉温 · 接力',
                      'Tokens, Embeddings, Position, Attention, Mask, FFN/+x, Temp & Relay',
                    )}
                  </span>
                </button>
              </div>
            </div>
          </div>

          {/* 两级实验矩阵切换：基础原理实验 (4) + 硬核前沿与 AI 经济实验 (5) */}
          <div
            role="tablist"
            aria-label={tr('九大实验室分级矩阵', '9-Lab Two-Tier Matrix')}
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: 10,
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={labTier === 'foundations'}
              data-testid="ai-lab-tier-foundations"
              onClick={() => setLabTier('foundations')}
              style={{
                textAlign: 'left',
                padding: '12px 14px',
                borderRadius: 'var(--r-btn)',
                border: labTier === 'foundations' ? '2px solid var(--ai-core)' : '1px solid var(--rule)',
                background: labTier === 'foundations' ? 'var(--ai-core-wash)' : 'var(--surface)',
                color: 'var(--ink)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong className="small" style={{ color: labTier === 'foundations' ? 'var(--ai-core-ink)' : 'var(--ink)' }}>
                  {tr('基础原理实验 (4)', 'Foundations Labs (4)')}
                </strong>
                <span className="chip chip-ai-core num">4</span>
              </div>
              <span className="xs muted">
                {tr(
                  'BPE & Softmax · Self-Attention · Embedding & RAG · Reasoning & Diffusion',
                  'BPE & Softmax · Self-Attention · Embedding & RAG · Reasoning & Diffusion',
                )}
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={labTier === 'hardcore'}
              data-testid="ai-lab-tier-hardcore"
              onClick={() => setLabTier('hardcore')}
              style={{
                textAlign: 'left',
                padding: '12px 14px',
                borderRadius: 'var(--r-btn)',
                border: labTier === 'hardcore' ? '2px solid var(--signal)' : '1px solid var(--rule)',
                background: labTier === 'hardcore' ? 'var(--signal-20)' : 'var(--surface)',
                color: 'var(--ink)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong className="small" style={{ color: labTier === 'hardcore' ? 'var(--signal-ink)' : 'var(--ink)' }}>
                  {tr('硬核前沿与 AI 经济实验 (5)', 'Hardcore Frontier & AI Margin Labs (5)')}
                </strong>
                <span className="chip chip-evidence num">5</span>
              </div>
              <span className="xs muted">
                {tr(
                  'Micrograd Autograd · SFT/DPO/GRPO · KV-Cache & Roofline · AI Unit Margin · 20-Case Agent Eval',
                  'Micrograd Autograd · SFT/DPO/GRPO · KV-Cache & Roofline · AI Unit Margin · 20-Case Agent Eval',
                )}
              </span>
            </button>
          </div>

          {labTier === 'hardcore' ? (
            <HardcoreLabsSuite
              lang={isEn ? 'en' : 'zh'}
              initialLab={activeHardcoreLab}
              onSelectLab={setActiveHardcoreLab}
            />
          ) : (
            <>
          {/* 4 实验台切换条 */}
          <div className="ai-lab-switcher" role="tablist" aria-label={tr('四大交互原理实验台', '4 Interactive AI Principle Labs')}>
            {[
              { id: 'tokenizer' as const, badge: isEn ? 'Lab 1' : '实验 ①', title: isEn ? 'BPE & Softmax' : 'BPE 切词 & Softmax 温度' },
              { id: 'attention' as const, badge: isEn ? 'Lab 2' : '实验 ②', title: isEn ? 'Self-Attention' : '自注意力聚光灯' },
              { id: 'embedding' as const, badge: isEn ? 'Lab 3' : '实验 ③', title: isEn ? 'Embedding & RAG' : '语义星空 & 开卷 RAG' },
              { id: 'reasoning' as const, badge: isEn ? 'Lab 4' : '实验 ④', title: isEn ? 'Reasoning & Diffusion' : '慢思考推理 & 扩散去噪' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeLab === tab.id}
                className={`ai-lab-tab-btn ${activeLab === tab.id ? 'is-active' : ''}`}
                onClick={() => setActiveLab(tab.id)}
                data-testid={`ai-lab-tab-${tab.id}`}
              >
                <span className="xs num" style={{ opacity: 0.8 }}>
                  {tab.badge}
                </span>
                <strong className="small">{tab.title}</strong>
              </button>
            ))}
          </div>

          {/* ── 实验 ①：切词积木与温度摇奖机 ─────────────────── */}
          {activeLab === 'tokenizer' && (
            <div className="ai-lab-panel" data-testid="lab-tokenizer-temp">
              <div className="ai-lab-two-col">
                {/* 左：实时 BPE 子词切分器 */}
                <div className="section-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <h2 className="h3">{tr('A. 实时子词切分积木（BPE Tokenizer）', 'A. Live Subword Tokenizer (BPE)')}</h2>
                    <span className="chip chip-ai-core num" data-testid="tokenizer-count-badge">
                      {tr(
                        `${tokenized.tokens.length} 个词块 · ${tokenized.charCount} 字符 · ${tokenized.byteCount} B`,
                        `${tokenized.tokens.length} tokens · ${tokenized.charCount} chars · ${tokenized.byteCount} B`,
                      )}
                    </span>
                  </div>
                  <p className="xs muted">
                    {isEn
                      ? 'LLMs read subword chunks rather than individual letters. Test any phrase to see BPE token boundaries and byte costs.'
                      : isExplorer
                        ? '大模型并不是按一个一个字母读字，而是先把句子切成常见的“词块积木”，再给每块编一个数字编号！'
                        : '输入任意中英文与数字，观察贪心 BPE 子词切分与 UTF-8 字节开销；这直接解释了为什么模型数 strawberry 中的 r 容易出错。'}
                  </p>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {TOKENIZER_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setTokenInput(p.text)}
                        data-testid={`tokenizer-preset-${p.id}`}
                      >
                        试试：{p.label}
                      </button>
                    ))}
                  </div>

                  <textarea
                    className="field-textarea"
                    style={{ minHeight: 74 }}
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder="输入任何中英文句子或数字，实时看切词积木变化……"
                    aria-label="输入待切词文本"
                    data-testid="tokenizer-input"
                  />

                  <div className="token-pills-box" data-testid="tokenizer-pills">
                    {tokenized.tokens.map((tk) => (
                      <span
                        key={`${tk.index}-${tk.tokenId}`}
                        className={`token-pill tone-${tk.toneIndex}`}
                        title={`Token ID #${tk.tokenId} · ${tk.bytes} bytes`}
                      >
                        <span className="token-pill-text">{tk.text === ' ' ? '␣' : tk.text}</span>
                        <span className="token-pill-id num">#{tk.tokenId}</span>
                      </span>
                    ))}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <span className="xs muted num">
                      平均每块承载 {tokenized.compressionRatio} 个字符（压缩比越高越省上下文窗口）
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setShowBpeMerges((v) => !v)}
                      data-testid="toggle-bpe-merges-btn"
                    >
                      {showBpeMerges ? '收起合并步骤' : '查看高频相邻合并过程'}
                    </button>
                  </div>

                  {showBpeMerges && (
                    <div className="ai-lab-subbox" data-testid="bpe-merge-steps">
                      <div className="xs muted" style={{ fontWeight: 700 }}>
                        高频相邻对合并轨迹（真实统计输入文本中重复出现的相邻符号）：
                      </div>
                      {bpeMerges.length > 0 ? (
                        bpeMerges.map((st) => (
                          <div key={st.step} className="xs num">
                            第 {st.step} 轮合并：<strong>{st.pair}</strong>（出现 {st.count} 次）
                          </div>
                        ))
                      ) : (
                        <div className="xs muted">
                          当前短句里没有重复出现 2 次以上的相邻字符对；试着输入重复词（如“书包书包真好书包”）即可看到实时合并！
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* 右：真实 Softmax 温度与 Top-p 摇奖机 */}
                <div className="section-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <h2 className="h3">B. 温度摇奖机（Softmax + Top-p 采样）</h2>
                    <span className="chip num" data-testid="temp-entropy-badge">
                      不确定度 H = {softmaxResult.entropyBits} bits · 候选池 {softmaxResult.nucleusCount} 个
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {NEXT_TOKEN_PRESETS.map((pr, idx) => (
                      <button
                        key={pr.id}
                        type="button"
                        className={`btn btn-sm ${nextPresetId === pr.id ? 'btn-ink' : 'btn-outline'}`}
                        onClick={() => {
                          setNextPresetId(pr.id);
                          setSampleHistory([]);
                        }}
                      >
                        语境 {idx + 1}
                      </button>
                    ))}
                  </div>

                  <div className="ai-lab-prompt-strip">{activeNextPreset.prompt}</div>

                  {/* 滑块控制区 */}
                  <div className="ai-slider-group">
                    <label className="ai-slider-row">
                      <span className="xs" style={{ fontWeight: 700 }}>
                        {isExplorer ? '创意温度旋钮' : 'Temperature (T)'}：
                        <strong className="num" data-testid="temp-value-readout">
                          {temperature.toFixed(2)}
                        </strong>
                      </span>
                      <input
                        type="range"
                        min={0.05}
                        max={1.8}
                        step={0.05}
                        value={temperature}
                        onChange={(e) => setTemperature(Number(e.target.value))}
                        aria-label="温度滑块"
                        data-testid="temperature-slider"
                      />
                      <span className="xs muted">
                        {temperature <= 0.35
                          ? '低温严谨：几乎锁定第 1 顺位'
                          : temperature <= 1.0
                            ? '平衡区：稳健且略有变化'
                            : '高温脑洞：创意变多，但容易跑偏胡说！'}
                      </span>
                    </label>

                    <label className="ai-slider-row">
                      <span className="xs" style={{ fontWeight: 700 }}>
                        {isExplorer ? '靠谱候选门槛' : 'Top-p 核采样截断'}：
                        <strong className="num">{Math.round(topP * 100)}%</strong>
                      </span>
                      <input
                        type="range"
                        min={0.35}
                        max={1.0}
                        step={0.05}
                        value={topP}
                        onChange={(e) => setTopP(Number(e.target.value))}
                        aria-label="Top-p 核采样滑块"
                        data-testid="topp-slider"
                      />
                    </label>
                  </div>

                  {aiCfg.showMathFormulas && (
                    <div className="xs muted num" style={{ fontFamily: 'var(--font-mono)' }}>
                      P_i = exp(z_i / T) / Σ exp(z_j / T) · Effective Perplexity = {softmaxResult.perplexity}
                    </div>
                  )}

                  {/* 实时概率条 */}
                  <div className="prob-bars-list" data-testid="softmax-prob-bars">
                    {softmaxResult.items.map((item, idx) => {
                      const pct = Math.round(item.finalProb * 1000) / 10;
                      const sampledCnt = sampleCounts.get(item.token) ?? 0;
                      return (
                        <div
                          key={item.token}
                          className={`prob-bar-row ${item.inNucleus ? '' : 'is-filtered'}`}
                          data-testid={`prob-row-${idx}`}
                        >
                          <div className="prob-bar-label">
                            <strong>{item.token}</strong>
                            <span className="xs weak">{item.tag}</span>
                          </div>
                          <div className="prob-bar-track">
                            <div
                              className="prob-bar-fill"
                              style={{ width: `${Math.max(item.finalProb > 0 ? 2 : 0, pct)}%` }}
                            />
                          </div>
                          <div className="prob-bar-val num" data-testid={`prob-val-${idx}`}>
                            {pct.toFixed(1)}%
                            {sampledCnt > 0 && <span className="xs weak"> ({sampledCnt}次)</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleSampleOnce}
                      data-testid="sample-once-btn"
                    >
                      <IconSpark size={15} />
                      摇一次下一个词
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={handleSampleBatch}
                      data-testid="sample-batch-btn"
                    >
                      连抽 20 次看频率
                    </button>
                    {sampleHistory.length > 0 && (
                      <span className="chip chip-evidence" data-testid="sample-history-chip">
                        最新抽中：「{sampleHistory[0]}」（累计 {sampleHistory.length} 次）
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── 实验 ②：Transformer 自注意力聚光灯 ─────────────── */}
          {activeLab === 'attention' && (
            <div className="ai-lab-panel" data-testid="lab-attention-spotlight">
              <div className="section-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h2 className="h3">Transformer 多头自注意力聚光灯（Self-Attention）</h2>
                    <p className="xs muted">
                      {isExplorer
                        ? '点下面句子里的任意词（特别是“它”），看聚光灯弧线怎样把“它”和前面真正指代的东西连在一起！'
                        : '实时执行 Attention(Q, K) = softmax(Q·Kᵀ / √d_k)，对比不同句尾条件与多头投影下“它”的注意力权重迁移。'}
                    </p>
                  </div>
                  {aiCfg.showMathFormulas && (
                    <label className="xs" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={causalMask}
                        onChange={(e) => setCausalMask(e.target.checked)}
                        data-testid="attention-causal-toggle"
                      />
                      因果掩码（Decoder 仅看前文）
                    </label>
                  )}
                </div>

                {/* 对比句选择 */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {ATTENTION_PRESETS.map((pr) => (
                    <button
                      key={pr.id}
                      type="button"
                      className={`btn btn-sm ${attnPresetId === pr.id ? 'btn-ink' : 'btn-outline'}`}
                      onClick={() => setAttnPresetId(pr.id)}
                      data-testid={`attn-preset-${pr.id}`}
                    >
                      {pr.title}
                    </button>
                  ))}
                </div>

                {/* 多头切换 */}
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                  <span className="xs muted">选择注意力头：</span>
                  {ATTENTION_HEADS.map((hd) => (
                    <button
                      key={hd.id}
                      type="button"
                      className={`btn btn-sm ${attnHead === hd.id ? 'btn-primary' : 'btn-outline'}`}
                      onClick={() => setAttnHead(hd.id)}
                      data-testid={`attn-head-${hd.id}`}
                    >
                      {isExplorer ? hd.juniorLabel : hd.seniorLabel}
                    </button>
                  ))}
                </div>

                {/* SVG 聚光灯弧线图 */}
                <div className="attn-stage-box" data-testid="attention-svg-stage">
                  <svg
                    viewBox="0 0 800 185"
                    className="attn-arc-svg"
                    role="img"
                    aria-label="自注意力聚光灯权重弧线图"
                  >
                    {activeAttnPreset.tokens.map((tok, j) => {
                      const n = activeAttnPreset.tokens.length;
                      const stepX = 720 / Math.max(1, n - 1);
                      const qx = 40 + safeQueryIdx * stepX;
                      const kx = 40 + j * stepX;
                      const w = activeWeightsRow[j] ?? 0;
                      if (w < 0.03) return null;
                      const midX = (qx + kx) / 2;
                      const dist = Math.abs(qx - kx);
                      const archY = Math.max(16, 138 - Math.min(115, dist * 0.32 + 28));
                      const isTop = topTargets[0]?.idx === j;
                      return (
                        <g key={`${safeQueryIdx}-${j}`}>
                          <path
                            d={`M ${qx} 142 Q ${midX} ${archY} ${kx} 142`}
                            fill="none"
                            stroke={isTop ? '#0f5c66' : '#c84b15'}
                            strokeWidth={Math.max(1.2, w * 11)}
                            strokeOpacity={Math.max(0.18, Math.min(0.95, w * 1.8))}
                            strokeLinecap="round"
                          />
                          {w >= 0.14 && (
                            <text
                              x={midX}
                              y={Math.max(14, archY + (dist === 0 ? -6 : 12))}
                              textAnchor="middle"
                              fontSize="11"
                              fontWeight="700"
                              fill={isTop ? '#0f5c66' : '#52525b'}
                            >
                              {Math.round(w * 100)}%
                            </text>
                          )}
                          <title>{`${activeAttnPreset.tokens[safeQueryIdx]} → ${tok}: ${(w * 100).toFixed(1)}%`}</title>
                        </g>
                      );
                    })}
                    {/* 底部词节点锚点 */}
                    {activeAttnPreset.tokens.map((tok, j) => {
                      const n = activeAttnPreset.tokens.length;
                      const stepX = 720 / Math.max(1, n - 1);
                      const cx = 40 + j * stepX;
                      const isQuery = j === safeQueryIdx;
                      const w = activeWeightsRow[j] ?? 0;
                      return (
                        <g key={`node-${j}`}>
                          <circle
                            cx={cx}
                            cy={142}
                            r={isQuery ? 7 : Math.max(4, 3 + w * 8)}
                            fill={isQuery ? '#c84b15' : w >= 0.2 ? '#0f5c66' : '#a9a59b'}
                          />
                          <text
                            x={cx}
                            y={170}
                            textAnchor="middle"
                            fontSize="13"
                            fontWeight={isQuery || w >= 0.2 ? '700' : '500'}
                            fill={isQuery ? '#c84b15' : '#18181b'}
                          >
                            {tok}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  {/* 可点击切换 Query 词按钮 */}
                  <div className="attn-token-buttons">
                    {activeAttnPreset.tokens.map((tok, idx) => (
                      <button
                        key={`${tok}-${idx}`}
                        type="button"
                        className={`btn btn-sm ${idx === safeQueryIdx ? 'btn-primary' : 'btn-outline'}`}
                        onClick={() => setQueryTokenIdx(idx)}
                        data-testid={`attn-token-btn-${idx}`}
                      >
                        {tok}
                        <span className="xs num" style={{ opacity: 0.85 }}>
                          {Math.round((activeWeightsRow[idx] ?? 0) * 100)}%
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Top-3 聚焦解读 + N×N 注意力矩阵 */}
                <div className="ai-lab-two-col">
                  <div className="ai-lab-subbox" data-testid="attention-top-summary">
                    <strong className="small">
                      当前聚焦词「{activeAttnPreset.tokens[safeQueryIdx]}」最关注的 Top-3 上下文：
                    </strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                      {topTargets.map((t, rank) => (
                        <span
                          key={`${t.idx}-${rank}`}
                          className={`chip num ${rank === 0 ? 'chip-ai-core' : ''}`}
                          data-testid={`attn-top-${rank}`}
                        >
                          #{rank + 1} 「{t.tok}」 {(t.weight * 100).toFixed(1)}%
                        </span>
                      ))}
                    </div>
                    <p className="xs muted" style={{ marginTop: 8 }}>
                      {activeAttnPreset.note}
                    </p>
                  </div>

                  <div className="ai-lab-subbox" style={{ overflowX: 'auto' }}>
                    <div className="xs muted" style={{ fontWeight: 700, marginBottom: 6 }}>
                      完整注意力权重热力矩阵（行和 = 100%）：
                    </div>
                    <table className="attn-heatmap-table">
                      <thead>
                        <tr>
                          <th className="xs">Q\K</th>
                          {activeAttnPreset.tokens.map((t, idx) => (
                            <th key={`h-${idx}`} className="xs">
                              {t}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {activeAttnPreset.tokens.map((rowTok, r) => (
                          <tr key={`r-${r}`} className={r === safeQueryIdx ? 'is-selected-row' : ''}>
                            <td className="xs" style={{ fontWeight: 700 }}>
                              {rowTok}
                            </td>
                            {attnResult.weights[r].map((w, c) => (
                              <td
                                key={`c-${r}-${c}`}
                                className="xs num"
                                style={{
                                  backgroundColor: `rgba(15, 92, 102, ${Math.min(0.85, w * 1.45)})`,
                                  color: w > 0.36 ? '#ffffff' : '#18181b',
                                }}
                                onClick={() => setQueryTokenIdx(r)}
                              >
                                {Math.round(w * 100)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── 实验 ③：2D 语义星空与开卷检索 RAG 沙盘 ──────────── */}
          {activeLab === 'embedding' && (
            <div className="ai-lab-panel" data-testid="lab-embedding-rag">
              <div className="ai-lab-two-col">
                {/* 左：2D 语义星空（真实 8D 余弦相似度计算） */}
                <div className="section-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <h2 className="h3">A. 2D 语义星空（Embedding 余弦相似度）</h2>
                    <span className="chip chip-ai-core num">16 概念 · 8 维向量实时投影</span>
                  </div>
                  <p className="xs muted">
                    {isExplorer
                      ? 'AI 把意思相近的词放进同一片星空里。试试输入一句提问，看你的“橙色星星”落在哪片星群、吸住哪 3 个邻居！'
                      : '将查询映射至 8 维语义空间并计算 cos(a, b) = (a·b)/(‖a‖‖b‖)，实时绘出 Top-3 最近邻语义检索连线。'}
                  </p>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[
                      '同学把保温杯忘在窗台，纸箱太脏',
                      '小狗和小猫在草地玩耍',
                      '用向量和注意力检查AI有没有编造',
                    ].map((presetQ, idx) => (
                      <button
                        key={idx}
                        type="button"
                        className="btn btn-outline btn-sm"
                        onClick={() => setGalaxyQuery(presetQ)}
                      >
                        示例问法 {idx + 1}
                      </button>
                    ))}
                  </div>

                  <input
                    type="text"
                    className="field-input"
                    value={galaxyQuery}
                    onChange={(e) => setGalaxyQuery(e.target.value)}
                    placeholder="输入任何一句话，观察语义坐标与最近邻变化……"
                    aria-label="语义星空查询输入"
                    data-testid="galaxy-query-input"
                  />

                  <svg
                    viewBox="0 0 420 260"
                    className="galaxy-svg"
                    role="img"
                    aria-label="2D 语义星空坐标图"
                    data-testid="embedding-galaxy-svg"
                  >
                    <rect x="0" y="0" width="420" height="260" rx="10" fill="#faf8f5" stroke="#e6e0d5" />
                    {/* 象限淡网格线 */}
                    <line x1="210" y1="12" x2="210" y2="248" stroke="#e6e0d5" strokeDasharray="4 4" />
                    <line x1="12" y1="130" x2="408" y2="130" stroke="#e6e0d5" strokeDasharray="4 4" />

                    {/* 查询点到 Top-3 最近邻的余弦相似度连线 */}
                    {galaxyEmbedding.neighbors.slice(0, 3).map((nb) => {
                      const qx = 20 + galaxyEmbedding.x * 3.8;
                      const qy = 18 + galaxyEmbedding.y * 2.24;
                      const nx = 20 + nb.node.x * 3.8;
                      const ny = 18 + nb.node.y * 2.24;
                      return (
                        <line
                          key={`ray-${nb.node.id}`}
                          x1={qx}
                          y1={qy}
                          x2={nx}
                          y2={ny}
                          stroke="#c84b15"
                          strokeWidth={Math.max(1.2, nb.similarity * 3.2)}
                          strokeDasharray="4 3"
                          strokeOpacity={0.75}
                        />
                      );
                    })}

                    {/* 16 个概念星点 */}
                    {EMBEDDING_CONCEPTS.map((node) => {
                      const cx = 20 + node.x * 3.8;
                      const cy = 18 + node.y * 2.24;
                      const isTop = galaxyEmbedding.neighbors
                        .slice(0, 3)
                        .some((n) => n.node.id === node.id);
                      return (
                        <g key={node.id}>
                          <circle
                            cx={cx}
                            cy={cy}
                            r={isTop ? 6.5 : 4.5}
                            fill={CLUSTER_COLORS[node.cluster]}
                            fillOpacity={isTop ? 1 : 0.72}
                          />
                          <text
                            x={cx + 8}
                            y={cy + 4}
                            fontSize="11"
                            fontWeight={isTop ? '700' : '500'}
                            fill="#18181b"
                          >
                            {node.label}
                          </text>
                        </g>
                      );
                    })}

                    {/* 当前查询红橙星标 */}
                    <g>
                      <circle
                        cx={20 + galaxyEmbedding.x * 3.8}
                        cy={18 + galaxyEmbedding.y * 2.24}
                        r="8"
                        fill="#c84b15"
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                      <text
                        x={20 + galaxyEmbedding.x * 3.8}
                        y={Math.max(14, 18 + galaxyEmbedding.y * 2.24 - 11)}
                        textAnchor="middle"
                        fontSize="11"
                        fontWeight="800"
                        fill="#a63c0e"
                      >
                        你的提问
                      </text>
                    </g>
                  </svg>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} data-testid="galaxy-top-neighbors">
                    {galaxyEmbedding.neighbors.slice(0, 4).map((nb, i) => (
                      <span
                        key={nb.node.id}
                        className={`chip num ${i === 0 ? 'chip-ai-core' : ''}`}
                      >
                        #{i + 1} {nb.node.label} · cos={nb.similarity.toFixed(3)}
                      </span>
                    ))}
                  </div>
                </div>

                {/* 右：三档对比 + 真实滑窗切片 RAG 检索沙盘 */}
                <div className="section-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <h2 className="h3">B. 开卷检索与切片沙盘（RAG Chunking）</h2>
                    <span className="chip num" data-testid="rag-chunk-count">
                      切出 {ragResult.chunks.length} 块 · 最高命中 {Math.round(ragResult.maxScore * 100)}%
                    </span>
                  </div>

                  {/* 三档对照开关 */}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="RAG 检索模式对比">
                    {[
                      { id: 'closed_book' as const, label: '闭卷无检索（易编故事）' },
                      { id: 'too_small' as const, label: '切块太碎（易断章取义）' },
                      { id: 'balanced_rag' as const, label: '开卷适度分块（精准溯源）' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`btn btn-sm ${ragMode === m.id ? 'btn-ink' : 'btn-outline'}`}
                        onClick={() => applyRagMode(m.id)}
                        data-testid={`rag-mode-${m.id}`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {/* 问题输入 + 捣乱拒答测试 */}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setRagQuery('保温杯为什么没拿？重买花了多少钱？')}
                    >
                      正常实证问法
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setRagQuery('周末装了指纹锁和人脸识别吗？')}
                      data-testid="rag-trap-query-btn"
                    >
                      测拒答防线：问资料外问题
                    </button>
                  </div>

                  <input
                    type="text"
                    className="field-input"
                    value={ragQuery}
                    onChange={(e) => setRagQuery(e.target.value)}
                    aria-label="资料库检索问题"
                    data-testid="rag-query-input"
                  />

                  {ragMode === 'closed_book' ? (
                    <div className="ai-lab-caution-box" data-testid="rag-closed-book-warning">
                      <strong>闭卷模式（无外部资料挂载）风险演示：</strong>
                      <p className="xs" style={{ marginTop: 4 }}>
                        没有把真实访谈原文塞进提示词时，模型只能凭模糊记忆“顺口接龙”，可能会把 39 元编成 50 元，甚至编造“周末装了指纹锁”！
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="ai-slider-group">
                        <label className="ai-slider-row">
                          <span className="xs" style={{ fontWeight: 700 }}>
                            切片长度（Chunk Size）：<strong className="num">{chunkSize} 字</strong>
                          </span>
                          <input
                            type="range"
                            min={30}
                            max={140}
                            step={10}
                            value={chunkSize}
                            onChange={(e) => setChunkSize(Number(e.target.value))}
                            aria-label="切片长度"
                            data-testid="rag-chunk-size-slider"
                          />
                        </label>
                        <label className="ai-slider-row">
                          <span className="xs" style={{ fontWeight: 700 }}>
                            相邻重叠（Overlap）：<strong className="num">{chunkOverlap} 字</strong>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={40}
                            step={5}
                            value={chunkOverlap}
                            onChange={(e) => setChunkOverlap(Number(e.target.value))}
                            aria-label="切片重叠字数"
                            data-testid="rag-overlap-slider"
                          />
                        </label>
                      </div>

                      {ragResult.boundarySplitWarning && (
                        <div className="chip chip-caution" style={{ whiteSpace: 'normal' }}>
                          重叠字数为 0 时，答案线索刚好被切在两块边界上！把 Overlap 调到 15 字可避免断章取义。
                        </div>
                      )}

                      {!ragResult.grounded ? (
                        <div className="ai-lab-caution-box" data-testid="rag-refusal-guard">
                          <strong>防幻觉拒答闸门已触发（最高相似度 {Math.round(ragResult.maxScore * 100)}% &lt; 22%）：</strong>
                          <p className="xs" style={{ marginTop: 4 }}>
                            “真实访谈资料库里没有提到这个问题，AI 必须老实回答不知道，绝不能顺口编造！”
                          </p>
                        </div>
                      ) : (
                        <div className="ai-lab-evidence-box" data-testid="rag-grounded-result">
                          <strong>精准开卷命中（Top-{ragTopK} 证据块已锁定）：</strong>
                          {ragResult.topChunks.map((ck) => (
                            <div key={ck.id} className="xs" style={{ marginTop: 4 }}>
                              <span className="chip chip-evidence num">
                                块 #{ck.index + 1} · 得分 {Math.round(ck.score * 100)}%
                              </span>{' '}
                              {ck.text}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* 全部切片视图 */}
                      <div className="rag-chunks-list" data-testid="rag-chunks-list">
                        {ragResult.chunks.map((ck) => (
                          <div
                            key={ck.id}
                            className={`rag-chunk-item ${ck.selected ? 'is-hit' : ''}`}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                              <span className="xs num" style={{ fontWeight: 700 }}>
                                #{ck.index + 1} [{ck.start}..{ck.end}]
                                {ck.overlapPrefixLen > 0 ? ` (重叠 ${ck.overlapPrefixLen} 字)` : ''}
                              </span>
                              <span className="xs num">得分 {Math.round(ck.score * 100)}%</span>
                            </div>
                            <div className="xs muted" style={{ marginTop: 2 }}>
                              {ck.overlapPrefixLen > 0 ? (
                                <>
                                  <mark className="rag-overlap-mark">
                                    {ck.text.slice(0, ck.overlapPrefixLen)}
                                  </mark>
                                  {ck.text.slice(ck.overlapPrefixLen)}
                                </>
                              ) : (
                                ck.text
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <span className="xs muted">召回块数 Top-K：</span>
                        {[1, 2, 3].map((k) => (
                          <button
                            key={k}
                            type="button"
                            className={`btn btn-sm num ${ragTopK === k ? 'btn-ink' : 'btn-outline'}`}
                            onClick={() => setRagTopK(k)}
                          >
                            Top-{k}
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ── 实验 ④：快直觉 vs 慢思考推理 & 扩散去噪步进器 ───── */}
          {activeLab === 'reasoning' && (
            <div className="ai-lab-panel" data-testid="lab-reasoning-diffusion">
              <div className="ai-lab-two-col">
                {/* 左：System 1 快直觉 vs System 2 慢思考步进 */}
                <div className="section-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <h2 className="h3">
                      {tr(
                        'A. 快直觉 vs 慢思考步进（Reasoning Stepper）',
                        'A. Fast Intuition vs. Step-by-Step Reasoning',
                      )}
                    </h2>
                    <span className="chip chip-ai-core num" data-testid="reasoning-step-badge">
                      {tr(
                        `已验算 ${reasonStep} / ${activeReasonCase.steps.length} 步 · ~${usedReasoningTokens} tokens`,
                        `Verified ${reasonStep} / ${activeReasonCase.steps.length} steps · ~${usedReasoningTokens} tokens`,
                      )}
                    </span>
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {REASONING_CASES.map((rc) => {
                      const caseLabelEn: Record<string, string> = {
                        'strawberry-r': 'Letter-Counting Trap',
                        'breakfast-profit': 'Unit-Math Trap',
                        'version-compare': 'Decimal Comparison Trap',
                      };
                      return (
                        <button
                          key={rc.id}
                          type="button"
                          className={`btn btn-sm ${reasonCaseId === rc.id ? 'btn-ink' : 'btn-outline'}`}
                          onClick={() => setReasonCaseId(rc.id)}
                          data-testid={`reason-case-${rc.id}`}
                        >
                          {isEn ? (caseLabelEn[rc.id] ?? rc.id) : rc.title.split('：')[0]}
                        </button>
                      );
                    })}
                  </div>

                  <div className="ai-lab-prompt-strip">
                    {isEn
                      ? reasonCaseId === 'strawberry-r'
                        ? 'How many letter "r"s appear in the English word "strawberry"?'
                        : reasonCaseId === 'breakfast-profit'
                          ? 'A breakfast box sells for $10, materials cost $6.50, and fixed box fee is $18. What is net profit on 20 boxes?'
                          : 'Which software version number is larger: 9.11 or 9.9?'
                      : activeReasonCase.question}
                  </div>

                  {/* 快直觉踩坑对照 */}
                  <div className="ai-lab-caution-box">
                    <strong className="xs">
                      {isEn
                        ? 'System 1 Instant Guess (No Scratchpad):'
                        : `${isExplorer ? '一眼抢答（不打草稿）' : 'System 1 快直觉一步抢答'}：`}
                    </strong>
                    <div className="small" style={{ fontWeight: 700, marginTop: 2 }}>
                      {isEn
                        ? reasonCaseId === 'strawberry-r'
                          ? '2 (Quick intuition sees the word as subword chunks and misses the double r!)'
                          : reasonCaseId === 'breakfast-profit'
                            ? '$70 (Skipped subtracting the $18 fixed packaging setup fee!)'
                            : '9.11 looks bigger because 11 > 9 (Confused decimal places with semantic versions!)'
                        : activeReasonCase.fastGuess}
                    </div>
                    {!isEn && (
                      <div className="xs muted" style={{ marginTop: 2 }}>
                        {activeReasonCase.fastWhyWrong}
                      </div>
                    )}
                  </div>

                  {/* 慢思考分步草稿 */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="reasoning-steps-list">
                    {activeReasonCase.steps.map((st) => {
                      const unlocked = st.stepNo <= reasonStep;
                      return (
                        <div
                          key={st.stepNo}
                          className={`reason-step-card ${unlocked ? 'is-unlocked' : 'is-locked'}`}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <strong className="xs num">
                              {isEn
                                ? `Scratchpad Step ${st.stepNo}`
                                : `草稿第 ${st.stepNo} 步 · ${st.checkLabel}`}
                            </strong>
                            <span className={`chip num ${unlocked ? 'chip-evidence' : ''}`}>
                              {unlocked ? tr('已校验', 'Verified') : tr('待展开', 'Locked')}
                            </span>
                          </div>
                          {unlocked && (
                            <p className="xs" style={{ marginTop: 4 }}>
                              {isEn
                                ? reasonCaseId === 'strawberry-r'
                                  ? [
                                      'Split into 10 individual characters: s-t-r-a-w-b-e-r-r-y.',
                                      'Check positions 1–5 (s-t-r-a-w): position 3 is "r" -> running count = 1.',
                                      'Check positions 6–10 (b-e-r-r-y): positions 8 and 9 are both "r" -> +2.',
                                      'Sum verified counts: 1 + 2 = 3 occurrences of "r".',
                                    ][st.stepNo - 1] || st.thought
                                  : `Verified intermediate reasoning step ${st.stepNo}.`
                                : st.thought}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={reasonStep <= 1}
                      onClick={() => setReasonStep((s) => Math.max(1, s - 1))}
                    >
                      {tr('退回一步', 'Step Back')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={reasonStep >= activeReasonCase.steps.length}
                      onClick={() => setReasonStep((s) => Math.min(activeReasonCase.steps.length, s + 1))}
                      data-testid="reason-next-step-btn"
                    >
                      {tr('展开下一验算步', 'Unlock Next Reasoning Step')}
                    </button>
                    {reasonStep === activeReasonCase.steps.length && (
                      <span className="chip chip-evidence" data-testid="reason-verified-answer">
                        <IconCheck size={14} />{' '}
                        {isEn
                          ? `Verified Answer: ${
                              reasonCaseId === 'strawberry-r'
                                ? '3 letter "r"s (positions 3, 8, 9)'
                                : reasonCaseId === 'breakfast-profit'
                                  ? '$52 net profit'
                                  : '9.9 > 9.11 as decimals'
                            }`
                          : `验算结论：${activeReasonCase.verifiedAnswer}`}
                      </span>
                    )}
                  </div>
                </div>

                {/* 右：真实 DDPM 余弦调度 Canvas 扩散去噪步进器 */}
                <div className="section-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <h2 className="h3">
                      {tr('B. 扩散去噪步进器（Diffusion Stepper）', 'B. Diffusion Denoising Stepper')}
                    </h2>
                    <span className="chip chip-ai-core num" data-testid="diffusion-snr-badge">
                      Step {diffOutput.step}/{diffOutput.maxSteps} · SNR {diffOutput.snrDb} dB
                    </span>
                  </div>
                  <p className="xs muted">
                    {isEn
                      ? 'Runs live cosine noise schedule x_t = √ᾱ_t · x_0 + √(1 − ᾱ_t) · ε, converging from Step 0 Gaussian static to a crisp Step 20 image.'
                      : isExplorer
                        ? 'AI 画画不是一笔一划描边，而是从满屏雪花噪点出发，一步步把杂点擦掉、让目标画面清晰浮现！'
                        : '实时运行余弦噪声调度 x_t = √ᾱ_t · x_0 + √(1 - ᾱ_t) · ε，从 Step 0 纯高斯雪花逐步收敛到 Step 20 清晰草图。'}
                  </p>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {DIFFUSION_PATTERNS.map((pt) => {
                      const patEn: Record<string, string> = {
                        sunrise: 'Mountain Sunrise',
                        badge: 'Smile Badge',
                        rocket: 'Explorer Rocket',
                      };
                      return (
                        <button
                          key={pt.id}
                          type="button"
                          className={`btn btn-sm ${diffPatternId === pt.id ? 'btn-ink' : 'btn-outline'}`}
                          onClick={() => setDiffPatternId(pt.id)}
                          data-testid={`diff-pattern-${pt.id}`}
                        >
                          {isEn ? (patEn[pt.id] ?? pt.id) : pt.title}
                        </button>
                      );
                    })}
                  </div>

                  {/* 双 Canvas 实时渲染：左=去噪中图像，右=当前待剥离噪声场 */}
                  <div className="diffusion-canvas-row">
                    <div className="diffusion-canvas-card">
                      <span className="xs muted">{tr('当前去噪画面（x_t）', 'Denoising Frame (x_t)')}</span>
                      <canvas
                        ref={denoiseCanvasRef}
                        width={192}
                        height={192}
                        className="diffusion-canvas"
                        data-testid="diffusion-main-canvas"
                        data-step={diffOutput.step}
                        data-snr={diffOutput.snrDb}
                      />
                    </div>
                    <div className="diffusion-canvas-card">
                      <span className="xs muted">{tr('剩余噪声强度（ε）', 'Residual Noise Field (ε)')}</span>
                      <canvas
                        ref={noiseCanvasRef}
                        width={144}
                        height={144}
                        className="diffusion-canvas is-small"
                        data-testid="diffusion-noise-canvas"
                      />
                      <div className="xs num muted" style={{ textAlign: 'center' }}>
                        {tr(
                          `信号权重 ${(diffOutput.signalWeight * 100).toFixed(0)}% · 噪声权重 ${(diffOutput.noiseWeight * 100).toFixed(0)}%`,
                          `Signal ${(diffOutput.signalWeight * 100).toFixed(0)}% · Noise ${(diffOutput.noiseWeight * 100).toFixed(0)}%`,
                        )}
                      </div>
                    </div>
                  </div>

                  <label className="ai-slider-row">
                    <span className="xs" style={{ fontWeight: 700 }}>
                      {tr(
                        '拖动去噪步数（Step 0 雪花噪点 → Step 20 清晰轮廓）：',
                        'Drag Denoising Step (Step 0 Static → Step 20 Clean Shape): ',
                      )}
                      <strong className="num">Step {diffStep}</strong>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={DIFF_MAX_STEPS}
                      step={1}
                      value={diffStep}
                      onChange={(e) => setDiffStep(Number(e.target.value))}
                      aria-label="扩散去噪步数滑块"
                      data-testid="diffusion-step-slider"
                    />
                  </label>

                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setDiffStep(0)}
                    >
                      <IconRefresh size={14} /> {tr('回到纯噪点 (Step 0)', 'Reset to Pure Noise (Step 0)')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={diffStep >= DIFF_MAX_STEPS}
                      onClick={() => setDiffStep((s) => Math.min(DIFF_MAX_STEPS, s + 4))}
                      data-testid="diffusion-step-forward-btn"
                    >
                      {tr('去噪前进 +4 步', 'Denoise +4 Steps')}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
            </>
          )}
        </section>
      )}

      {/* ==================== 馆区二：全球 20 大前沿 AI 研究与应用启发馆 ==================== */}
      {hall === 'frontier' && (
        <AiFrontierGallery
          trackConfig={trackConfig}
          variant="hub"
          loadedVisionCards={loadedVisionCards}
          onOpenLab={(lab) => {
            setLabTier('foundations');
            setActiveLab(lab);
            setHall('labs');
          }}
          onOpenBuildBench={(zone) => onOpenBuildBench(zone)}
          onAdoptInspiration={(domain) => {
            onAdoptFrontierToStation1?.(domain);
            onBackToWorkbench?.(1);
          }}
        />
      )}

      {/* ==================== 馆区三：AI 原理与 5 阶段 Vibe Coding 修炼全景图 ==================== */}
      {hall === 'curriculum' && (
        <section className="ai-curriculum-section" data-testid="ai-curriculum-map">
          <div className="section-card">
            <h2 className="h2">五阶 Vibe Coding 修炼中心 & AI 核心资产全景</h2>
            <p className="xs muted">
              把 AI 底层原理、互动微讲堂、挑错故障靶场与 5 阶段安全造物串成完整修炼路径，点击即可直达实操。
            </p>

            <div className="vibe-stage-rail">
              {VIBE_CODING_STAGES.map((st) => (
                <div key={st.stage} className="vibe-stage-step is-curriculum-card">
                  <span className="vibe-stage-num num">{st.badge}</span>
                  <strong className="small">{st.title}</strong>
                  <p className="xs muted">
                    {isExplorer ? st.juniorAction : st.seniorAction}
                  </p>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() =>
                      st.targetAction === 'build-prototype'
                        ? onOpenBuildBench('prototype')
                        : st.targetAction === 'build-exam'
                          ? onOpenBuildBench('exam')
                          : (setActiveLab('embedding'), setHall('labs'))
                    }
                  >
                    {st.targetLabel}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="ai-lab-two-col">
            <div className="section-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 className="h3">互动微讲堂（{lectures.length} 节）</h3>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => onOpenBuildBench('lecture')}
                >
                  打开全部讲堂
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {lectures.slice(0, 6).map((lec) => (
                  <div key={lec.id} className="ai-lab-subbox">
                    <strong className="small">{isEn && lec.title_en ? lec.title_en : lec.title}</strong>
                    <div className="xs muted">{isEn && lec.summary_en ? lec.summary_en : lec.summary}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="section-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 className="h3">{tr(`坏 AI 挑错故障靶场（${ranges.length} 关）`, `AI Fault Debugging Ranges (${ranges.length})`)}</h3>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => onOpenBuildBench('range')}
                >
                  {tr('进入靶场排错', 'Open Ranges')}
                </button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {ranges.slice(0, 6).map((rg) => (
                  <div key={rg.id} className="ai-lab-subbox">
                    <strong className="small">{isEn && rg.title_en ? rg.title_en : rg.title}</strong>
                    <div className="xs muted">{isEn && rg.summary_en ? rg.summary_en : rg.summary}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {trackAiCards.length > 0 && (
            <div className="section-card">
              <h3 className="h3">
                {tr(
                  `当前档位 AI 核心知识卡总览（${trackAiCards.length} 张）`,
                  `AI Core Knowledge Cards (${trackAiCards.length})`,
                )}
              </h3>
              <div className="frontier-vision-cards-row">
                {trackAiCards.slice(0, 12).map((c) => (
                  <div key={c.id} className="ai-lab-subbox">
                    <strong className="xs">{isEn && c.title_en ? c.title_en : c.title}</strong>
                    <div className="xs muted">{isEn && c.summary_en ? c.summary_en : c.summary}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <TransformerKingdomModal
        open={tkModalOpen}
        initialWorld={tkInitialWorld}
        lang={isEn ? 'en' : 'zh-CN'}
        onClose={() => setTkModalOpen(false)}
      />

      <SparkHearthModal
        open={shModalOpen}
        initialChapter={shInitialChapter}
        initialCodex={shInitialCodex}
        lang={isEn ? 'en' : 'zh-CN'}
        onClose={() => setShModalOpen(false)}
      />
    </div>
  );
};
