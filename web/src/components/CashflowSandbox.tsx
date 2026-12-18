import React, { useEffect, useMemo, useState } from 'react';
import { useI18n } from '@/i18n';
import { handoffToArkheOsOnApi } from '@/services/d6Api';
import type { EvidenceItem, SubmissionRecord } from '@/types/domain';
import { IconCheck, IconExternal, IconShieldCheck, IconSpark } from '@/components/Icons';

export type CurrencyCode = 'CNY' | 'USD' | 'EUR' | 'SGD';
export type ScenarioKey = 'optimistic' | 'base' | 'pessimistic';

export interface CashflowSandboxProps {
  projectId: string;
  projectTitle: string;
  activeSubmission: SubmissionRecord;
  onSyncToDraft: (nextContent: Record<string, unknown>) => void;
  onAddDecisionEvidence?: (evidence: EvidenceItem) => void | Promise<void>;
}

interface CashflowAssumptions {
  currency: CurrencyCode;
  activeScenario: ScenarioKey;
  startingUnits: number;
  unitPrice: number;
  unitVariableCost: number;
  monthlyFixedCost: number;
  taxRatePct: number;
  stopLossLimit: number;
  ownerName: string;
  arkheosBackfillSummary: string;
}

const CURRENCIES: Record<CurrencyCode, { symbol: string; label: string }> = {
  CNY: { symbol: '¥', label: 'CNY ¥' },
  USD: { symbol: '$', label: 'USD $' },
  EUR: { symbol: '€', label: 'EUR €' },
  SGD: { symbol: 'S$', label: 'SGD S$' },
};

const SCENARIO_MULTIPLIERS: Record<
  ScenarioKey,
  { growthMonthly: number; volumeFactor: number; costFactor: number; labelZh: string; labelEn: string }
> = {
  optimistic: { growthMonthly: 0.14, volumeFactor: 1.25, costFactor: 0.95, labelZh: '乐观情景', labelEn: 'Optimistic' },
  base: { growthMonthly: 0.08, volumeFactor: 1.0, costFactor: 1.0, labelZh: '正常情景', labelEn: 'Base Case' },
  pessimistic: { growthMonthly: 0.01, volumeFactor: 0.65, costFactor: 1.15, labelZh: '悲观情景', labelEn: 'Pessimistic' },
};

interface MonthRow {
  month: number;
  units: number;
  revenue: number;
  variableCost: number;
  fixedCost: number;
  preTaxProfit: number;
  tax: number;
  netAfterTax: number;
  cumulativeCash: number;
}

function compute12MonthSeries(a: CashflowAssumptions, scenario: ScenarioKey): MonthRow[] {
  const m = SCENARIO_MULTIPLIERS[scenario];
  const rows: MonthRow[] = [];
  let cumulative = 0;
  for (let month = 1; month <= 12; month++) {
    const units = Math.max(
      0,
      Math.round(a.startingUnits * m.volumeFactor * Math.pow(1 + m.growthMonthly, month - 1)),
    );
    const revenue = Number((units * a.unitPrice).toFixed(2));
    const variableCost = Number((units * a.unitVariableCost * m.costFactor).toFixed(2));
    const fixedCost = Number((a.monthlyFixedCost * m.costFactor).toFixed(2));
    const preTaxProfit = Number((revenue - variableCost - fixedCost).toFixed(2));
    const tax = preTaxProfit > 0 ? Number((preTaxProfit * (a.taxRatePct / 100)).toFixed(2)) : 0;
    const netAfterTax = Number((preTaxProfit - tax).toFixed(2));
    cumulative = Number((cumulative + netAfterTax).toFixed(2));
    rows.push({
      month,
      units,
      revenue,
      variableCost,
      fixedCost,
      preTaxProfit,
      tax,
      netAfterTax,
      cumulativeCash: cumulative,
    });
  }
  return rows;
}

const DEFAULT_ASSUMPTIONS: CashflowAssumptions = {
  currency: 'CNY',
  activeScenario: 'base',
  startingUnits: 25,
  unitPrice: 28,
  unitVariableCost: 11,
  monthlyFixedCost: 420,
  taxRatePct: 12,
  stopLossLimit: 600,
  ownerName: '',
  arkheosBackfillSummary: '',
};

export const CashflowSandbox: React.FC<CashflowSandboxProps> = ({
  projectId,
  projectTitle,
  activeSubmission,
  onSyncToDraft,
  onAddDecisionEvidence,
}) => {
  const { tr, isEn } = useI18n();
  const storageKey = `yuandian:d12:cashflow:v1:${projectId}`;

  const [assumptions, setAssumptions] = useState<CashflowAssumptions>(() => {
    const fromSub = activeSubmission.content?.cashflow_sandbox_state;
    if (fromSub && typeof fromSub === 'object') {
      return { ...DEFAULT_ASSUMPTIONS, ...(fromSub as Partial<CashflowAssumptions>) };
    }
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) return { ...DEFAULT_ASSUMPTIONS, ...(JSON.parse(saved) as Partial<CashflowAssumptions>) };
    } catch {
      // ignore
    }
    return DEFAULT_ASSUMPTIONS;
  });

  const [handoffBusy, setHandoffBusy] = useState(false);
  const [handoffNotice, setHandoffNotice] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(assumptions));
    } catch {
      // ignore
    }
  }, [storageKey, assumptions]);

  const sym = CURRENCIES[assumptions.currency].symbol;

  const seriesByScenario = useMemo(
    () => ({
      optimistic: compute12MonthSeries(assumptions, 'optimistic'),
      base: compute12MonthSeries(assumptions, 'base'),
      pessimistic: compute12MonthSeries(assumptions, 'pessimistic'),
    }),
    [assumptions],
  );

  const activeRows = seriesByScenario[assumptions.activeScenario];
  const yearNet = activeRows[11]?.cumulativeCash ?? 0;
  const minTrough = Math.min(0, ...activeRows.map((r) => r.cumulativeCash));
  const pessimisticTrough = Math.min(0, ...seriesByScenario.pessimistic.map((r) => r.cumulativeCash));
  const stopLossBreached = Math.abs(pessimisticTrough) > assumptions.stopLossLimit;
  const activeBreached = Math.abs(minTrough) > assumptions.stopLossLimit;
  const breakevenMonth = activeRows.find((r) => r.cumulativeCash >= 0 && r.netAfterTax > 0)?.month ?? null;

  const updateField = <K extends keyof CashflowAssumptions>(key: K, val: CashflowAssumptions[K]) => {
    setSyncNotice(null);
    setAssumptions((prev) => ({ ...prev, [key]: val }));
  };

  // Build SVG polyline coordinates for all 3 scenarios
  const svgChart = useMemo(() => {
    const allVals = [
      ...seriesByScenario.optimistic.map((r) => r.cumulativeCash),
      ...seriesByScenario.base.map((r) => r.cumulativeCash),
      ...seriesByScenario.pessimistic.map((r) => r.cumulativeCash),
      -assumptions.stopLossLimit,
      0,
    ];
    const minVal = Math.min(...allVals);
    const maxVal = Math.max(...allVals, 100);
    const span = Math.max(1, maxVal - minVal);
    const W = 520;
    const H = 160;
    const padX = 28;
    const padY = 16;
    const xOf = (m: number) => padX + ((m - 1) / 11) * (W - padX * 2);
    const yOf = (v: number) => padY + ((maxVal - v) / span) * (H - padY * 2);
    const toPoints = (rows: MonthRow[]) =>
      rows.map((r) => `${xOf(r.month).toFixed(1)},${yOf(r.cumulativeCash).toFixed(1)}`).join(' ');
    return {
      W,
      H,
      zeroY: yOf(0),
      stopLossY: yOf(-assumptions.stopLossLimit),
      optPoints: toPoints(seriesByScenario.optimistic),
      basePoints: toPoints(seriesByScenario.base),
      pessPoints: toPoints(seriesByScenario.pessimistic),
    };
  }, [seriesByScenario, assumptions.stopLossLimit]);

  const buildStandardHandoffJson = () => {
    const toScenario = (label: 'conservative' | 'base' | 'optimistic', rows: MonthRow[]) => {
      const breakevenRow = rows.find((r) => r.cumulativeCash >= 0);
      return {
        label,
        monthly_revenue: rows.map((r) => r.revenue),
        monthly_cost: rows.map((r) => r.variableCost + r.fixedCost + r.tax),
        min_cash_balance: Math.min(...rows.map((r) => r.cumulativeCash)),
        breakeven_month: breakevenRow ? breakevenRow.month : null,
      };
    };
    return {
      schema: 'arkhecamp.arkheos.handoff.v1',
      generated_at: new Date().toISOString(),
      project_id: projectId,
      project_title: projectTitle,
      station: 5,
      accountable_owner: assumptions.ownerName || 'Unassigned',
      currency: assumptions.currency,
      summary: `12M ${assumptions.currency} base yr-end ${seriesByScenario.base[11]?.cumulativeCash ?? 0}, pessimistic trough ${pessimisticTrough}, stop-loss ${assumptions.stopLossLimit}`,
      stop_loss_limit: assumptions.stopLossLimit,
      stop_loss_line: {
        max_cash_loss: assumptions.stopLossLimit,
        max_weeks_without_traction: 4,
        trigger_action: `Pause spend & escalate to ${assumptions.ownerName || 'owner'} if loss exceeds ${sym}${assumptions.stopLossLimit}`,
      },
      tax_rate_pct: assumptions.taxRatePct,
      assumptions,
      cashflow_scenarios: [
        toScenario('conservative', seriesByScenario.pessimistic),
        toScenario('base', seriesByScenario.base),
        toScenario('optimistic', seriesByScenario.optimistic),
      ],
      scenarios_12m: {
        optimistic_year_end: seriesByScenario.optimistic[11]?.cumulativeCash ?? 0,
        base_year_end: seriesByScenario.base[11]?.cumulativeCash ?? 0,
        pessimistic_year_end: seriesByScenario.pessimistic[11]?.cumulativeCash ?? 0,
        pessimistic_min_cash: pessimisticTrough,
        stop_loss_breached_in_pessimistic: stopLossBreached,
      },
      bmc_canvas_state: activeSubmission.content?.bmc_canvas_state ?? null,
      real_evidence_count: activeSubmission.evidence.length,
      verified_evidence_count: activeSubmission.evidence.filter((e) => e.receipt?.status === 'confirmed' || e.receipt_exempt).length,
    };
  };

  const handleArkheOsHandoff = async () => {
    setHandoffBusy(true);
    setHandoffNotice(null);
    try {
      const payload = buildStandardHandoffJson();
      const res = await handoffToArkheOsOnApi(payload);
      setHandoffNotice(res.message);
      if (res.summary && !assumptions.arkheosBackfillSummary.trim()) {
        updateField('arkheosBackfillSummary', res.summary);
      }
    } finally {
      setHandoffBusy(false);
    }
  };

  const handleExportStandardJson = () => {
    const payload = buildStandardHandoffJson();
    const jsonStr = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `arkheos-stress-test-${projectId}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setHandoffNotice(
      tr(
        '已导出标准 JSON 压力测试包，可在 ArkheOS 审定后把结论粘贴回下方。',
        'Exported standard JSON package for ArkheOS. Paste the approved summary below after review.',
      ),
    );
  };

  const handleSaveBackfillSummary = async () => {
    const text = assumptions.arkheosBackfillSummary.trim();
    if (!text) return;
    if (onAddDecisionEvidence) {
      await onAddDecisionEvidence({
        id: `ev-arkheos-${Date.now()}`,
        submission_id: activeSubmission.id,
        type: 'decision_summary',
        section: 'pricing_and_breakeven',
        speaker: tr('ArkheOS 审定摘要', 'ArkheOS Approved Summary'),
        text,
        created_at: new Date().toISOString().slice(0, 10),
      });
    }
    onSyncToDraft({
      ...activeSubmission.content,
      cashflow_sandbox_state: assumptions,
      arkheos_decision_summary: text,
    });
    setHandoffNotice(
      tr(
        '已将 ArkheOS 审定摘要回填至作品草稿并挂载为决策摘要证据！',
        'Approved ArkheOS summary saved to draft and attached as decision_summary evidence!',
      ),
    );
  };

  const handleSyncCashflow = () => {
    const summaryText = tr(
      `【12个月税后现金流(${assumptions.currency})】正常情景年末累计 ${sym}${seriesByScenario.base[11]?.cumulativeCash ?? 0}，悲观最低谷 ${sym}${pessimisticTrough}，止损线 ${sym}${assumptions.stopLossLimit}，唯一负责人：${assumptions.ownerName || '待填写'}。`,
      `[12M After-Tax Cashflow (${assumptions.currency})] Base Yr-End ${sym}${seriesByScenario.base[11]?.cumulativeCash ?? 0}, Pessimistic trough ${sym}${pessimisticTrough}, Stop-Loss ${sym}${assumptions.stopLossLimit}, Owner: ${assumptions.ownerName || 'TBD'}.`,
    );
    onSyncToDraft({
      ...activeSubmission.content,
      cashflow_sandbox_state: assumptions,
      cashflow_summary: summaryText,
    });
    setSyncNotice(
      tr('已同步 12 个月三情景现金流与止损线到第 ⑤ 站草稿！', '12-month cashflow & stop-loss synced to Station 5 draft!'),
    );
  };

  return (
    <section className="section-card d12-cashflow-sandbox" data-testid="cashflow-sandbox">
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="chip chip-biz-core">
              {tr('第 ⑤ 站 · 12 个月三情景税后现金流沙盘', 'Station 5 · 12-Month 3-Scenario After-Tax Cashflow')}
            </span>
            <span className="chip num">{CURRENCIES[assumptions.currency].label}</span>
            {stopLossBreached && (
              <span className="chip chip-caution" data-testid="cashflow-stoploss-alert">
                {tr('悲观情景击穿止损线！请压降固定成本或调价', 'Pessimistic trough breaches stop-loss! Lower fixed cost or adjust pricing')}
              </span>
            )}
          </div>
          <h3 className="h2" style={{ marginTop: 6 }}>
            {tr('三情景现金流推演 · 止损滑块 · 唯一负责人', '3-Scenario Cashflow · Stop-Loss Slider · Accountable Owner')}
          </h3>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="select-compact"
            value={assumptions.currency}
            onChange={(e) => updateField('currency', e.target.value as CurrencyCode)}
            aria-label={tr('选择币种', 'Select currency')}
            data-testid="cashflow-currency-select"
          >
            {(Object.keys(CURRENCIES) as CurrencyCode[]).map((code) => (
              <option key={code} value={code}>
                {CURRENCIES[code].label}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-ink btn-sm"
            onClick={handleSyncCashflow}
            data-testid="cashflow-sync-btn"
          >
            <IconSpark size={14} />
            {tr('同步到草稿', 'Sync to Draft')}
          </button>
        </div>
      </header>

      {/* 参数输入网格 */}
      <div className="d12-cashflow-inputs">
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="xs muted">{tr('首月销量（件/单）', 'Month-1 Units')}</span>
          <input
            type="number"
            min={0}
            className="field-input num"
            value={assumptions.startingUnits}
            onChange={(e) => updateField('startingUnits', Math.max(0, Number(e.target.value) || 0))}
            data-testid="cashflow-units-input"
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="xs muted">{tr(`单价 (${sym})`, `Unit Price (${sym})`)}</span>
          <input
            type="number"
            min={0}
            className="field-input num"
            value={assumptions.unitPrice}
            onChange={(e) => updateField('unitPrice', Math.max(0, Number(e.target.value) || 0))}
            data-testid="cashflow-price-input"
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="xs muted">{tr(`单件变动成本 (${sym})`, `Variable Cost (${sym})`)}</span>
          <input
            type="number"
            min={0}
            className="field-input num"
            value={assumptions.unitVariableCost}
            onChange={(e) => updateField('unitVariableCost', Math.max(0, Number(e.target.value) || 0))}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="xs muted">{tr(`月固定成本 (${sym})`, `Monthly Fixed Cost (${sym})`)}</span>
          <input
            type="number"
            min={0}
            className="field-input num"
            value={assumptions.monthlyFixedCost}
            onChange={(e) => updateField('monthlyFixedCost', Math.max(0, Number(e.target.value) || 0))}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="xs muted">{tr('预估综合税率 (%)', 'Est. Tax Rate (%)')}</span>
          <input
            type="number"
            min={0}
            max={50}
            className="field-input num"
            value={assumptions.taxRatePct}
            onChange={(e) => updateField('taxRatePct', Math.min(50, Math.max(0, Number(e.target.value) || 0)))}
          />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="xs muted">{tr('唯一负责人（止损签字人）', 'Single Accountable Owner')}</span>
          <input
            type="text"
            className="field-input"
            value={assumptions.ownerName}
            onChange={(e) => updateField('ownerName', e.target.value)}
            placeholder={tr('填写真实负责人姓名/代号', 'Name of single owner')}
            data-testid="cashflow-owner-input"
          />
        </label>
      </div>

      {/* 止损滑块 */}
      <div className="section-card" style={{ background: 'var(--paper)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <strong className="small">
            {tr('最大可承受累计亏损止损线', 'Maximum Cumulative Stop-Loss Ceiling')}
          </strong>
          <span className={`chip num ${stopLossBreached ? 'chip-caution' : 'chip-evidence'}`} data-testid="cashflow-stoploss-value">
            {sym}
            {assumptions.stopLossLimit.toLocaleString()}
          </span>
        </div>
        <input
          type="range"
          min={50}
          max={5000}
          step={50}
          value={assumptions.stopLossLimit}
          onChange={(e) => updateField('stopLossLimit', Number(e.target.value))}
          data-testid="cashflow-stoploss-slider"
          style={{ width: '100%' }}
        />
        <div className="xs muted" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <span>
            {tr(
              `当前情景 12 月末累计：${sym}${yearNet.toFixed(0)} · 最低现金谷值：${sym}${minTrough.toFixed(0)}`,
              `Active 12M cumulative: ${sym}${yearNet.toFixed(0)} · Min trough: ${sym}${minTrough.toFixed(0)}`,
            )}
          </span>
          <span>
            {breakevenMonth
              ? tr(`预计第 ${breakevenMonth} 个月转正回本`, `Est. break-even: Month ${breakevenMonth}`)
              : tr('12 个月内尚未转正，请优化模型', 'Not yet break-even within 12 months')}
          </span>
        </div>
      </div>

      {/* 三情景切换与 SVG 趋势图 */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
        {(['optimistic', 'base', 'pessimistic'] as ScenarioKey[]).map((key) => {
          const meta = SCENARIO_MULTIPLIERS[key];
          const yrEnd = seriesByScenario[key][11]?.cumulativeCash ?? 0;
          return (
            <button
              key={key}
              type="button"
              className={`btn btn-sm ${assumptions.activeScenario === key ? 'btn-ink' : 'btn-outline'}`}
              onClick={() => updateField('activeScenario', key)}
              data-testid={`cashflow-scenario-${key}`}
            >
              {isEn ? meta.labelEn : meta.labelZh} ({sym}
              {yrEnd.toFixed(0)})
            </button>
          );
        })}
      </div>

      <div style={{ overflowX: 'auto' }}>
        <svg
          viewBox={`0 0 ${svgChart.W} ${svgChart.H}`}
          style={{ width: '100%', maxHeight: 180, background: 'var(--paper)', borderRadius: 'var(--r-sm)', border: '1px solid var(--rule)' }}
          role="img"
          aria-label={tr('12个月三情景累计现金流曲线', '12-Month 3-Scenario Cumulative Cashflow Chart')}
          data-testid="cashflow-svg-chart"
        >
          <line x1={20} y1={svgChart.zeroY} x2={svgChart.W - 20} y2={svgChart.zeroY} stroke="var(--rule-2)" strokeDasharray="3 3" />
          <line x1={20} y1={svgChart.stopLossY} x2={svgChart.W - 20} y2={svgChart.stopLossY} stroke="var(--caution)" strokeWidth={1.5} strokeDasharray="5 3" />
          <polyline fill="none" stroke="#1b7f56" strokeWidth={2.2} points={svgChart.optPoints} />
          <polyline fill="none" stroke="#0f5c66" strokeWidth={2.5} points={svgChart.basePoints} />
          <polyline fill="none" stroke="#c84b15" strokeWidth={2.2} strokeDasharray="4 2" points={svgChart.pessPoints} />
        </svg>
      </div>

      {/* 12 个月明细表（响应式横向滚动） */}
      <div style={{ overflowX: 'auto' }}>
        <table className="d12-table num" data-testid="cashflow-12m-table">
          <thead>
            <tr>
              <th>{tr('月份', 'Mo')}</th>
              <th>{tr('销量', 'Units')}</th>
              <th>{tr(`营收(${sym})`, `Rev(${sym})`)}</th>
              <th>{tr(`变动(${sym})`, `Var(${sym})`)}</th>
              <th>{tr(`固定(${sym})`, `Fix(${sym})`)}</th>
              <th>{tr(`税费(${sym})`, `Tax(${sym})`)}</th>
              <th>{tr(`税后净流(${sym})`, `Net(${sym})`)}</th>
              <th>{tr(`累计余额(${sym})`, `Cumul(${sym})`)}</th>
            </tr>
          </thead>
          <tbody>
            {activeRows.map((row) => (
              <tr key={row.month} className={row.cumulativeCash < -assumptions.stopLossLimit ? 'is-caution-row' : undefined}>
                <td>M{row.month}</td>
                <td>{row.units}</td>
                <td>{row.revenue.toFixed(0)}</td>
                <td>{row.variableCost.toFixed(0)}</td>
                <td>{row.fixedCost.toFixed(0)}</td>
                <td>{row.tax.toFixed(0)}</td>
                <td>{row.netAfterTax.toFixed(0)}</td>
                <td>
                  <strong>{row.cumulativeCash.toFixed(0)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {activeBreached && (
        <div className="chip chip-caution" style={{ whiteSpace: 'normal' }}>
          {tr(
            `当前所选情景最低现金流为 ${sym}${minTrough.toFixed(0)}，已超出止损线 ${sym}${assumptions.stopLossLimit}。`,
            `Selected scenario drops to ${sym}${minTrough.toFixed(0)}, breaching your ${sym}${assumptions.stopLossLimit} stop-loss.`,
          )}
        </div>
      )}

      {syncNotice && (
        <div className="chip chip-evidence" role="status">
          <IconCheck size={14} /> {syncNotice}
        </div>
      )}

      {/* 一键送入 ArkheOS 深度压力测试卡片 */}
      <div className="section-card" style={{ background: 'var(--paper)', borderColor: 'var(--ai-core-edge)' }} data-testid="arkheos-handoff-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <span className="chip chip-ai-core">
              <IconShieldCheck size={13} /> {tr('ArkheOS 深度压力测试桥接', 'ArkheOS Deep Stress-Test Bridge')}
            </span>
            <h4 className="h3" style={{ marginTop: 4 }}>
              {tr('一键送入 ArkheOS 深度压力测试', 'Send to ArkheOS for Stress-Testing')}
            </h4>
            <p className="xs muted">
              {tr(
                '将你的商业画布假设、12 个月三情景现金流与止损线打包送审，完成后可回填审定摘要作为正式决策证据。',
                'Package your canvas hypotheses, 12-month cashflow scenarios, and stop-loss rules for stress-testing, then backfill the approved summary as evidence.',
              )}
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={handoffBusy}
              onClick={handleArkheOsHandoff}
              data-testid="arkheos-handoff-btn"
            >
              <IconExternal size={14} />
              {handoffBusy
                ? tr('发送中…', 'Sending…')
                : tr('一键送入 ArkheOS', 'Send to ArkheOS')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleExportStandardJson}
              data-testid="arkheos-export-json-btn"
            >
              {tr('一键导出标准 JSON', 'Export Standard JSON')}
            </button>
          </div>
        </div>

        {handoffNotice && (
          <div className="chip chip-evidence" style={{ whiteSpace: 'normal' }} data-testid="arkheos-handoff-notice">
            {handoffNotice}
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label className="xs muted" htmlFor="arkheos-backfill-textarea">
            {tr('回填 ArkheOS 审定摘要（自动保存为 decision_summary 证据）', 'Backfill ArkheOS Approved Summary (saves as decision_summary evidence)')}
          </label>
          <textarea
            id="arkheos-backfill-textarea"
            className="field-textarea"
            style={{ minHeight: 68 }}
            value={assumptions.arkheosBackfillSummary}
            onChange={(e) => updateField('arkheosBackfillSummary', e.target.value)}
            placeholder={tr('粘贴压力测试后的风险提示、止损修订或定价结论……', 'Paste approved stress-test verdict, stop-loss adjustment, or pricing decision...')}
            data-testid="arkheos-backfill-input"
          />
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-ink btn-sm"
              disabled={!assumptions.arkheosBackfillSummary.trim()}
              onClick={handleSaveBackfillSummary}
              data-testid="arkheos-backfill-btn"
            >
              {tr('回填审定摘要并挂证', 'Save Summary & Attach Evidence')}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
