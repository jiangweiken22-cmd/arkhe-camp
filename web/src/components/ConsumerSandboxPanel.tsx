import React, { useEffect, useMemo, useState } from 'react';
import type { StationNumber } from '@contracts/tutor-api';
import type { TrackConfig } from '@/config/tracks';
import {
  calibrateConsumerPanel,
  runConsumerPanelSimulate,
  runOfflineDemoPanelCalibrate,
  runOfflineDemoPanelSimulate,
} from '@/services/d6Api';
import {
  createPanelRunOnPb,
  isPbAuthenticated,
  updatePanelRunCalibrationOnPb,
} from '@/services/pb';
import type {
  ConsumerIntentTier,
  PanelCalibrateResponse,
  PanelRunRecord,
  PriceCurvePoint,
  RealPersonTwin,
  SubmissionRecord,
} from '@/types/domain';
import { IconCheck, IconLock, IconPlus, IconShieldCheck, IconSpark, IconTarget } from '@/components/Icons';
import { CalibrationThreeBars } from '@/components/CalibrationThreeBars';

export interface ConsumerSandboxPanelProps {
  ownerId: string;
  projectId: string;
  station: StationNumber;
  trackConfig: TrackConfig;
  twins: RealPersonTwin[];
  projectSubmissions: SubmissionRecord[];
  latestRun: PanelRunRecord | null;
  onPanelRunSaved: (run: PanelRunRecord) => void;
}

const INTENT_TIER_META: Record<ConsumerIntentTier, { label: string; chipClass: string }> = {
  reject: { label: '直接婉拒', chipClass: 'sandbox-tier-reject' },
  hesitant: { label: '观望犹豫', chipClass: 'chip-caution' },
  try_free: { label: '愿免费试', chipClass: '' },
  pay_small: { label: '愿小额试买', chipClass: 'chip-evidence' },
  strong_buy: { label: '明确想买', chipClass: 'chip-evidence' },
};

function ratePct(rate: number | undefined | null): number {
  if (typeof rate !== 'number' || Number.isNaN(rate)) return 0;
  return Math.round(Math.max(0, Math.min(100, rate)));
}

function probPct(prob: number | undefined | null): number {
  if (typeof prob !== 'number' || Number.isNaN(prob)) return 0;
  return Math.round(Math.max(0, Math.min(1, prob)) * 100);
}

/**
 * 价格敏感度需求曲线 SVG（仅当 trackConfig.consumerSandbox.showPriceDemandCurve 为 true 时渲染）
 * 支持叠加真人实测后的贝叶斯校准需求曲线与掉客陡崖价标记。
 */
const PriceDemandCurveSvg: React.FC<{
  simulatedCurve: PriceCurvePoint[];
  calibratedCurve?: PriceCurvePoint[] | null;
  priceCliff?: number | null;
}> = ({ simulatedCurve, calibratedCurve, priceCliff }) => {
  if (simulatedCurve.length < 2) return null;

  const W = 520;
  const H = 200;
  const padL = 44;
  const padR = 24;
  const padT = 22;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const prices = simulatedCurve.map((p) => p.price);
  const minP = Math.min(...prices);
  const maxP = Math.max(...prices, minP + 1);

  const xFor = (price: number) => padL + ((price - minP) / (maxP - minP)) * plotW;
  const yFor = (rate: number) => padT + plotH * (1 - Math.max(0, Math.min(100, rate)) / 100);

  const simPoly = simulatedCurve
    .map((pt) => `${xFor(pt.price).toFixed(1)},${yFor(pt.expected_pay_rate).toFixed(1)}`)
    .join(' ');

  const calPoly =
    calibratedCurve && calibratedCurve.length >= 2
      ? calibratedCurve
          .map((pt) => `${xFor(pt.price).toFixed(1)},${yFor(pt.expected_pay_rate).toFixed(1)}`)
          .join(' ')
      : null;

  const cliffInRange =
    typeof priceCliff === 'number' && priceCliff >= minP && priceCliff <= maxP;

  return (
    <div className="section-card sandbox-curve-card" data-testid="sandbox-price-curve-svg">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <strong className="small">价格敏感度需求曲线（付费转化率随定价变化）</strong>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <span className="chip">实线：AI 沙盘预期</span>
          {calPoly && <span className="chip chip-evidence">绿线：真人实测校准后</span>}
          {cliffInRange && (
            <span className="chip chip-caution num" data-testid="sandbox-price-cliff-chip">
              掉客陡崖价 ¥{priceCliff}
            </span>
          )}
        </div>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="价格敏感度需求曲线图">
        {[0, 50, 100].map((r) => {
          const y = yFor(r);
          return (
            <g key={r}>
              <line
                x1={padL}
                y1={y}
                x2={W - padR}
                y2={y}
                stroke="var(--rule)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="var(--ink-2)">
                {r}%
              </text>
            </g>
          );
        })}

        {cliffInRange && (
          <g>
            <line
              x1={xFor(priceCliff!)}
              y1={padT}
              x2={xFor(priceCliff!)}
              y2={H - padB}
              stroke="var(--caution)"
              strokeWidth="2"
              strokeDasharray="5 4"
            />
            <text
              x={Math.min(W - padR - 4, Math.max(padL + 4, xFor(priceCliff!)))}
              y={padT - 6}
              textAnchor="middle"
              fontSize="10"
              fontWeight="700"
              fill="var(--caution-ink)"
            >
              陡崖 ¥{priceCliff}
            </text>
          </g>
        )}

        <polyline
          fill="none"
          stroke="var(--ink)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={simPoly}
        />
        {simulatedCurve.map((pt) => (
          <g key={`sim-${pt.price}`}>
            <circle
              cx={xFor(pt.price)}
              cy={yFor(pt.expected_pay_rate)}
              r={4}
              fill="var(--ink)"
              stroke="var(--surface)"
              strokeWidth="1.5"
            />
            <text
              x={xFor(pt.price)}
              y={H - 12}
              textAnchor="middle"
              fontSize="10"
              fill="var(--ink-2)"
            >
              ¥{pt.price}
            </text>
          </g>
        ))}

        {calPoly && calibratedCurve && (
          <>
            <polyline
              fill="none"
              stroke="var(--evidence)"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={calPoly}
            />
            {calibratedCurve.map((pt) => (
              <circle
                key={`cal-${pt.price}`}
                cx={xFor(pt.price)}
                cy={yFor(pt.expected_pay_rate)}
                r={4.5}
                fill="var(--evidence)"
                stroke="var(--surface)"
                strokeWidth="1.5"
              />
            ))}
          </>
        )}
      </svg>
    </div>
  );
};

/**
 * Module C.5：多消费者试卖沙盘 + SSR 自由文本购买意愿映射 + 真人实测对撞校准
 * 严格遵循：
 * - 100% 由 trackConfig.consumerSandbox 驱动，零硬编码档位分支
 * - 醒目置顶琥珀/暖墨印章（零红色）
 * - 模拟消费者台词强制无衬线 (--font-sans)；线下真人吐槽原话强制宋体 (--font-quote)
 * - 零 TTS 朗读按钮；模拟结论永不写入量规证据
 */
export const ConsumerSandboxPanel: React.FC<ConsumerSandboxPanelProps> = ({
  ownerId,
  projectId,
  station,
  trackConfig,
  twins,
  projectSubmissions,
  latestRun,
  onPanelRunSaved,
}) => {
  const cfg = trackConfig.consumerSandbox;
  const demoBuildAllowed = import.meta.env.VITE_DEMO_CONTENT === '1';

  // Step 1 表单状态
  const [offerSummary, setOfferSummary] = useState(latestRun?.offer_summary ?? '');
  const [targetAudience, setTargetAudience] = useState(latestRun?.target_audience ?? '');
  const [askPrice, setAskPrice] = useState<string>(
    latestRun?.ask_price !== undefined ? String(latestRun.ask_price) : '10',
  );
  const [predTryHeadcount, setPredTryHeadcount] = useState<number>(() =>
    Math.round(((latestRun?.kid_predicted_try_rate ?? 62.5) / 100) * cfg.cohortSize),
  );
  const [predTryPercent, setPredTryPercent] = useState<number>(() =>
    ratePct(latestRun?.kid_predicted_try_rate ?? 65),
  );
  const [predPayPercent, setPredPayPercent] = useState<number>(() =>
    ratePct(latestRun?.kid_predicted_pay_rate ?? 35),
  );
  const [offlineDemoToggle, setOfflineDemoToggle] = useState(false);

  // 运行状态 & 当前沙盘记录
  const [simLoading, setSimLoading] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [ghostwriteCoach, setGhostwriteCoach] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<PanelRunRecord | null>(latestRun);
  const [pendingQuestions, setPendingQuestions] = useState<string[]>([]);

  // Step 3 真人实测对撞表单状态
  const [realTestedCount, setRealTestedCount] = useState<string>(
    latestRun?.real_tested_count !== undefined ? String(latestRun.real_tested_count) : '5',
  );
  const [realTryCount, setRealTryCount] = useState<string>(
    latestRun?.real_try_count !== undefined ? String(latestRun.real_try_count) : '3',
  );
  const [realPayCount, setRealPayCount] = useState<string>(
    latestRun?.real_pay_count !== undefined ? String(latestRun.real_pay_count) : '1',
  );
  const [quoteDraft, setQuoteDraft] = useState('');
  const [realRejectionQuotes, setRealRejectionQuotes] = useState<string[]>(
    latestRun?.real_rejection_quotes ?? [],
  );
  const [calLoading, setCalLoading] = useState(false);

  useEffect(() => {
    if (latestRun && (!activeRun || activeRun.id !== latestRun.id)) {
      setActiveRun(latestRun);
      setOfferSummary((prev) => prev || latestRun.offer_summary);
      if (latestRun.real_rejection_quotes?.length) {
        setRealRejectionQuotes(latestRun.real_rejection_quotes);
      }
    }
  }, [latestRun, activeRun]);

  // 自动收集本项目已通过 72h 扫码核验的回执 ID
  const verifiedReceiptIds = useMemo(() => {
    const ids: string[] = [];
    for (const sub of projectSubmissions) {
      for (const ev of sub.evidence) {
        if (ev.receipt?.status === 'confirmed') {
          ids.push(ev.receipt.id);
        }
      }
    }
    return ids;
  }, [projectSubmissions]);

  // 自动带入 ② 站真人分身作为锚点（严格对齐 contracts/tutor-api.ts PanelRealTwinInput）
  const realTwinsPayload = useMemo(
    () =>
      twins
        .map((t) => ({
          twin_id: t.id,
          display_name: t.persona_label,
          quotes: t.quotes.map((q) => q.text).filter(Boolean),
        }))
        .filter((t) => t.quotes.length > 0),
    [twins],
  );

  // 严格遵循契约：kid_predicted_try_rate / kid_predicted_pay_rate 为 0..100 百分数
  const computedKidTryRate =
    cfg.predictInputMode === 'headcount'
      ? Number(
          Math.min(100, Math.max(0, (predTryHeadcount / Math.max(1, cfg.cohortSize)) * 100)).toFixed(1),
        )
      : Math.min(100, Math.max(0, predTryPercent));

  const computedKidPayRate = cfg.showPayRateInput
    ? Math.min(100, Math.max(0, predPayPercent))
    : undefined;

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedOffer = offerSummary.trim();
    if (!trimmedOffer || simLoading) return;

    setSimLoading(true);
    setStatusNotice(null);
    setGhostwriteCoach(null);

    const numericPrice = cfg.priceInputEnabled
      ? Math.max(0, Number(askPrice) || 0)
      : undefined;

    const reqPayload = {
      project_id: projectId,
      station,
      track: trackConfig.track,
      offer_summary: trimmedOffer,
      target_audience: targetAudience.trim() || undefined,
      ask_price: numericPrice,
      kid_predicted_try_rate: computedKidTryRate,
      kid_predicted_pay_rate: computedKidPayRate,
      real_twins: realTwinsPayload.length > 0 ? realTwinsPayload : undefined,
    };

    try {
      const resp =
        demoBuildAllowed && offlineDemoToggle && !isPbAuthenticated()
          ? runOfflineDemoPanelSimulate(reqPayload, cfg.cohortSize)
          : await runConsumerPanelSimulate(reqPayload);

      if (resp.refused_ghostwrite) {
        setGhostwriteCoach(
          resp.coach_prompt ||
            '请先用自己的话写清你要做什么、卖给谁，再开启试卖沙盘听大家挑刺哦。',
        );
        return;
      }

      const lockedAt = new Date().toISOString();
      let savedRun: PanelRunRecord = {
        id: `panel-local-${Date.now()}`,
        project_id: projectId,
        station,
        track: trackConfig.track,
        status: 'simulated',
        offer_summary: trimmedOffer,
        target_audience: targetAudience.trim() || undefined,
        ask_price: numericPrice,
        kid_predicted_try_rate: computedKidTryRate,
        kid_predicted_pay_rate: computedKidPayRate,
        personas: resp.personas,
        summary: resp.summary,
        locked_at: lockedAt,
        calibration: null,
        persisted_in_pb: false,
      };

      if (isPbAuthenticated()) {
        try {
          savedRun = await createPanelRunOnPb({
            owner: ownerId,
            project: projectId,
            station,
            track: trackConfig.track,
            offer_summary: trimmedOffer,
            target_audience: targetAudience.trim() || undefined,
            ask_price: numericPrice,
            kid_predicted_try_rate: computedKidTryRate,
            kid_predicted_pay_rate: computedKidPayRate,
            personas: resp.personas,
            summary: resp.summary,
            locked_at: lockedAt,
          });
        } catch (pbErr) {
          const msg = pbErr instanceof Error ? pbErr.message : '云端暂未同步';
          setStatusNotice(`试卖结果已生成，但未能写入 PocketBase（${msg}），请稍后重试保存。`);
        }
      } else {
        setStatusNotice('当前未登录 PocketBase：本次沙盘结果仅在当前页面展示，未写入云端档案。');
      }

      setActiveRun(savedRun);
      onPanelRunSaved(savedRun);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '试卖沙盘暂时不可用，请稍后重试。');
    } finally {
      setSimLoading(false);
    }
  };

  const handleAddPendingQuestion = (question: string) => {
    const clean = question.trim();
    if (!clean) return;
    setPendingQuestions((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
  };

  const handleAddRejectionQuote = () => {
    const clean = quoteDraft.trim();
    if (!clean) return;
    setRealRejectionQuotes((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    setQuoteDraft('');
  };

  const handleCalibrate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRun || calLoading) return;

    const tested = Math.max(1, Math.floor(Number(realTestedCount) || 0));
    const tried = Math.min(tested, Math.max(0, Math.floor(Number(realTryCount) || 0)));
    const paid = Math.min(tried, Math.max(0, Math.floor(Number(realPayCount) || 0)));
    const finalQuotes = quoteDraft.trim()
      ? Array.from(new Set([...realRejectionQuotes, quoteDraft.trim()]))
      : realRejectionQuotes;
    if (quoteDraft.trim()) {
      setRealRejectionQuotes(finalQuotes);
      setQuoteDraft('');
    }

    setCalLoading(true);
    setStatusNotice(null);

    const calReq = {
      project_id: projectId,
      panel_run_id: activeRun.persisted_in_pb ? activeRun.id : undefined,
      track: trackConfig.track,
      simulated_try_rate: activeRun.summary.simulated_try_rate,
      simulated_pay_rate: activeRun.summary.simulated_pay_rate,
      kid_predicted_try_rate: activeRun.kid_predicted_try_rate,
      kid_predicted_pay_rate: activeRun.kid_predicted_pay_rate,
      price_curve: activeRun.summary.price_curve,
      real_tested_count: tested,
      real_try_count: tried,
      real_pay_count: paid,
      verified_receipt_count: Math.min(tested, verifiedReceiptIds.length),
      real_rejection_quotes: finalQuotes,
    };

    try {
      const calResp: PanelCalibrateResponse =
        demoBuildAllowed && offlineDemoToggle && !isPbAuthenticated()
          ? runOfflineDemoPanelCalibrate(calReq)
          : await calibrateConsumerPanel(calReq);

      let nextRun: PanelRunRecord = {
        ...activeRun,
        status: 'calibrated',
        real_tested_count: tested,
        real_try_count: tried,
        real_pay_count: paid,
        real_receipt_ids: verifiedReceiptIds,
        real_rejection_quotes: finalQuotes,
        calibration: calResp,
      };

      if (isPbAuthenticated() && activeRun.persisted_in_pb) {
        try {
          nextRun = await updatePanelRunCalibrationOnPb(activeRun.id, {
            projectId,
            track: trackConfig.track,
            real_tested_count: tested,
            real_try_count: tried,
            real_pay_count: paid,
            real_receipt_ids: verifiedReceiptIds,
            real_rejection_quotes: finalQuotes,
            calibration_json: calResp,
          });
        } catch (pbErr) {
          const msg = pbErr instanceof Error ? pbErr.message : '云端更新失败';
          setStatusNotice(`对撞校准已算完，但未能更新 PocketBase（${msg}）。`);
        }
      }

      setActiveRun(nextRun);
      onPanelRunSaved(nextRun);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '真人实测对撞校准失败，请稍后重试。');
    } finally {
      setCalLoading(false);
    }
  };

  return (
    <section
      className="sandbox-shell"
      aria-label={cfg.panelTitle}
      data-testid="consumer-sandbox-panel"
    >
      {/* 置顶琥珀/暖墨防误判印章（严格零红色） */}
      <div className="sandbox-seal" role="status" data-testid="sandbox-ai-seal">
        <IconShieldCheck size={17} />
        <span>{cfg.sealText}</span>
      </div>

      <header className="sandbox-header">
        <div>
          <div className="xs muted num">
            试卖沙盘 · 模拟样本 {cfg.cohortSize} 位 · 第 {String(station).padStart(2, '0')} 站可用
          </div>
          <h2 className="h2" style={{ marginTop: 4 }}>
            {cfg.panelTitle}
          </h2>
          <p className="xs muted" style={{ marginTop: 4 }}>
            {cfg.headerSubtitle}
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {realTwinsPayload.length > 0 && (
            <span className="twin-badge" data-testid="sandbox-anchors-chip">
              {cfg.anchorsChipPrefix} {realTwinsPayload.length} 位
            </span>
          )}
          {demoBuildAllowed && !isPbAuthenticated() && (
            <label className="chip" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={offlineDemoToggle}
                onChange={(e) => setOfflineDemoToggle(e.target.checked)}
              />
              <span>离线演示数据</span>
            </label>
          )}
        </div>
      </header>

      {/* 温和非红色状态提示（后端不可达或未登录 PB 时显式告知，绝不静默伪造） */}
      {statusNotice && (
        <div
          className="sandbox-notice-caution"
          role="status"
          data-testid="sandbox-status-notice"
        >
          {statusNotice}
        </div>
      )}

      {/* ==================== STEP 1: 先押注再开市 ==================== */}
      <form className="section-card sandbox-step-card" onSubmit={handleSimulate} data-testid="sandbox-step-1">
        <div className="sandbox-step-head">
          <span className="chip num">STEP 1</span>
          <strong className="small">{cfg.step1Title}</strong>
        </div>

        <label className="sandbox-field">
          <span className="xs muted">我的方案与核心卖点（用你自己的话写，AI 不代写）</span>
          <textarea
            className="field-textarea"
            rows={3}
            value={offerSummary}
            onChange={(e) => setOfferSummary(e.target.value)}
            placeholder={cfg.offerPlaceholder}
            required
            data-testid="sandbox-offer-input"
          />
        </label>

        <div className="sandbox-two-col">
          <label className="sandbox-field">
            <span className="xs muted">想卖给谁（目标人群，选填）</span>
            <input
              type="text"
              className="field-input"
              value={targetAudience}
              onChange={(e) => setTargetAudience(e.target.value)}
              placeholder={cfg.audiencePlaceholder}
              data-testid="sandbox-audience-input"
            />
          </label>

          {cfg.priceInputEnabled && (
            <label className="sandbox-field">
              <span className="xs muted">拟定售价（元）</span>
              <input
                type="number"
                min={0}
                max={999}
                step={1}
                className="field-input num"
                value={askPrice}
                onChange={(e) => setAskPrice(e.target.value)}
                data-testid="sandbox-price-input"
              />
            </label>
          )}
        </div>

        {/* 押注预期区（由 trackConfig.consumerSandbox.predictInputMode 驱动） */}
        <div className="sandbox-predict-box">
          <div className="small" style={{ fontWeight: 700 }}>
            <IconLock size={15} /> {cfg.predictPrompt}
          </div>

          {cfg.predictInputMode === 'headcount' ? (
            <div className="sandbox-slider-row">
              <input
                type="range"
                min={0}
                max={cfg.cohortSize}
                step={1}
                value={predTryHeadcount}
                onChange={(e) => setPredTryHeadcount(Number(e.target.value))}
                aria-label="预估愿意试的人数"
                data-testid="sandbox-predict-try-slider"
              />
              <span className="chip num" data-testid="sandbox-predict-try-val">
                我猜 {predTryHeadcount} / {cfg.cohortSize} 人愿意试（{ratePct(computedKidTryRate)}%）
              </span>
            </div>
          ) : (
            <div className="sandbox-two-col">
              <label className="sandbox-field">
                <span className="xs muted num">预估试用率：{predTryPercent}%</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={predTryPercent}
                  onChange={(e) => setPredTryPercent(Number(e.target.value))}
                  aria-label="预估试用率百分比"
                  data-testid="sandbox-predict-try-slider"
                />
              </label>
              {cfg.showPayRateInput && (
                <label className="sandbox-field">
                  <span className="xs muted num">预估付费转化率：{predPayPercent}%</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={predPayPercent}
                    onChange={(e) => setPredPayPercent(Number(e.target.value))}
                    aria-label="预估付费转化率百分比"
                    data-testid="sandbox-predict-pay-slider"
                  />
                </label>
              )}
            </div>
          )}
        </div>

        {/* 温和反代写引导卡 */}
        {ghostwriteCoach && (
          <div
            className="sandbox-ghostwrite-box"
            role="note"
            data-testid="sandbox-ghostwrite-coach"
          >
            <strong className="small">源点导师小提醒 · 先用你自己的话写</strong>
            <p className="small">{ghostwriteCoach}</p>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <span className="xs muted">
            开市后你的押注将被时间戳封存，方便下一步与真人实测对照。
          </span>
          <button
            type="submit"
            className={`btn ${activeRun ? 'btn-ink' : 'btn-primary'}`}
            disabled={simLoading || !offerSummary.trim()}
            data-testid="sandbox-simulate-btn"
          >
            <IconSpark size={17} />
            {simLoading ? '正在请虚拟顾客看方案…' : activeRun ? '重新押注并试卖' : '锁定预期并开市试卖'}
          </button>
        </div>
      </form>

      {/* ==================== STEP 2: 多消费者自由文本反应墙 & 意愿分布 ==================== */}
      {activeRun && (
        <div className="sandbox-step-stack" data-testid="sandbox-step-2">
          <div className="section-card">
            <div className="sandbox-step-head" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="chip num">STEP 2</span>
                <strong className="small">
                  {cfg.step2Title}（共 {activeRun.personas.length} 位 · 无衬线字体区分 AI 模拟）
                </strong>
              </div>
              <span className="chip chip-caution">非真人证据</span>
            </div>

            {/* 聚合概览指标 */}
            <div className="sandbox-metrics-grid">
              <div className="stat-tile" style={{ padding: 10 }}>
                <div className="xs muted">你刚才猜的</div>
                <div className="h2 num" data-testid="sandbox-metric-kid-try">{ratePct(activeRun.summary.kid_predicted_try_rate)}%</div>
                <div className="xs muted">预期试用率</div>
              </div>
              <div className="stat-tile" style={{ padding: 10 }}>
                <div className="xs muted">{cfg.threeBarsAiLabel}试用率</div>
                <div className="h2 num" data-testid="sandbox-metric-sim-try">{ratePct(activeRun.summary.simulated_try_rate)}%</div>
                <div className="xs muted" data-testid="sandbox-metric-sim-pay">
                  模拟付费率 {ratePct(activeRun.summary.simulated_pay_rate)}%
                </div>
              </div>
              {cfg.showSsrMetricsDetail && (
                <div className="stat-tile" style={{ padding: 10 }}>
                  <div className="xs muted">乐观偏差（你 - AI）</div>
                  <div className="h2 num" data-testid="sandbox-metric-optimism-gap">
                    {activeRun.summary.prediction_optimism_gap >= 0 ? '+' : ''}
                    {Math.round(activeRun.summary.prediction_optimism_gap)}%
                  </div>
                  <div className="xs muted">正值代表你比沙盘更乐观</div>
                </div>
              )}
            </div>

            {cfg.showSsrMetricsDetail && activeRun.summary.disclaimer && (
              <p className="xs muted" style={{ marginTop: 4 }}>
                {activeRun.summary.disclaimer}
              </p>
            )}

            {/* 消费者卡片墙（8 张或 12 张） */}
            <div className="sandbox-persona-grid" data-testid="sandbox-persona-grid">
              {activeRun.personas.map((p) => {
                const tier = INTENT_TIER_META[p.intent_tier] ?? INTENT_TIER_META.hesitant;
                const alreadyAdded = pendingQuestions.includes(p.falsification_question);
                return (
                  <article
                    key={p.persona_id}
                    className={`sandbox-persona-card ${p.source === 'real_twin_anchor' ? 'is-anchor' : ''}`}
                    data-testid="sandbox-persona-card"
                  >
                    <div className="sandbox-persona-top">
                      <div style={{ minWidth: 0 }}>
                        <strong className="small">{p.display_name}</strong>
                        <div className="xs muted">
                          {p.archetype} · {p.age_label}
                        </div>
                      </div>
                      <span className={`chip ${tier.chipClass}`}>{tier.label}</span>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      <span className="chip">{p.budget_label}</span>
                      {p.source === 'real_twin_anchor' && (
                        <span
                          className="twin-badge"
                          data-testid="persona-twin-anchor-badge"
                        >
                          {cfg.personaAnchorBadge}
                        </span>
                      )}
                    </div>

                    {/* 字体铁律：模拟消费者台词强制使用 --font-sans，绝不用宋体 */}
                    <p className="sandbox-gut-text" data-testid="sim-gut-reaction">
                      “{p.gut_reaction}”
                    </p>

                    <div className="sandbox-objection-line xs">
                      <span className="muted">主要卡点：</span>
                      <span>{p.concrete_objection}</span>
                    </div>

                    {cfg.showSsrMetricsDetail && (
                      <div className="xs muted num">
                        试用 {probPct(p.try_prob)}% · 付费 {probPct(p.pay_prob)}% · 心理上限 ¥{p.max_willing_price}
                      </div>
                    )}

                    <div className="sandbox-falsify-box">
                      <div className="xs muted">带去问真人的验证题</div>
                      <div className="xs">{p.falsification_question}</div>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        disabled={alreadyAdded}
                        onClick={() => handleAddPendingQuestion(p.falsification_question)}
                        data-testid="add-falsification-btn"
                      >
                        {alreadyAdded ? (
                          <>
                            <IconCheck size={14} /> 已加入待验证清单
                          </>
                        ) : (
                          <>
                            <IconPlus size={14} /> 加入待验证问题清单
                          </>
                        )}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>

          {/* 待验证问题清单（绝不写入量规 evidence） */}
          {pendingQuestions.length > 0 && (
            <div className="section-card" data-testid="sandbox-pending-questions">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                <strong className="small">我的线下待验证问题清单（{pendingQuestions.length} 条）</strong>
                <span className="xs muted">带去问真实同学或家长，不直接写入作品证据</span>
              </div>
              <ul style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {pendingQuestions.map((q, idx) => (
                  <li key={idx} className="small">
                    {idx + 1}. {q}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Top 阻力排行 & 线下验证行动 */}
          {activeRun.summary.top_objections.length > 0 && (
            <div className="section-card" data-testid="sandbox-top-objections">
              <strong className="small">Top 阻力排行（虚拟顾客最常摇头的原因）</strong>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {activeRun.summary.top_objections.map((obj, idx) => {
                  const widthPct = Math.max(
                    12,
                    Math.min(100, Math.round((obj.count / Math.max(1, activeRun.personas.length)) * 100)),
                  );
                  return (
                    <div key={`${obj.reason}-${idx}`} className="sandbox-objection-row">
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <span className="small">
                          #{idx + 1} {obj.reason}
                        </span>
                        <span className="xs muted num">
                          {obj.count} 位提及 · 例：{obj.example_persona}
                        </span>
                      </div>
                      <div className="sandbox-clash-track" aria-hidden="true">
                        <div className="sandbox-clash-fill is-ai" style={{ width: `${widthPct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>

              {activeRun.summary.actionable_real_world_tasks.length > 0 && (
                <div className="sandbox-tasks-box">
                  <div className="xs muted" style={{ fontWeight: 700 }}>
                    建议马上做的线下真人验证
                  </div>
                  <ul style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {activeRun.summary.actionable_real_world_tasks.map((task, idx) => (
                      <li key={idx} className="xs">
                        • {task}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* 进阶版专属：价格敏感度需求曲线 SVG（100% 由 cfg.showPriceDemandCurve 控制） */}
          {cfg.showPriceDemandCurve && activeRun.summary.price_curve.length >= 2 && (
            <PriceDemandCurveSvg
              simulatedCurve={activeRun.summary.price_curve}
              calibratedCurve={activeRun.calibration?.calibrated_price_curve ?? null}
              priceCliff={activeRun.summary.price_cliff}
            />
          )}

          {/* ==================== STEP 3: 真人实测打脸对撞（Reality Clash） ==================== */}
          <form
            className="section-card sandbox-step-card"
            onSubmit={handleCalibrate}
            data-testid="sandbox-step-3"
          >
            <div className="sandbox-step-head" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span className="chip num">STEP 3</span>
                <strong className="small">{cfg.step3Title}</strong>
              </div>
              <span className="chip chip-evidence num">
                {cfg.receiptsChipPrefix} {verifiedReceiptIds.length} 份
              </span>
            </div>

            <div className="sandbox-three-col">
              <label className="sandbox-field">
                <span className="xs muted">线下实际测试人数</span>
                <input
                  type="number"
                  min={1}
                  max={500}
                  className="field-input num"
                  value={realTestedCount}
                  onChange={(e) => setRealTestedCount(e.target.value)}
                  required
                  data-testid="calibrate-tested-input"
                />
              </label>
              <label className="sandbox-field">
                <span className="xs muted">真人实际愿意试用人数</span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  className="field-input num"
                  value={realTryCount}
                  onChange={(e) => setRealTryCount(e.target.value)}
                  required
                  data-testid="calibrate-try-input"
                />
              </label>
              <label className="sandbox-field">
                <span className="xs muted">真人实际愿意付费人数</span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  className="field-input num"
                  value={realPayCount}
                  onChange={(e) => setRealPayCount(e.target.value)}
                  required
                  data-testid="calibrate-pay-input"
                />
              </label>
            </div>

            {/* 线下真人吐槽/拒绝原话录入（宋体展示） */}
            <div className="sandbox-field">
              <span className="xs muted">记下线下真人吐槽或拒绝原话（真实声音将用宋体呈现）</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="text"
                  className="field-input"
                  style={{ flex: '1 1 220px' }}
                  value={quoteDraft}
                  onChange={(e) => setQuoteDraft(e.target.value)}
                  placeholder="一字不改记下真人拒绝或吐槽的原话，例如：10块钱太贵了，校门口才卖5块"
                  data-testid="calibrate-quote-input"
                />
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={handleAddRejectionQuote}
                  data-testid="calibrate-add-quote-btn"
                >
                  <IconPlus size={14} /> 记一句原话
                </button>
              </div>
            </div>

            {realRejectionQuotes.length > 0 && (
              <div className="sandbox-real-quotes" data-testid="sandbox-real-quotes-wall">
                <div className="xs muted">线下真人拒绝/吐槽原话（宋体 · 真实声音）</div>
                {realRejectionQuotes.map((q, idx) => (
                  <div key={idx} className="quote-block">
                    <span className="xs muted">线下实测真人 #{idx + 1}</span>
                    <span className="quote-text quote-serif" data-testid="real-rejection-quote">
                      “{q}”
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={calLoading}
                data-testid="sandbox-calibrate-btn"
              >
                <IconTarget size={17} />
                {calLoading ? '正在整理比对结果…' : cfg.calibrateBtnLabel}
              </button>
            </div>
          </form>

          {/* 校准结果区：三柱对撞图 + 现实破壁者徽章 + 反思追问 */}
          {activeRun.calibration && (
            <div className="section-card sandbox-calibrated-card" data-testid="sandbox-calibration-result">
              {activeRun.calibration.reality_breaker_unlocked && (
                <div className="reality-breaker-badge" data-testid="reality-breaker-badge">
                  <IconShieldCheck size={18} />
                  <span>
                    {activeRun.calibration.badge_label || '现实破壁者 · 用真人实测校准了 AI 预测'}
                  </span>
                </div>
              )}

              {cfg.showCalibrationThreeBars && (
                <CalibrationThreeBars
                  kidTryRate={activeRun.kid_predicted_try_rate}
                  simTryRate={activeRun.summary.simulated_try_rate}
                  realTryRate={activeRun.calibration.real_try_rate}
                  kidPayRate={activeRun.kid_predicted_pay_rate}
                  simPayRate={activeRun.summary.simulated_pay_rate}
                  realPayRate={activeRun.calibration.real_pay_rate}
                  showPayMetric={cfg.showPayRateInput}
                  title={cfg.threeBarsTitle}
                  subtitle={cfg.threeBarsSubtitle}
                  aiLabel={cfg.threeBarsAiLabel}
                  realLabel={cfg.threeBarsRealLabel}
                />
              )}

              <div className="sandbox-gap-row xs num">
                <span className="chip" data-testid="sandbox-kid-real-gap">
                  你与真人相差：{activeRun.calibration.kid_vs_real_gap >= 0 ? '+' : ''}
                  {Math.round(activeRun.calibration.kid_vs_real_gap)}%
                </span>
                <span className="chip chip-caution" data-testid="sandbox-ai-real-gap">
                  AI 与真人相差：{activeRun.calibration.ai_vs_real_gap >= 0 ? '+' : ''}
                  {Math.round(activeRun.calibration.ai_vs_real_gap)}%
                </span>
              </div>

              {activeRun.calibration.reflection_prompt && (
                <div className="sandbox-reflection-box">
                  <div className="xs muted" style={{ fontWeight: 700 }}>
                    {cfg.reflectionTitle}
                  </div>
                  <p className="small">{activeRun.calibration.reflection_prompt}</p>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
