import React, { useEffect, useMemo, useState } from 'react';
import type { TrackConfig } from '@/config/tracks';
import { useI18n } from '@/i18n';
import type { SubmissionRecord } from '@/types/domain';
import { IconCheck, IconPlus, IconSpark } from '@/components/Icons';

export interface Station4ValidationToolProps {
  projectId: string;
  trackConfig: TrackConfig;
  activeSubmission: SubmissionRecord;
  onSyncToDraft: (nextContent: Record<string, unknown>) => void;
}

interface BoothItemRow {
  id: string;
  itemName: string;
  unitPrice: number;
  txCount: number;
  materialCost: number;
}

interface RetentionWeekRow {
  week: number;
  retainedUsers: number;
  repeatUsers: number;
  referrals: number;
}

interface Station4ToolState {
  boothRows: BoothItemRow[];
  seedUsers: number;
  retentionWeeks: RetentionWeekRow[];
}

const DEFAULT_STATE: Station4ToolState = {
  boothRows: [
    { id: 'b-1', itemName: '手工体验装', unitPrice: 12, txCount: 5, materialCost: 22 },
  ],
  seedUsers: 20,
  retentionWeeks: [
    { week: 1, retainedUsers: 13, repeatUsers: 4, referrals: 2 },
    { week: 2, retainedUsers: 10, repeatUsers: 5, referrals: 3 },
    { week: 3, retainedUsers: 9, repeatUsers: 6, referrals: 4 },
    { week: 4, retainedUsers: 8, repeatUsers: 6, referrals: 5 },
  ],
};

export const Station4ValidationTool: React.FC<Station4ValidationToolProps> = ({
  projectId,
  trackConfig,
  activeSubmission,
  onSyncToDraft,
}) => {
  const { tr } = useI18n();
  const mode = trackConfig.station4ValidationMode;
  const storageKey = `yuandian:d12:s4_validation:v1:${projectId}:${mode}`;

  const [state, setState] = useState<Station4ToolState>(() => {
    const fromSub = activeSubmission.content?.station4_validation_state;
    if (fromSub && typeof fromSub === 'object') {
      return { ...DEFAULT_STATE, ...(fromSub as Partial<Station4ToolState>) };
    }
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) return { ...DEFAULT_STATE, ...(JSON.parse(raw) as Partial<Station4ToolState>) };
    } catch {
      // ignore
    }
    return DEFAULT_STATE;
  });

  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // ignore
    }
  }, [storageKey, state]);

  // ── A 轨：公开集市当面收款对账卡（20–200 元目标） ──────────
  const boothTotals = useMemo(() => {
    const gross = state.boothRows.reduce((acc, r) => acc + r.unitPrice * r.txCount, 0);
    const cost = state.boothRows.reduce((acc, r) => acc + r.materialCost, 0);
    const tx = state.boothRows.reduce((acc, r) => acc + r.txCount, 0);
    const net = gross - cost;
    const targetPct = Math.min(100, Math.round((gross / 200) * 100));
    const goalReached = gross >= 20;
    return { gross, cost, tx, net, targetPct, goalReached };
  }, [state.boothRows]);

  // ── B 轨 & 成人轨：陌生用户 4 周留存曲线与复购/转介绍 ─────────
  const retentionStats = useMemo(() => {
    const seed = Math.max(1, state.seedUsers);
    const points = [
      { week: 0, rate: 100, retained: seed },
      ...state.retentionWeeks.map((w) => ({
        week: w.week,
        rate: Math.min(100, Math.round((w.retainedUsers / seed) * 100)),
        retained: w.retainedUsers,
      })),
    ];
    const w4Rate = points[points.length - 1]?.rate ?? 0;
    const totalRepeats = state.retentionWeeks.reduce((acc, w) => acc + w.repeatUsers, 0);
    const totalReferrals = state.retentionWeeks.reduce((acc, w) => acc + w.referrals, 0);

    const W = 440;
    const H = 140;
    const padX = 34;
    const padY = 18;
    const xOf = (wk: number) => padX + (wk / 4) * (W - padX * 2);
    const yOf = (pct: number) => padY + ((100 - pct) / 100) * (H - padY * 2);
    const poly = points.map((p) => `${xOf(p.week).toFixed(1)},${yOf(p.rate).toFixed(1)}`).join(' ');
    return { points, w4Rate, totalRepeats, totalReferrals, W, H, xOf, yOf, poly };
  }, [state.seedUsers, state.retentionWeeks]);

  if (mode === 'market_booth') {
    return (
      <section className="section-card" data-testid="station4-market-booth-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <span className="chip chip-evidence">
              {tr('A 轨商业验证 · 公开集市当面收款对账卡（20–200 元目标）', 'Track A Validation · Live Market Booth Ledger (¥20–200 Goal)')}
            </span>
            <h3 className="h2" style={{ marginTop: 6 }}>
              {tr('集市当面收款对账卡', 'Market Booth Reconciliation Card')}
            </h3>
          </div>
          <button
            type="button"
            className="btn btn-ink btn-sm"
            onClick={() => {
              onSyncToDraft({
                ...activeSubmission.content,
                station4_validation_state: state,
                market_booth_summary: tr(
                  `公开集市实收 ¥${boothTotals.gross}（${boothTotals.tx} 笔），成本 ¥${boothTotals.cost}，净结余 ¥${boothTotals.net}`,
                  `Market Booth Gross ¥${boothTotals.gross} (${boothTotals.tx} sales), Cost ¥${boothTotals.cost}, Net ¥${boothTotals.net}`,
                ),
              });
              setNotice(tr('已将集市收款对账写入第 ④ 站草稿！', 'Booth ledger synced to Station 4 draft!'));
            }}
            data-testid="booth-sync-btn"
          >
            <IconSpark size={14} />
            {tr('同步到草稿', 'Sync to Draft')}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
          <div className="stat-tile">
            <div className="xs muted">{tr('总收款', 'Gross Revenue')}</div>
            <div className="h2 num">¥{boothTotals.gross}</div>
          </div>
          <div className="stat-tile">
            <div className="xs muted">{tr('成交笔数', 'Transactions')}</div>
            <div className="h2 num">{boothTotals.tx}</div>
          </div>
          <div className="stat-tile">
            <div className="xs muted">{tr('材料成本', 'Material Cost')}</div>
            <div className="h2 num">¥{boothTotals.cost}</div>
          </div>
          <div className="stat-tile">
            <div className="xs muted">{tr('净结余', 'Net Surplus')}</div>
            <div className="h2 num" style={{ color: boothTotals.net >= 0 ? 'var(--evidence-ink)' : 'var(--caution-ink)' }}>
              ¥{boothTotals.net}
            </div>
          </div>
        </div>

        <div>
          <div className="xs muted" style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
            <span>{tr('集市目标进度（20–200 元区间）', 'Booth Goal Progress (¥20–200)')}</span>
            <span className="num">
              {boothTotals.goalReached
                ? tr('已达起跑线！', 'Baseline Reached!')
                : tr('还差 ¥' + Math.max(0, 20 - boothTotals.gross), 'Need ¥' + Math.max(0, 20 - boothTotals.gross))}
            </span>
          </div>
          <div className="bmc-progress-track">
            <div className="bmc-progress-seg-evidence" style={{ width: `${boothTotals.targetPct}%` }} />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {state.boothRows.map((row, idx) => (
            <div key={row.id} className="d12-cashflow-inputs">
              <input
                type="text"
                className="field-input"
                value={row.itemName}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    boothRows: prev.boothRows.map((r, i) => (i === idx ? { ...r, itemName: e.target.value } : r)),
                  }))
                }
                placeholder={tr('品项名称', 'Item name')}
              />
              <input
                type="number"
                min={0}
                className="field-input num"
                value={row.unitPrice}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    boothRows: prev.boothRows.map((r, i) => (i === idx ? { ...r, unitPrice: Number(e.target.value) || 0 } : r)),
                  }))
                }
                aria-label={tr('单价', 'Unit price')}
                placeholder={tr('单价', 'Price')}
              />
              <input
                type="number"
                min={0}
                className="field-input num"
                value={row.txCount}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    boothRows: prev.boothRows.map((r, i) => (i === idx ? { ...r, txCount: Number(e.target.value) || 0 } : r)),
                  }))
                }
                aria-label={tr('笔数', 'Count')}
                placeholder={tr('笔数', 'Count')}
              />
              <input
                type="number"
                min={0}
                className="field-input num"
                value={row.materialCost}
                onChange={(e) =>
                  setState((prev) => ({
                    ...prev,
                    boothRows: prev.boothRows.map((r, i) => (i === idx ? { ...r, materialCost: Number(e.target.value) || 0 } : r)),
                  }))
                }
                aria-label={tr('成本', 'Cost')}
                placeholder={tr('成本', 'Cost')}
              />
            </div>
          ))}
          <div>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() =>
                setState((prev) => ({
                  ...prev,
                  boothRows: [
                    ...prev.boothRows,
                    { id: `b-${Date.now()}`, itemName: tr('新品项', 'New Item'), unitPrice: 10, txCount: 1, materialCost: 4 },
                  ],
                }))
              }
            >
              <IconPlus size={14} /> {tr('再记一笔品项', 'Add Item Row')}
            </button>
          </div>
        </div>

        {notice && (
          <div className="chip chip-evidence" role="status">
            <IconCheck size={14} /> {notice}
          </div>
        )}
      </section>
    );
  }

  // ── B 轨 & 成人轨：陌生用户 4 周留存曲线与复购/转介绍记录表 ─────
  return (
    <section className="section-card" data-testid="station4-retention-cohort-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <span className="chip chip-ai-core">
            {tr('商业验证载体 · 陌生种子用户 4 周留存与复购/转介绍（10–50 人）', 'Validation Ledger · 4-Week Stranger Seed Retention & Referrals (10–50 Users)')}
          </span>
          <h3 className="h2" style={{ marginTop: 6 }}>
            {tr('陌生用户 4 周留存曲线与复购/转介绍记录表', '4-Week Retention Curve & Repeat/Referral Log')}
          </h3>
        </div>
        <button
          type="button"
          className="btn btn-ink btn-sm"
          onClick={() => {
            onSyncToDraft({
              ...activeSubmission.content,
              station4_validation_state: state,
              retention_summary: tr(
                `种子陌生用户 ${state.seedUsers} 人 · 第 4 周留存率 ${retentionStats.w4Rate}% · 累计复购 ${retentionStats.totalRepeats} 人次 · 转介绍 ${retentionStats.totalReferrals} 人`,
                `${state.seedUsers} stranger seed users · W4 retention ${retentionStats.w4Rate}% · ${retentionStats.totalRepeats} repeat uses · ${retentionStats.totalReferrals} referrals`,
              ),
            });
            setNotice(tr('已将 4 周留存与复购数据写入第 ④ 站草稿！', '4-week retention & referral metrics synced to Station 4 draft!'));
          }}
          data-testid="retention-sync-btn"
        >
          <IconSpark size={14} />
          {tr('同步到草稿', 'Sync to Draft')}
        </button>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span className="xs muted">{tr('W0 陌生种子用户数（建议 10–50）', 'W0 Stranger Seed Users (10–50)')}</span>
          <input
            type="number"
            min={1}
            max={500}
            className="field-input num"
            style={{ width: 92 }}
            value={state.seedUsers}
            onChange={(e) => setState((prev) => ({ ...prev, seedUsers: Math.max(1, Number(e.target.value) || 1) }))}
            data-testid="retention-seed-input"
          />
        </label>
        <span className="chip chip-evidence num">
          {tr(`W4 留存率 ${retentionStats.w4Rate}%`, `W4 Retention ${retentionStats.w4Rate}%`)}
        </span>
        <span className="chip num">
          {tr(`累计复购 ${retentionStats.totalRepeats}`, `Repeats ${retentionStats.totalRepeats}`)}
        </span>
        <span className="chip num">
          {tr(`转介绍 ${retentionStats.totalReferrals}`, `Referrals ${retentionStats.totalReferrals}`)}
        </span>
      </div>

      {/* SVG 留存折线图 */}
      <svg
        viewBox={`0 0 ${retentionStats.W} ${retentionStats.H}`}
        style={{ width: '100%', maxHeight: 160, background: 'var(--paper)', borderRadius: 'var(--r-sm)', border: '1px solid var(--rule)' }}
        role="img"
        aria-label={tr('4周陌生用户留存曲线', '4-Week Retention Curve')}
        data-testid="retention-curve-svg"
      >
        {[0, 50, 100].map((pct) => (
          <g key={pct}>
            <line
              x1={30}
              y1={retentionStats.yOf(pct)}
              x2={retentionStats.W - 20}
              y2={retentionStats.yOf(pct)}
              stroke="var(--rule)"
              strokeDasharray="3 3"
            />
            <text x={4} y={retentionStats.yOf(pct) + 4} fontSize={10} fill="var(--ink-3)">
              {pct}%
            </text>
          </g>
        ))}
        <polyline fill="none" stroke="var(--evidence)" strokeWidth={2.5} points={retentionStats.poly} />
        {retentionStats.points.map((pt) => (
          <g key={pt.week}>
            <circle cx={retentionStats.xOf(pt.week)} cy={retentionStats.yOf(pt.rate)} r={4.5} fill="var(--signal)" />
            <text
              x={retentionStats.xOf(pt.week)}
              y={retentionStats.H - 4}
              textAnchor="middle"
              fontSize={10}
              fill="var(--ink-2)"
            >
              W{pt.week} ({pt.rate}%)
            </text>
          </g>
        ))}
      </svg>

      {/* 周度输入表 */}
      <div style={{ overflowX: 'auto' }}>
        <table className="d12-table num">
          <thead>
            <tr>
              <th>{tr('周次', 'Week')}</th>
              <th>{tr('留存人数', 'Retained')}</th>
              <th>{tr('留存率', 'Rate')}</th>
              <th>{tr('复购/复用人数', 'Repeat')}</th>
              <th>{tr('转介绍新增', 'Referrals')}</th>
            </tr>
          </thead>
          <tbody>
            {state.retentionWeeks.map((row, idx) => {
              const rate = Math.min(100, Math.round((row.retainedUsers / Math.max(1, state.seedUsers)) * 100));
              return (
                <tr key={row.week}>
                  <td>W{row.week}</td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      max={state.seedUsers}
                      className="field-input num"
                      style={{ width: 78, minHeight: 32, padding: '2px 6px' }}
                      value={row.retainedUsers}
                      onChange={(e) =>
                        setState((prev) => ({
                          ...prev,
                          retentionWeeks: prev.retentionWeeks.map((w, i) =>
                            i === idx ? { ...w, retainedUsers: Math.max(0, Number(e.target.value) || 0) } : w,
                          ),
                        }))
                      }
                      data-testid={`retention-w${row.week}-input`}
                    />
                  </td>
                  <td>{rate}%</td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      className="field-input num"
                      style={{ width: 78, minHeight: 32, padding: '2px 6px' }}
                      value={row.repeatUsers}
                      onChange={(e) =>
                        setState((prev) => ({
                          ...prev,
                          retentionWeeks: prev.retentionWeeks.map((w, i) =>
                            i === idx ? { ...w, repeatUsers: Math.max(0, Number(e.target.value) || 0) } : w,
                          ),
                        }))
                      }
                    />
                  </td>
                  <td>
                    <input
                      type="number"
                      min={0}
                      className="field-input num"
                      style={{ width: 78, minHeight: 32, padding: '2px 6px' }}
                      value={row.referrals}
                      onChange={(e) =>
                        setState((prev) => ({
                          ...prev,
                          retentionWeeks: prev.retentionWeeks.map((w, i) =>
                            i === idx ? { ...w, referrals: Math.max(0, Number(e.target.value) || 0) } : w,
                          ),
                        }))
                      }
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {notice && (
        <div className="chip chip-evidence" role="status">
          <IconCheck size={14} /> {notice}
        </div>
      )}
    </section>
  );
};
