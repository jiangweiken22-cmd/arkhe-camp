import React, { useEffect, useMemo, useState } from 'react';
import type { TrackConfig } from '@/config/tracks';
import { useI18n } from '@/i18n';
import type {
  BmcBlockState,
  BmcCanvasState,
  BmcHypothesisStatus,
  EvidenceItem,
  SubmissionRecord,
} from '@/types/domain';
import { IconCheck, IconClip, IconGrid, IconShieldCheck, IconSpark } from '@/components/Icons';

export interface BusinessCanvasStudioProps {
  projectId: string;
  trackConfig: TrackConfig;
  activeSubmission: SubmissionRecord;
  projectSubmissions: SubmissionRecord[];
  onSyncToDraft: (nextContent: Record<string, unknown>) => void;
}

const STATUS_OPTIONS: Array<{ value: BmcHypothesisStatus; label: string }> = [
  { value: 'assumption', label: '待验证猜想' },
  { value: 'verified', label: '真人证据已支撑' },
  { value: 'falsified', label: '实测推翻已修订' },
];

function buildDefaultState(trackConfig: TrackConfig): BmcCanvasState {
  const blocks: Record<string, BmcBlockState> = {};
  for (const b of trackConfig.businessCanvas.blocks) {
    blocks[b.id] = {
      text: '',
      status: 'assumption',
      falsification_threshold: '',
      evidence_ids: [],
    };
  }
  return {
    blocks,
    affordable_loss: {
      max_money: '',
      max_hours: '',
    },
    updated_at: new Date().toISOString(),
  };
}

function normalizeState(raw: unknown, trackConfig: TrackConfig): BmcCanvasState {
  const base = buildDefaultState(trackConfig);
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Partial<BmcCanvasState>;
  if (obj.blocks && typeof obj.blocks === 'object') {
    for (const b of trackConfig.businessCanvas.blocks) {
      const incoming = obj.blocks[b.id];
      if (incoming && typeof incoming === 'object') {
        base.blocks[b.id] = {
          text: typeof incoming.text === 'string' ? incoming.text : '',
          status:
            incoming.status === 'verified' || incoming.status === 'falsified'
              ? incoming.status
              : 'assumption',
          falsification_threshold:
            typeof incoming.falsification_threshold === 'string'
              ? incoming.falsification_threshold
              : '',
          evidence_ids: Array.isArray(incoming.evidence_ids)
            ? incoming.evidence_ids.filter((id): id is string => typeof id === 'string')
            : [],
        };
      }
    }
  }
  if (obj.affordable_loss && typeof obj.affordable_loss === 'object') {
    base.affordable_loss = {
      max_money:
        typeof obj.affordable_loss.max_money === 'string' ? obj.affordable_loss.max_money : '',
      max_hours:
        typeof obj.affordable_loss.max_hours === 'string' ? obj.affordable_loss.max_hours : '',
    };
  }
  if (typeof obj.updated_at === 'string') {
    base.updated_at = obj.updated_at;
  }
  return base;
}

export const BusinessCanvasStudio: React.FC<BusinessCanvasStudioProps> = ({
  projectId,
  trackConfig,
  activeSubmission,
  projectSubmissions,
  onSyncToDraft,
}) => {
  const { tr } = useI18n();
  const cfg = trackConfig.businessCanvas;
  const storageKey = `yuandian:bmc:v1:${projectId}:${trackConfig.track}`;

  const [state, setState] = useState<BmcCanvasState>(() => {
    const fromSub = activeSubmission.content?.bmc_canvas_state;
    if (fromSub && typeof fromSub === 'object') {
      return normalizeState(fromSub, trackConfig);
    }
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        return normalizeState(JSON.parse(saved), trackConfig);
      }
    } catch {
      // ignore storage errors
    }
    return buildDefaultState(trackConfig);
  });

  const [openEvidencePickerFor, setOpenEvidencePickerFor] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // 切换项目或档位时重新载入对应画布态
  useEffect(() => {
    const fromSub = activeSubmission.content?.bmc_canvas_state;
    if (fromSub && typeof fromSub === 'object') {
      setState(normalizeState(fromSub, trackConfig));
      return;
    }
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        setState(normalizeState(JSON.parse(saved), trackConfig));
        return;
      }
    } catch {
      // ignore
    }
    setState(buildDefaultState(trackConfig));
  }, [storageKey, activeSubmission.id, trackConfig]);

  // 自动本地持久化
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // ignore quota/private mode
    }
  }, [storageKey, state]);

  // 收集当前项目内所有真实证据（严禁任何模拟陪练/沙盘结果混入）
  const availableRealEvidence = useMemo<EvidenceItem[]>(() => {
    const allSubs = projectSubmissions.length > 0 ? projectSubmissions : [activeSubmission];
    const seen = new Set<string>();
    const list: EvidenceItem[] = [];
    for (const sub of allSubs) {
      for (const ev of sub.evidence || []) {
        if (!ev || !ev.id || seen.has(ev.id)) continue;
        if (
          String(ev.type) === 'practice_transcript' ||
          String(ev.type) === 'panel_simulation'
        )
          continue;
        seen.add(ev.id);
        list.push(ev);
      }
    }
    return list;
  }, [projectSubmissions, activeSubmission]);

  const metrics = useMemo(() => {
    const total = cfg.blocks.length;
    let evidenceLinked = 0;
    let highRiskUnverified = 0;
    let revisedCount = 0;
    let filledCount = 0;

    for (const b of cfg.blocks) {
      const cell = state.blocks[b.id];
      if (!cell) continue;
      if (cell.text.trim()) filledCount += 1;
      const hasEv = cell.evidence_ids.length > 0;
      if (hasEv || cell.status === 'verified') {
        evidenceLinked += 1;
      } else if (cell.status === 'falsified') {
        revisedCount += 1;
      } else {
        highRiskUnverified += 1;
      }
    }

    return {
      total,
      filledCount,
      evidenceLinked,
      highRiskUnverified,
      revisedCount,
      evidencePct: total > 0 ? Math.round((evidenceLinked / total) * 100) : 0,
      revisedPct: total > 0 ? Math.round((revisedCount / total) * 100) : 0,
    };
  }, [cfg.blocks, state.blocks]);

  const updateBlock = (blockId: string, patch: Partial<BmcBlockState>) => {
    setSyncNotice(null);
    setState((prev) => ({
      ...prev,
      updated_at: new Date().toISOString(),
      blocks: {
        ...prev.blocks,
        [blockId]: {
          ...(prev.blocks[blockId] ?? {
            text: '',
            status: 'assumption',
            falsification_threshold: '',
            evidence_ids: [],
          }),
          ...patch,
        },
      },
    }));
  };

  const toggleEvidenceForBlock = (blockId: string, evId: string) => {
    const cell = state.blocks[blockId];
    const current = cell?.evidence_ids ?? [];
    const exists = current.includes(evId);
    const nextIds = exists ? current.filter((id) => id !== evId) : [...current, evId];
    const nextStatus: BmcHypothesisStatus =
      nextIds.length > 0 && cell?.status === 'assumption' ? 'verified' : cell?.status ?? 'assumption';
    updateBlock(blockId, {
      evidence_ids: nextIds,
      status: nextStatus,
    });
  };

  const updateAffordableLoss = (field: 'max_money' | 'max_hours', value: string) => {
    setSyncNotice(null);
    setState((prev) => ({
      ...prev,
      updated_at: new Date().toISOString(),
      affordable_loss: {
        ...prev.affordable_loss,
        [field]: value,
      },
    }));
  };

  const handleSyncToStation5Draft = () => {
    const nextContent: Record<string, unknown> = {
      ...activeSubmission.content,
      bmc_canvas_state: state,
    };

    const lossText =
      state.affordable_loss.max_money || state.affordable_loss.max_hours
        ? `可承受损失止损线：最多投入 ${state.affordable_loss.max_money || '待定'} 元、${state.affordable_loss.max_hours || '待定'} 小时`
        : '';

    if (cfg.mode === 'four_blocks') {
      const who = state.blocks.who_trouble?.text.trim() || '';
      const sol = state.blocks.my_solution?.text.trim() || '';
      const del = state.blocks.how_deliver?.text.trim() || '';
      const price = state.blocks.loss_and_price?.text.trim() || '';

      const existingCosts = Array.isArray(nextContent.cost_items)
        ? (nextContent.cost_items as string[]).filter((x) => x.trim() && !x.startsWith('【画布止损线】'))
        : [];
      if (lossText) {
        nextContent.cost_items = [...existingCosts, `【画布止损线】${lossText}`];
      }
      if (price) {
        nextContent.sell_price = price;
      }
      nextContent.bmc_summary = [
        who && `【帮谁】${who}`,
        sol && `【好办法】${sol}`,
        del && `【怎么试】${del}`,
        price && `【成本与卖价】${price}`,
        lossText,
      ]
        .filter(Boolean)
        .join('\n');
    } else {
      const fmt = (id: string, title: string) => {
        const cell = state.blocks[id];
        if (!cell?.text.trim()) return '';
        const statusLbl =
          STATUS_OPTIONS.find((s) => s.value === cell.status)?.label ?? '待验证猜想';
        const evTag =
          cell.evidence_ids.length > 0 ? `｜已挂真人证据 ${cell.evidence_ids.length} 条` : '';
        const thTag = cell.falsification_threshold.trim()
          ? `｜48h过关线：${cell.falsification_threshold.trim()}`
          : '';
        return `【${title}·${statusLbl}${evTag}】${cell.text.trim()}${thTag}`;
      };

      const payerValue = [
        fmt('customer_segments', '客户细分'),
        fmt('value_propositions', '价值主张'),
        fmt('key_partners', '重要合作'),
      ]
        .filter(Boolean)
        .join('\n');

      const channelRevenue = [
        fmt('channels', '渠道通路'),
        fmt('customer_relationships', '客户关系'),
        fmt('revenue_streams', '收入来源'),
      ]
        .filter(Boolean)
        .join('\n');

      const costBreakeven = [
        fmt('cost_structure', '成本结构'),
        lossText ? `【止损线】${lossText}` : '',
        fmt('revenue_streams', '收入测算'),
      ]
        .filter(Boolean)
        .join('\n');

      if (payerValue) nextContent.bmc_payer_value = payerValue;
      if (channelRevenue) nextContent.bmc_channel_revenue = channelRevenue;
      if (costBreakeven) nextContent.pricing_and_breakeven = costBreakeven;
    }

    onSyncToDraft(nextContent);
    setSyncNotice(cfg.syncSuccessText);
  };

  return (
    <section
      className="bmc-studio-shell"
      data-testid="bmc-studio"
      data-bmc-mode={cfg.mode}
      aria-label={cfg.title}
    >
      {/* 顶栏标题与一键同步 */}
      <header className="bmc-studio-header">
        <div style={{ minWidth: 0, flex: '1 1 260px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className="chip">
              <IconGrid size={13} />
              {cfg.badgeText}
            </span>
            <span className="chip chip-caution" data-testid="bmc-evidence-guard">
              <IconShieldCheck size={13} />
              {cfg.evidenceGuardNotice}
            </span>
          </div>
          <h2 className="h2" style={{ marginTop: 8 }}>
            {cfg.title}
          </h2>
          <p className="xs muted" style={{ marginTop: 3 }}>
            {cfg.subtitle}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleSyncToStation5Draft}
            data-testid="bmc-sync-draft-btn"
          >
            <IconSpark size={15} />
            {cfg.syncButtonLabel}
          </button>
        </div>
      </header>

      {/* 顶部实时进度条：已挂接真人证据格数 vs 待验证高风险猜想格数 */}
      <div className="bmc-progress-panel" data-testid="bmc-progress-bar">
        <div className="bmc-progress-metrics">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span className="chip chip-evidence num" data-testid="bmc-evidence-count">
              <IconCheck size={13} />
              {tr(
                `已挂接真人证据 / 实证支撑：${metrics.evidenceLinked} / ${metrics.total} 格`,
                `Evidence-Backed Blocks: ${metrics.evidenceLinked} / ${metrics.total}`,
              )}
            </span>
            <span className="chip chip-caution num" data-testid="bmc-risk-count">
              {tr(
                `待验证高风险猜想：${metrics.highRiskUnverified} 格`,
                `Unverified Assumptions: ${metrics.highRiskUnverified}`,
              )}
            </span>
            {cfg.showHypothesisStatus && (
              <span className="chip num" data-testid="bmc-revised-count">
                {tr(
                  `实测推翻已修订：${metrics.revisedCount} 格`,
                  `Falsified & Revised: ${metrics.revisedCount}`,
                )}
              </span>
            )}
          </div>
          <span className="xs muted num">
            {tr(
              `已填写 ${metrics.filledCount} / ${metrics.total} 格`,
              `Filled ${metrics.filledCount} / ${metrics.total}`,
            )}
          </span>
        </div>
        <div className="bmc-progress-track" aria-hidden="true">
          <div className="bmc-progress-seg-evidence" style={{ width: `${metrics.evidencePct}%` }} />
          <div className="bmc-progress-seg-revised" style={{ width: `${metrics.revisedPct}%` }} />
        </div>
      </div>

      {syncNotice && (
        <div className="chip chip-evidence" role="status" data-testid="bmc-sync-status" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>
          <IconCheck size={14} />
          {syncNotice}
        </div>
      )}

      {/* 画布主网格：由配置声明式驱动四块活力积木或标准九宫格 */}
      <div className={cfg.mode === 'nine_grid' ? 'bmc-grid-nine' : 'bmc-grid-four'}>
        {cfg.blocks.map((block) => {
          const cell = state.blocks[block.id] ?? {
            text: '',
            status: 'assumption' as BmcHypothesisStatus,
            falsification_threshold: '',
            evidence_ids: [],
          };
          const linkedEvidence = availableRealEvidence.filter((ev) =>
            cell.evidence_ids.includes(ev.id),
          );
          const statusCardClass = cfg.showHypothesisStatus
            ? cell.status === 'verified'
              ? 'is-verified'
              : cell.status === 'falsified'
                ? 'is-falsified'
                : 'is-assumption'
            : linkedEvidence.length > 0
              ? 'is-verified'
              : '';

          return (
            <article
              key={block.id}
              className={`bmc-block-card bmc-area-${block.gridArea} ${statusCardClass}`}
              data-testid={`bmc-block-${block.id}`}
              data-bmc-status={cell.status}
            >
              <div className="bmc-block-head">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <span className="bmc-block-code num">{block.indexLabel}</span>
                  <h3 className="h3" style={{ fontSize: 'var(--fs-sm)' }}>
                    {block.title}
                  </h3>
                </div>
                {linkedEvidence.length > 0 && (
                  <span className="chip chip-evidence num" style={{ padding: '1px 7px' }}>
                    证据 {linkedEvidence.length}
                  </span>
                )}
              </div>

              <p className="xs muted">{block.prompt}</p>

              {/* 假设三态切换胶囊（九宫格模式启用） */}
              {cfg.showHypothesisStatus && (
                <div
                  className="bmc-status-group"
                  role="group"
                  aria-label={`${block.title}假设验证状态`}
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`bmc-status-pill ${cell.status === opt.value ? `is-active-${opt.value}` : ''}`}
                      onClick={() => updateBlock(block.id, { status: opt.value })}
                      data-testid={`bmc-status-${block.id}-${opt.value}`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              <textarea
                className="field-textarea small"
                style={{ minHeight: cfg.mode === 'nine_grid' ? 78 : 88 }}
                value={cell.text}
                onChange={(e) => updateBlock(block.id, { text: e.target.value })}
                placeholder={block.placeholder}
                data-testid={`bmc-block-input-${block.id}`}
              />

              {/* Sarasvathy 可承受损失底线输入框 */}
              {block.hasAffordableLoss && cfg.affordableLoss.enabled && (
                <div className="bmc-loss-box" data-testid="bmc-affordable-loss-box">
                  <div className="xs" style={{ fontWeight: 700, color: 'var(--caution-ink)' }}>
                    {cfg.affordableLoss.title}
                  </div>
                  <div className="bmc-loss-grid">
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span className="xs muted">{cfg.affordableLoss.moneyLabel}</span>
                      <input
                        type="number"
                        min={0}
                        className="field-input num"
                        style={{ minHeight: 38, padding: '6px 10px' }}
                        value={state.affordable_loss.max_money}
                        onChange={(e) => updateAffordableLoss('max_money', e.target.value)}
                        placeholder={cfg.affordableLoss.moneyPlaceholder}
                        data-testid="bmc-loss-money"
                      />
                    </label>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <span className="xs muted">{cfg.affordableLoss.hoursLabel}</span>
                      <input
                        type="number"
                        min={0}
                        className="field-input num"
                        style={{ minHeight: 38, padding: '6px 10px' }}
                        value={state.affordable_loss.max_hours}
                        onChange={(e) => updateAffordableLoss('max_hours', e.target.value)}
                        placeholder={cfg.affordableLoss.hoursPlaceholder}
                        data-testid="bmc-loss-hours"
                      />
                    </label>
                  </div>
                  <span className="xs muted">{cfg.affordableLoss.hint}</span>
                </div>
              )}

              {/* Osterwalder Test Card 48h 证伪过关线 */}
              {cfg.showTestCardThreshold && (
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="xs muted">{cfg.thresholdLabel}</span>
                  <input
                    type="text"
                    className="field-input xs"
                    style={{ minHeight: 36, padding: '6px 10px' }}
                    value={cell.falsification_threshold}
                    onChange={(e) =>
                      updateBlock(block.id, { falsification_threshold: e.target.value })
                    }
                    placeholder={cfg.thresholdPlaceholder}
                    data-testid={`bmc-threshold-${block.id}`}
                  />
                </label>
              )}

              {/* 真实证据挂接选择器 */}
              {cfg.showEvidencePicker && (
                <div className="bmc-evidence-box">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 6,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span className="xs muted">
                      {linkedEvidence.length > 0
                        ? `已挂接 ${linkedEvidence.length} 条真人证据`
                        : '尚未挂接真人证据'}
                    </span>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      style={{ minHeight: 30, padding: '0 8px', fontSize: 12 }}
                      onClick={() =>
                        setOpenEvidencePickerFor(
                          openEvidencePickerFor === block.id ? null : block.id,
                        )
                      }
                      data-testid={`bmc-ev-picker-btn-${block.id}`}
                    >
                      <IconClip size={13} />
                      {openEvidencePickerFor === block.id ? '收起证据' : '关联真人证据'}
                    </button>
                  </div>

                  {linkedEvidence.length > 0 && openEvidencePickerFor !== block.id && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {linkedEvidence.map((ev) => (
                        <span key={ev.id} className="chip chip-evidence" style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          <IconCheck size={12} />
                          {ev.speaker || ev.type}
                          {ev.receipt?.status === 'confirmed' ? '（已扫码回执）' : ''}
                        </span>
                      ))}
                    </div>
                  )}

                  {openEvidencePickerFor === block.id && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }} data-testid={`bmc-ev-picker-${block.id}`}>
                      {availableRealEvidence.length === 0 ? (
                        <div className="xs muted" style={{ padding: '6px 8px', background: 'var(--surface)', borderRadius: 6 }}>
                          当前项目暂无已挂载的真人访谈或查价证据，请先在下方画布挂接真人原话/票据后再回来勾选。
                        </div>
                      ) : (
                        availableRealEvidence.map((ev) => {
                          const checked = cell.evidence_ids.includes(ev.id);
                          return (
                            <label
                              key={ev.id}
                              className={`bmc-evidence-option ${checked ? 'is-checked' : ''}`}
                              data-testid={`bmc-ev-option-${block.id}-${ev.id}`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleEvidenceForBlock(block.id, ev.id)}
                                style={{ marginTop: 2 }}
                              />
                              <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                                <strong>{ev.speaker || ev.type}</strong>
                                {ev.receipt?.status === 'confirmed' && (
                                  <span style={{ color: 'var(--evidence-ink)', marginLeft: 4 }}>
                                    [已回执]
                                  </span>
                                )}
                                ：{ev.text || ev.file_name || '现场证据'}
                              </span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
};
