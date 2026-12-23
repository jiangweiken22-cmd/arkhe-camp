import React, { useMemo, useState } from 'react';
import { IconCheck, IconCpu, IconRefresh, IconSpark } from '@/components/Icons';

export interface AiUnitMarginLabProps {
  lang: 'zh' | 'en';
}

interface EconomicsInputs {
  payingUsers: number;
  dailyActivePct: number;
  turnsPerDay: number;
  avgInputTokens: number;
  avgOutputTokens: number;
  cacheHitPct: number;
  subscriptionPrice: number;
  smallModelSharePct: number;
  cac: number;
  monthlyChurnPct: number;
}

interface EconomicsResult {
  monthlyTurnsPerUser: number;
  frontierTokenCostPerUser: number;
  smallTokenCostPerUser: number;
  monthlyTokenCogsPerUser: number;
  paymentFeePerUser: number;
  totalVariableCogsPerUser: number;
  contributionPerUser: number;
  aiGrossMarginPct: number;
  naiveRevenueLtv: number;
  adjustedLtv: number;
  ltvOverstatementPct: number;
  cacPaybackMonths: number;
  naiveLtvCac: number;
  adjustedLtvCac: number;
  mrr: number;
  monthlyTokenBill: number;
  monthlyGrossProfit: number;
}

// Transparent deterministic API price deck ($ per 1M tokens)
const FRONTIER_IN_PER_1M = 3.0;
const FRONTIER_IN_CACHED_PER_1M = 0.3;
const FRONTIER_OUT_PER_1M = 15.0;
const SMALL_IN_PER_1M = 0.15;
const SMALL_IN_CACHED_PER_1M = 0.03;
const SMALL_OUT_PER_1M = 0.6;
const PAYMENT_FEE_RATE = 0.03;

const DEFAULT_INPUTS: EconomicsInputs = {
  payingUsers: 2000,
  dailyActivePct: 55,
  turnsPerDay: 35,
  avgInputTokens: 8000,
  avgOutputTokens: 700,
  cacheHitPct: 15,
  subscriptionPrice: 25,
  smallModelSharePct: 25,
  cac: 55,
  monthlyChurnPct: 7,
};

function computeEconomics(inp: EconomicsInputs): EconomicsResult {
  const monthlyTurnsPerUser = 30 * (inp.dailyActivePct / 100) * inp.turnsPerDay;
  const cacheRate = inp.cacheHitPct / 100;
  const smallShare = inp.smallModelSharePct / 100;
  const frontierShare = 1 - smallShare;

  const effFrontierIn =
    FRONTIER_IN_PER_1M * (1 - cacheRate) + FRONTIER_IN_CACHED_PER_1M * cacheRate;
  const effSmallIn = SMALL_IN_PER_1M * (1 - cacheRate) + SMALL_IN_CACHED_PER_1M * cacheRate;

  const frontierTurnCost =
    (inp.avgInputTokens / 1_000_000) * effFrontierIn +
    (inp.avgOutputTokens / 1_000_000) * FRONTIER_OUT_PER_1M;
  const smallTurnCost =
    (inp.avgInputTokens / 1_000_000) * effSmallIn +
    (inp.avgOutputTokens / 1_000_000) * SMALL_OUT_PER_1M;

  const frontierTokenCostPerUser = monthlyTurnsPerUser * frontierShare * frontierTurnCost;
  const smallTokenCostPerUser = monthlyTurnsPerUser * smallShare * smallTurnCost;
  const monthlyTokenCogsPerUser = frontierTokenCostPerUser + smallTokenCostPerUser;

  const paymentFeePerUser = inp.subscriptionPrice * PAYMENT_FEE_RATE;
  const totalVariableCogsPerUser = monthlyTokenCogsPerUser + paymentFeePerUser;
  const contributionPerUser = inp.subscriptionPrice - totalVariableCogsPerUser;
  const aiGrossMarginPct =
    inp.subscriptionPrice > 0 ? (contributionPerUser / inp.subscriptionPrice) * 100 : 0;

  const churnRate = Math.max(0.01, inp.monthlyChurnPct / 100);
  const naiveRevenueLtv = inp.subscriptionPrice / churnRate;
  const adjustedLtv = contributionPerUser / churnRate;
  const ltvOverstatementPct =
    naiveRevenueLtv > 0
      ? ((naiveRevenueLtv - Math.max(0, adjustedLtv)) / naiveRevenueLtv) * 100
      : 0;

  const cacPaybackMonths =
    contributionPerUser > 0 ? inp.cac / contributionPerUser : Number.POSITIVE_INFINITY;
  const naiveLtvCac = inp.cac > 0 ? naiveRevenueLtv / inp.cac : 0;
  const adjustedLtvCac = inp.cac > 0 ? adjustedLtv / inp.cac : 0;

  const mrr = inp.payingUsers * inp.subscriptionPrice;
  const monthlyTokenBill = inp.payingUsers * monthlyTokenCogsPerUser;
  const monthlyGrossProfit = inp.payingUsers * contributionPerUser;

  return {
    monthlyTurnsPerUser,
    frontierTokenCostPerUser,
    smallTokenCostPerUser,
    monthlyTokenCogsPerUser,
    paymentFeePerUser,
    totalVariableCogsPerUser,
    contributionPerUser,
    aiGrossMarginPct,
    naiveRevenueLtv,
    adjustedLtv,
    ltvOverstatementPct,
    cacPaybackMonths,
    naiveLtvCac,
    adjustedLtvCac,
    mrr,
    monthlyTokenBill,
    monthlyGrossProfit,
  };
}

function money(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return 'N/A';
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(n).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export const AiUnitMarginLab: React.FC<AiUnitMarginLabProps> = ({ lang }) => {
  const t = (zh: string, en: string) => (lang === 'en' ? en : zh);

  const [inputs, setInputs] = useState<EconomicsInputs>(DEFAULT_INPUTS);
  const [baselineSnapshot, setBaselineSnapshot] = useState<EconomicsInputs | null>(null);

  const updateField = <K extends keyof EconomicsInputs>(key: K, val: EconomicsInputs[K]) => {
    setInputs((prev) => ({ ...prev, [key]: val }));
  };

  const result = useMemo(() => computeEconomics(inputs), [inputs]);
  const baselineResult = useMemo(
    () => (baselineSnapshot ? computeEconomics(baselineSnapshot) : null),
    [baselineSnapshot],
  );

  const handleOneClickOptimize = () => {
    setBaselineSnapshot(inputs);
    setInputs((prev) => ({
      ...prev,
      smallModelSharePct: 80,
      cacheHitPct: 75,
    }));
  };

  const handlePowerUserStress = () => {
    setBaselineSnapshot(null);
    setInputs({
      payingUsers: 2000,
      dailyActivePct: 75,
      turnsPerDay: 45,
      avgInputTokens: 12000,
      avgOutputTokens: 900,
      cacheHitPct: 10,
      subscriptionPrice: 20,
      smallModelSharePct: 10,
      cac: 60,
      monthlyChurnPct: 8,
    });
  };

  const handleReset = () => {
    setBaselineSnapshot(null);
    setInputs(DEFAULT_INPUTS);
  };

  // Margin gauge visual state: warning amber <45%, healthy green >=55%, redline <0%
  const marginTone =
    result.aiGrossMarginPct < 0
      ? {
          color: '#b4232a',
          bg: '#fdebeb',
          edge: '#f1b5b7',
          labelZh: '毛利倒挂 (每增1单亏钱)',
          labelEn: 'Underwater (Negative Margin)',
        }
      : result.aiGrossMarginPct < 45
        ? {
            color: '#d98c16',
            bg: '#fef6e7',
            edge: '#efd097',
            labelZh: '预警区间 (< 45% 算力吞噬毛利)',
            labelEn: 'Warning Amber (< 45% Margin)',
          }
        : result.aiGrossMarginPct < 55
          ? {
              color: '#c84b15',
              bg: '#fff4ed',
              edge: '#f3c8b2',
              labelZh: '临界观察 (45% - 55%)',
              labelEn: 'Borderline (45% - 55%)',
            }
          : {
              color: '#1b7f56',
              bg: '#edf7f2',
              edge: '#b7dfc9',
              labelZh: '健康 SaaS 区间 (>= 55%)',
              labelEn: 'Healthy Green (>= 55% Margin)',
            };

  // SVG semicircle gauge geometry (clamped 0..100%)
  const gaugePct = Math.max(0, Math.min(100, result.aiGrossMarginPct));
  const gaugeRadius = 74;
  const gaugeCirc = Math.PI * gaugeRadius;
  const gaugeDash = (gaugePct / 100) * gaugeCirc;

  // LTV comparison bars
  const maxLtvPlot = Math.max(100, result.naiveRevenueLtv, Math.abs(result.adjustedLtv), inputs.cac);
  const naiveBarPct = (result.naiveRevenueLtv / maxLtvPlot) * 100;
  const adjBarPct = (Math.max(0, result.adjustedLtv) / maxLtvPlot) * 100;
  const cacBarPct = (inputs.cac / maxLtvPlot) * 100;

  return (
    <div className="ai-labs-container" data-testid="lab-ai-margin">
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
              <span className="chip chip-biz-core">
                <IconCpu size={13} /> {t('实验 04 · MBA x AI 算力单位经济与模型路由', 'Lab 04 · AI Compute Unit Economics')}
              </span>
              <span className="chip num">LTV_adj = (Price - TokenCOGS - Fee) / Churn</span>
            </div>
            <h2 className="h2" style={{ marginTop: 8 }}>
              {t(
                'AI 产品毛利率、模型路由与 LTV 虚高陷阱推演台',
                'MBA x AI Unit Margin, Model Routing & LTV Trap Lab',
              )}
            </h2>
            <p className="small muted" style={{ marginTop: 4, maxWidth: '80ch' }}>
              {t(
                '传统 SaaS 边际成本接近零，而 AI 产品每次对话都要消耗真实 Token 算力。调节活跃度、上下文长度、小模型路由比例与缓存命中率，实时揭露用“收入口径 LTV”估值带来的 20%-60% 虚高陷阱。',
                'Unlike zero-marginal-cost SaaS, every AI turn burns variable token COGS. Tune DAU, context length, small-model routing, and prompt caching to expose the 20%-40%+ naive revenue LTV overstatement trap.',
              )}
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleOneClickOptimize}
              data-testid="margin-optimize-btn"
            >
              <IconSpark size={15} />
              {t('一键优化: 小模型路由 80% + 缓存 75%', '1-Click Optimize: Small-Model Router + Caching')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handlePowerUserStress}
            >
              {t('重度用户压测', 'Power-User Stress')}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleReset}
            >
              <IconRefresh size={14} /> {t('重置', 'Reset')}
            </button>
          </div>
        </div>

        {/* Before / After Comparison Strip when 1-Click Optimize was triggered */}
        {baselineResult && baselineSnapshot && (
          <div
            className="ai-lab-evidence-box"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
              gap: 10,
            }}
            data-testid="margin-optimize-comparison"
          >
            <div>
              <div className="xs" style={{ fontWeight: 700, color: 'var(--evidence-ink)' }}>
                <IconCheck size={13} /> {t('路由 + 缓存优化前后对比', 'Before vs After Routing + Caching')}
              </div>
              <div className="xs muted" style={{ marginTop: 2 }}>
                {t(
                  `小模型路由 ${baselineSnapshot.smallModelSharePct}% -> ${inputs.smallModelSharePct}% | 缓存 ${baselineSnapshot.cacheHitPct}% -> ${inputs.cacheHitPct}%`,
                  `Small-model share ${baselineSnapshot.smallModelSharePct}% -> ${inputs.smallModelSharePct}% | Cache ${baselineSnapshot.cacheHitPct}% -> ${inputs.cacheHitPct}%`,
                )}
              </div>
            </div>
            <div>
              <div className="xs muted">{t('单户月 Token 成本', 'Token COGS / User')}</div>
              <div className="small num" style={{ fontWeight: 700 }}>
                {money(baselineResult.monthlyTokenCogsPerUser)} {'->'}{' '}
                <span style={{ color: '#146343' }}>{money(result.monthlyTokenCogsPerUser)}</span>
              </div>
            </div>
            <div>
              <div className="xs muted">{t('AI 毛利率变化', 'AI Gross Margin')}</div>
              <div className="small num" style={{ fontWeight: 700 }}>
                {baselineResult.aiGrossMarginPct.toFixed(1)}% {'->'}{' '}
                <span style={{ color: '#146343' }}>{result.aiGrossMarginPct.toFixed(1)}%</span>
              </div>
            </div>
            <div>
              <div className="xs muted">{t('贡献毛利 LTV 变化', 'Margin-Adjusted LTV')}</div>
              <div className="small num" style={{ fontWeight: 700 }}>
                {money(baselineResult.adjustedLtv, 0)} {'->'}{' '}
                <span style={{ color: '#146343' }}>{money(result.adjustedLtv, 0)}</span>
              </div>
            </div>
            <div>
              <div className="xs muted">{t('CAC 回本周期', 'CAC Payback')}</div>
              <div className="small num" style={{ fontWeight: 700 }}>
                {Number.isFinite(baselineResult.cacPaybackMonths)
                  ? `${baselineResult.cacPaybackMonths.toFixed(1)}m`
                  : 'Inf'}{' '}
                {'->'}{' '}
                <span style={{ color: '#146343' }}>
                  {Number.isFinite(result.cacPaybackMonths)
                    ? `${result.cacPaybackMonths.toFixed(1)}m`
                    : 'Inf'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Two-Column */}
      <div className="ai-lab-two-col">
        {/* Left: All 10 Economic & Routing Controls */}
        <div className="section-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h3 className="h3">{t('A. 业务运营、Token 消耗与模型路由参数', 'A. Usage, Pricing & Model Routing Controls')}</h3>
            <span className="chip num">{Math.round(result.monthlyTurnsPerUser)} {t('轮/户/月', 'turns/u/mo')}</span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: 10,
            }}
          >
            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>{t('付费用户数', 'Paying Users')}</span>
                <strong className="num">{inputs.payingUsers.toLocaleString()}</strong>
              </span>
              <input
                type="range"
                min={100}
                max={20000}
                step={100}
                value={inputs.payingUsers}
                onChange={(e) => updateField('payingUsers', Number(e.target.value))}
              />
            </label>

            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>{t('日活比例 (DAU/MAU)', 'Daily Active Ratio')}</span>
                <strong className="num">{inputs.dailyActivePct}%</strong>
              </span>
              <input
                type="range"
                min={10}
                max={95}
                step={5}
                value={inputs.dailyActivePct}
                onChange={(e) => updateField('dailyActivePct', Number(e.target.value))}
              />
            </label>

            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>{t('日均对话轮数', 'Turns / Day / Active User')}</span>
                <strong className="num">{inputs.turnsPerDay}</strong>
              </span>
              <input
                type="range"
                min={2}
                max={80}
                step={1}
                value={inputs.turnsPerDay}
                onChange={(e) => updateField('turnsPerDay', Number(e.target.value))}
              />
            </label>

            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>{t('单轮输入上下文 Tokens', 'Avg Input Context Tokens')}</span>
                <strong className="num">{inputs.avgInputTokens.toLocaleString()}</strong>
              </span>
              <input
                type="range"
                min={500}
                max={32000}
                step={500}
                value={inputs.avgInputTokens}
                onChange={(e) => updateField('avgInputTokens', Number(e.target.value))}
              />
            </label>

            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>{t('单轮输出 Tokens', 'Avg Output Tokens')}</span>
                <strong className="num">{inputs.avgOutputTokens.toLocaleString()}</strong>
              </span>
              <input
                type="range"
                min={100}
                max={4000}
                step={50}
                value={inputs.avgOutputTokens}
                onChange={(e) => updateField('avgOutputTokens', Number(e.target.value))}
              />
            </label>

            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>{t('Prompt Cache 命中率', 'Prompt Cache Hit Rate')}</span>
                <strong className="num" style={{ color: 'var(--ai-core-ink)' }}>
                  {inputs.cacheHitPct}%
                </strong>
              </span>
              <input
                type="range"
                min={0}
                max={90}
                step={5}
                value={inputs.cacheHitPct}
                onChange={(e) => updateField('cacheHitPct', Number(e.target.value))}
              />
            </label>

            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>{t('月订阅定价 ($/mo)', 'Subscription Price ($/mo)')}</span>
                <strong className="num">${inputs.subscriptionPrice}/mo</strong>
              </span>
              <input
                type="range"
                min={10}
                max={99}
                step={1}
                value={inputs.subscriptionPrice}
                onChange={(e) => updateField('subscriptionPrice', Number(e.target.value))}
              />
            </label>

            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>{t('获客成本 CAC ($)', 'Customer Acquisition Cost (CAC)')}</span>
                <strong className="num">${inputs.cac}</strong>
              </span>
              <input
                type="range"
                min={5}
                max={120}
                step={1}
                value={inputs.cac}
                onChange={(e) => updateField('cac', Number(e.target.value))}
              />
            </label>

            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>{t('月流失率 Monthly Churn', 'Monthly Churn Rate')}</span>
                <strong className="num">{inputs.monthlyChurnPct.toFixed(1)}%</strong>
              </span>
              <input
                type="range"
                min={2}
                max={20}
                step={0.5}
                value={inputs.monthlyChurnPct}
                onChange={(e) => updateField('monthlyChurnPct', Number(e.target.value))}
              />
            </label>
          </div>

          {/* Highlighted Routing Split Control */}
          <div
            style={{
              background: 'var(--ai-core-wash)',
              border: '1px solid var(--ai-core-edge)',
              borderRadius: 'var(--r-sm)',
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <span style={{ fontWeight: 700, color: 'var(--ai-core-ink)' }}>
                  {t('模型路由分配 (小模型/开源 vs 前沿推理模型)', 'Model Routing Split (Small/Open-Weight vs Frontier)')}
                </span>
                <strong className="num" style={{ fontFamily: 'var(--font-mono)' }}>
                  {inputs.smallModelSharePct}% {t('小模型', 'Small')} / {100 - inputs.smallModelSharePct}%{' '}
                  {t('前沿模型', 'Frontier')}
                </strong>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={inputs.smallModelSharePct}
                onChange={(e) => updateField('smallModelSharePct', Number(e.target.value))}
                data-testid="margin-routing-slider"
              />
            </label>
            <div className="xs muted num" style={{ fontFamily: 'var(--font-mono)' }}>
              {t(
                `单价基线 (每1M tokens): 小模型 $${SMALL_IN_PER_1M} in ($${SMALL_IN_CACHED_PER_1M} cached) / $${SMALL_OUT_PER_1M} out | 前沿模型 $${FRONTIER_IN_PER_1M} in ($${FRONTIER_IN_CACHED_PER_1M} cached) / $${FRONTIER_OUT_PER_1M} out`,
                `Rate card (/1M tok): Small $${SMALL_IN_PER_1M} in ($${SMALL_IN_CACHED_PER_1M} cached) / $${SMALL_OUT_PER_1M} out | Frontier $${FRONTIER_IN_PER_1M} in ($${FRONTIER_IN_CACHED_PER_1M} cached) / $${FRONTIER_OUT_PER_1M} out`,
              )}
            </div>
          </div>
        </div>

        {/* Right: AI Gross Margin Gauge, Unit Waterfall & LTV Trap */}
        <div className="section-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <h3 className="h3">{t('B. 单户毛利仪表盘与 LTV 估值陷阱', 'B. AI Gross Margin Gauge & LTV Overstatement Trap')}</h3>
            <span
              className="chip xs"
              style={{
                background: marginTone.bg,
                borderColor: marginTone.edge,
                color: marginTone.color,
                fontWeight: 700,
              }}
              data-testid="margin-status-badge"
            >
              {t(marginTone.labelZh, marginTone.labelEn)}
            </span>
          </div>

          {/* Gauge + Per-User Cost Table */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(180px, 210px) minmax(0, 1fr)',
              gap: 12,
              alignItems: 'center',
            }}
          >
            {/* Inline SVG Semicircle Gauge */}
            <div
              style={{
                background: 'var(--paper)',
                border: '1px solid var(--rule)',
                borderRadius: 'var(--r-sm)',
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
              }}
            >
              <svg
                viewBox="0 0 180 112"
                style={{ width: '100%', maxWidth: 180, height: 'auto', display: 'block' }}
                role="img"
                aria-label={t('AI 毛利率仪表盘', 'AI Gross Margin Gauge')}
              >
                {/* Background arc */}
                <path
                  d="M 16 96 A 74 74 0 0 1 164 96"
                  fill="none"
                  stroke="#e6e0d5"
                  strokeWidth={14}
                  strokeLinecap="round"
                />
                {/* Threshold ticks: 45% and 55% */}
                <path
                  d="M 16 96 A 74 74 0 0 1 164 96"
                  fill="none"
                  stroke={marginTone.color}
                  strokeWidth={14}
                  strokeLinecap="round"
                  strokeDasharray={`${gaugeDash} ${gaugeCirc}`}
                  style={{ transition: 'stroke-dasharray 240ms ease, stroke 200ms ease' }}
                />
                <text
                  x={90}
                  y={76}
                  fontSize={24}
                  fontWeight={900}
                  fill={marginTone.color}
                  textAnchor="middle"
                  fontFamily="var(--font-num)"
                  data-testid="margin-pct-readout"
                >
                  {result.aiGrossMarginPct.toFixed(1)}%
                </text>
                <text x={90} y={96} fontSize={10} fill="#52525b" textAnchor="middle">
                  {t('AI 真实毛利率', 'AI Gross Margin')}
                </text>
                <text x={14} y={109} fontSize={8.5} fill="#71717a">
                  0%
                </text>
                <text x={90} y={109} fontSize={8.5} fill="#71717a" textAnchor="middle">
                  45% / 55%
                </text>
                <text x={166} y={109} fontSize={8.5} fill="#71717a" textAnchor="end">
                  100%
                </text>
              </svg>
            </div>

            {/* Per-User Economics Breakdown */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {[
                {
                  labelZh: '月订阅收入 (ARPU)',
                  labelEn: 'Subscription Revenue (ARPU)',
                  val: money(inputs.subscriptionPrice),
                  bold: true,
                },
                {
                  labelZh: '月变动 Token 成本 (COGS/户)',
                  labelEn: 'Variable Token COGS / user',
                  val: `-${money(result.monthlyTokenCogsPerUser)}`,
                  color: '#a63c0e',
                },
                {
                  labelZh: '支付通道费 (3% Stripe)',
                  labelEn: 'Payment Processing Fee (3%)',
                  val: `-${money(result.paymentFeePerUser)}`,
                  color: '#52525b',
                },
                {
                  labelZh: '单户月贡献毛利',
                  labelEn: 'Monthly Contribution / user',
                  val: money(result.contributionPerUser),
                  bold: true,
                  color: result.contributionPerUser >= 0 ? '#146343' : '#b4232a',
                },
              ].map((row) => (
                <div
                  key={row.labelEn}
                  className="xs"
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    borderBottom: '1px dashed var(--rule)',
                    paddingBottom: 4,
                  }}
                >
                  <span className="muted">{t(row.labelZh, row.labelEn)}</span>
                  <span
                    className="num"
                    style={{
                      fontWeight: row.bold ? 700 : 600,
                      color: row.color ?? 'var(--ink)',
                      fontFamily: 'var(--font-mono)',
                    }}
                  >
                    {row.val}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Naive Revenue LTV vs Margin-Adjusted LTV Trap */}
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
            data-testid="margin-ltv-trap-box"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <strong className="small">
                {t('LTV 虚高陷阱对比 (Naive 收入口径 vs 真实贡献毛利口径)', 'LTV Overstatement Trap (Naive Revenue vs Margin-Adjusted)')}
              </strong>
              <span className="chip chip-caution num">
                {t(`虚高 ${result.ltvOverstatementPct.toFixed(1)}%`, `Overstated ${result.ltvOverstatementPct.toFixed(1)}%`)}
              </span>
            </div>

            {[
              {
                labelZh: `虚高 Naive 收入 LTV (LTV/CAC = ${result.naiveLtvCac.toFixed(1)}x)`,
                labelEn: `Naive Revenue LTV (LTV/CAC = ${result.naiveLtvCac.toFixed(1)}x)`,
                val: money(result.naiveRevenueLtv, 0),
                pct: naiveBarPct,
                color: '#a9a59b',
              },
              {
                labelZh: `真实贡献毛利 LTV (LTV/CAC = ${result.adjustedLtvCac.toFixed(1)}x)`,
                labelEn: `Contribution-Margin LTV (LTV/CAC = ${result.adjustedLtvCac.toFixed(1)}x)`,
                val: money(result.adjustedLtv, 0),
                pct: adjBarPct,
                color: result.adjustedLtvCac >= 3 ? '#1b7f56' : '#c84b15',
              },
              {
                labelZh: `获客成本 CAC (回本周期: ${Number.isFinite(result.cacPaybackMonths) ? `${result.cacPaybackMonths.toFixed(1)} 个月` : '无法回本'})`,
                labelEn: `CAC Benchmark (Payback: ${Number.isFinite(result.cacPaybackMonths) ? `${result.cacPaybackMonths.toFixed(1)} mo` : 'Never'})`,
                val: money(inputs.cac, 0),
                pct: cacBarPct,
                color: '#18181b',
              },
            ].map((bar) => (
              <div key={bar.labelEn} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <div className="xs" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <span>{t(bar.labelZh, bar.labelEn)}</span>
                  <strong className="num" style={{ fontFamily: 'var(--font-mono)' }}>
                    {bar.val}
                  </strong>
                </div>
                <div
                  style={{
                    height: 10,
                    borderRadius: 99,
                    background: 'var(--paper-3)',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${Math.max(2, Math.min(100, bar.pct))}%`,
                      height: '100%',
                      background: bar.color,
                      borderRadius: 99,
                      transition: 'width 220ms ease',
                    }}
                  />
                </div>
              </div>
            ))}

            <p className="xs muted" style={{ marginTop: 2 }}>
              {t(
                `若按传统 SaaS 公式把 ARPU/Churn (${money(result.naiveRevenueLtv, 0)}) 当作 LTV，会高估单客价值 ${result.ltvOverstatementPct.toFixed(1)}%，误以为获客回报高达 ${result.naiveLtvCac.toFixed(1)}x，而扣减 Token 与通道费后的真实回报仅为 ${result.adjustedLtvCac.toFixed(1)}x。`,
                `Treating ARPU/Churn (${money(result.naiveRevenueLtv, 0)}) as LTV overstates customer value by ${result.ltvOverstatementPct.toFixed(1)}%, making LTV/CAC look like ${result.naiveLtvCac.toFixed(1)}x when margin-adjusted LTV/CAC is only ${result.adjustedLtvCac.toFixed(1)}x.`,
              )}
            </p>
          </div>

          {/* Company-Wide Monthly P&L */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 8,
            }}
          >
            <div className="ai-lab-subbox">
              <span className="xs muted">{t('月营收 MRR', 'Monthly MRR')}</span>
              <strong className="num" style={{ fontSize: 15 }}>
                {money(result.mrr, 0)}
              </strong>
            </div>
            <div className="ai-lab-subbox">
              <span className="xs muted">{t('月 API 算力账单', 'Monthly Token Bill')}</span>
              <strong className="num" style={{ fontSize: 15, color: '#a63c0e' }}>
                {money(result.monthlyTokenBill, 0)}
              </strong>
            </div>
            <div className="ai-lab-subbox">
              <span className="xs muted">{t('月毛利总额', 'Monthly Gross Profit')}</span>
              <strong
                className="num"
                style={{
                  fontSize: 15,
                  color: result.monthlyGrossProfit >= 0 ? '#146343' : '#b4232a',
                }}
              >
                {money(result.monthlyGrossProfit, 0)}
              </strong>
            </div>
          </div>
        </div>
      </div>

      <footer className="xs weak" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <span>
          {t(
            '许可声明: ArkheCamp 原创 MBA x AI 单位经济模型 (MIT). 所有测算在浏览器端确定性执行。',
            'Attribution: Original ArkheCamp MBA x AI Compute Economics Lab (MIT). 100% deterministic in-browser simulation.',
          )}
        </span>
        <span className="num">E2 / MBA · AI Compute Economics</span>
      </footer>
    </div>
  );
};
