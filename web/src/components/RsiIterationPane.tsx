import React, { useEffect, useState } from 'react';
import { TRACK_CONFIGS } from '@/config/tracks';
import { fetchRsiTelemetry, runRsiHarvest } from '@/services/d6Api';
import type {
  ContentItemWrapper,
  RsiHarvestCluster,
  RsiHarvestProposal,
  RsiHarvestResponse,
  RsiTelemetrySummary,
} from '@/types/domain';
import { IconCheck, IconRadar, IconRefresh, IconShieldCheck, IconSpark } from '@/components/Icons';

export interface RsiIterationPaneProps {
  mentorName: string;
  onAdoptProposal: (proposal: RsiHarvestProposal) => Promise<ContentItemWrapper>;
  onOpenContentReview: (contentId: string) => void;
}

const SEVERITY_MAP: Record<RsiHarvestCluster['severity'], { cls: string; label: string }> = {
  high: { cls: 'stuck-pill-red', label: '高频盲区' },
  medium: { cls: 'stuck-pill-orange', label: '中频卡点' },
  low: { cls: 'stuck-pill-green', label: '观察信号' },
};

function readDraftPreview(proposal: RsiHarvestProposal) {
  const d = proposal.draft_json || {};
  const title = typeof d.title === 'string' && d.title.trim() ? d.title : proposal.target_id;
  const summary = typeof d.summary === 'string' ? d.summary : '';
  const doItObj = d.do_it && typeof d.do_it === 'object' ? (d.do_it as Record<string, unknown>) : null;
  const checkItObj =
    d.check_it && typeof d.check_it === 'object' ? (d.check_it as Record<string, unknown>) : null;

  return {
    title,
    summary,
    doItText: typeof doItObj?.text === 'string' ? doItObj.text : '',
    checkItText: typeof checkItObj?.text === 'string' ? checkItObj.text : '',
    passSignal: typeof checkItObj?.pass_signal === 'string' ? checkItObj.pass_signal : '',
    brokenPrompt: typeof d.broken_prompt === 'string' ? d.broken_prompt : '',
    symptom: typeof d.symptom === 'string' ? d.symptom : '',
    passRule: typeof d.pass_rule === 'string' ? d.pass_rule : '',
  };
}

export const RsiIterationPane: React.FC<RsiIterationPaneProps> = ({
  mentorName,
  onAdoptProposal,
  onOpenContentReview,
}) => {
  const [telemetry, setTelemetry] = useState<RsiTelemetrySummary | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [harvest, setHarvest] = useState<RsiHarvestResponse | null>(null);
  const [harvestBusy, setHarvestBusy] = useState(false);
  const [harvestError, setHarvestError] = useState<string | null>(null);
  const [adoptingId, setAdoptingId] = useState<string | null>(null);
  const [adoptedMap, setAdoptedMap] = useState<Record<string, string>>({});
  const [adoptNotice, setAdoptNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchRsiTelemetry()
      .then((res) => {
        if (!active) return;
        setTelemetry(res);
        setTelemetryError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setTelemetryError(err instanceof Error ? err.message : '无法读取 RSI 遥测摘要');
      });
    return () => {
      active = false;
    };
  }, []);

  const handleTriggerHarvest = async () => {
    setHarvestBusy(true);
    setHarvestError(null);
    setAdoptNotice(null);
    try {
      const res = await runRsiHarvest();
      setHarvest(res);
      setTelemetry((prev) => ({
        ...(prev ?? { ok: true }),
        engine_version: res.engine_version,
        total_signals: res.total_signals_analyzed,
        pending_clusters: res.clusters.length,
        safety_invariant: res.safety_invariant,
      }));
    } catch (err) {
      setHarvestError(err instanceof Error ? err.message : '触发 RSI 教研自迭代失败');
    } finally {
      setHarvestBusy(false);
    }
  };

  const handleAdopt = async (proposal: RsiHarvestProposal) => {
    setAdoptingId(proposal.proposal_id);
    setHarvestError(null);
    try {
      const created = await onAdoptProposal(proposal);
      setAdoptedMap((prev) => ({ ...prev, [proposal.proposal_id]: created.id }));
      setAdoptNotice(
        `已由 ${mentorName} 采纳提案「${created.title}」并写入待审内容库（status: reviewed），可前往「内容审定」完成终审发布。`,
      );
    } catch (err) {
      setHarvestError(err instanceof Error ? err.message : '采纳提案写入待审库失败');
    } finally {
      setAdoptingId(null);
    }
  };

  const safetyInvariant =
    harvest?.safety_invariant ||
    telemetry?.safety_invariant ||
    'Human-in-the-Loop：RSI 仅产出 draft/reviewed 候选教研资产，未经真人导师终审绝不自动发布至学生端。';

  return (
    <div className="rsi-radar-shell" data-testid="rsi-iteration-pane">
      {/* 顶部控制与安全护栏卡片 */}
      <section className="rsi-hero-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 14,
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 320px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="chip">
                <IconRadar size={13} />
                RSI 教研自迭代雷达
              </span>
              {telemetry?.engine_version && (
                <span className="chip num">引擎 {telemetry.engine_version}</span>
              )}
              <span className="chip chip-evidence" data-testid="rsi-safety-invariant">
                <IconShieldCheck size={13} />
                Human-in-the-Loop 安全护栏生效
              </span>
            </div>
            <h2 className="h2" style={{ marginTop: 8 }}>
              全站学员卡点聚类与候选教研补强提案
            </h2>
            <p className="small muted" style={{ marginTop: 4 }}>
              自动聚合全站高频卡点、陪练反讨好盲区与实测偏差信号，通过 Reflexion 语言反思生成候选补强知识卡与故障靶场，交由真人导师把关入库。
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={harvestBusy}
              onClick={handleTriggerHarvest}
              data-testid="rsi-harvest-btn"
            >
              <IconRefresh size={16} />
              {harvestBusy ? '正在聚类分析…' : '触发 RSI 教研自迭代扫描'}
            </button>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 'var(--r-btn)',
            background: 'var(--paper)',
            border: '1px solid var(--rule)',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span className="xs muted">{safetyInvariant}</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className="chip num" data-testid="rsi-signals-count">
              已分析信号：{harvest?.total_signals_analyzed ?? telemetry?.total_signals ?? 0} 条
            </span>
            <span className="chip num">
              Golden 回归样本候选：{harvest?.golden_candidates?.length ?? 0} 条
            </span>
          </div>
        </div>

        {telemetryError && !harvest && (
          <div className="chip chip-caution" role="status" data-testid="rsi-offline-notice" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>
            {telemetryError}
          </div>
        )}

        {harvestError && (
          <div className="chip chip-caution" role="alert" data-testid="rsi-harvest-error" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>
            {harvestError}
          </div>
        )}

        {adoptNotice && (
          <div className="chip chip-evidence" role="status" data-testid="rsi-adopt-notice" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>
            <IconCheck size={14} />
            {adoptNotice}
          </div>
        )}
      </section>

      {/* 未触发扫描前的引导空态 */}
      {!harvest ? (
        <section className="paper-sheet" style={{ padding: 28, alignItems: 'flex-start', gap: 12 }}>
          <h3 className="h3">尚未执行本次 RSI 教研自迭代扫描</h3>
          <p className="small muted">
            点击上方「触发 RSI 教研自迭代扫描」调用 <code>POST /rsi/harvest</code>，即可实时拉取学员卡点聚类榜、反讨好盲区诊断与候选补强资产提案。
          </p>
        </section>
      ) : (
        <div className="rsi-grid">
          {/* 左列：全站学员高频卡点与反讨好盲区聚类榜 */}
          <section className="section-card" data-testid="rsi-clusters-list">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <h3 className="h3">高频卡点与反讨好盲区聚类榜</h3>
              <span className="chip num">{harvest.clusters.length} 个聚类</span>
            </div>

            {harvest.clusters.length === 0 ? (
              <p className="small muted">本轮未发现达到阈值的高频卡点聚类。</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {harvest.clusters.map((cluster, idx) => {
                  const sev = SEVERITY_MAP[cluster.severity] ?? SEVERITY_MAP.medium;
                  return (
                    <article
                      key={`${cluster.kind}-${cluster.station}-${idx}`}
                      className="rsi-cluster-card"
                      data-testid={`rsi-cluster-${idx}`}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span className="chip num">第 0{cluster.station} 站</span>
                          <span className="chip">{cluster.kind}</span>
                        </div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span className={`chip ${sev.cls}`}>{sev.label}</span>
                          <span className="chip num">频次 {cluster.count}</span>
                        </div>
                      </div>
                      <strong className="small">{cluster.label}</strong>
                      {cluster.reflexion_note && (
                        <p className="xs muted">{cluster.reflexion_note}</p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* 右列：候选 draft 补强知识卡 / 故障靶场提案审阅卡 */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="rsi-proposals-list">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <h3 className="h3">候选补强教研资产提案（待真人导师采纳审定）</h3>
              <span className="chip num">{harvest.proposals.length} 份提案</span>
            </div>

            {harvest.proposals.length === 0 ? (
              <div className="section-card">
                <p className="small muted">本轮扫描暂无新增候选提案。</p>
              </div>
            ) : (
              harvest.proposals.map((proposal) => {
                const preview = readDraftPreview(proposal);
                const adoptedContentId = adoptedMap[proposal.proposal_id];
                const isCard = proposal.asset_type === 'card';
                return (
                  <article
                    key={proposal.proposal_id}
                    className="rsi-proposal-card"
                    data-testid={`rsi-proposal-${proposal.proposal_id}`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        <span className="chip">
                          <IconSpark size={12} />
                          {isCard ? '补强知识卡 draft' : '故障靶场 draft'}
                        </span>
                        <span className="chip num">第 0{proposal.station} 站</span>
                        <span className="chip num">触发 {proposal.trigger_count} 次</span>
                        {proposal.tracks.map((tr) => (
                          <span key={tr} className="chip">
                            {TRACK_CONFIGS[tr]?.label ?? tr}
                          </span>
                        ))}
                      </div>
                      {proposal.human_gate_required && (
                        <span className="chip chip-caution">
                          <IconShieldCheck size={12} />
                          Human-in-the-Loop 必审
                        </span>
                      )}
                    </div>

                    <div>
                      <div className="xs muted num">
                        提案 {proposal.proposal_id} · 目标资产 {proposal.target_id} · 来源聚类：{proposal.cluster_label}
                      </div>
                      <h4 className="h3" style={{ marginTop: 4 }}>
                        {preview.title}
                      </h4>
                      {preview.summary && (
                        <p className="small muted" style={{ marginTop: 2 }}>
                          {preview.summary}
                        </p>
                      )}
                    </div>

                    <div className="rsi-diagnosis-box">
                      <div className="xs muted" style={{ fontWeight: 700, marginBottom: 2 }}>
                        Reflexion 语言反思诊断
                      </div>
                      <div>{proposal.reflexion_diagnosis}</div>
                    </div>

                    {/* 做一做 / 验一验 或 故障靶场摘要 */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                      {preview.doItText && (
                        <div className="section-card" style={{ padding: 10 }}>
                          <span className="xs muted" style={{ fontWeight: 700 }}>做一做（do_it）</span>
                          <span className="xs">{preview.doItText}</span>
                        </div>
                      )}
                      {preview.checkItText && (
                        <div className="section-card" style={{ padding: 10 }}>
                          <span className="xs muted" style={{ fontWeight: 700 }}>验一验（check_it）</span>
                          <span className="xs">{preview.checkItText}</span>
                          {preview.passSignal && (
                            <span className="xs" style={{ color: 'var(--evidence-ink)' }}>
                              通过信号：{preview.passSignal}
                            </span>
                          )}
                        </div>
                      )}
                      {preview.brokenPrompt && (
                        <div className="section-card" style={{ padding: 10 }}>
                          <span className="xs muted" style={{ fontWeight: 700 }}>故障提示词（broken_prompt）</span>
                          <span className="xs">{preview.brokenPrompt}</span>
                        </div>
                      )}
                      {preview.passRule && (
                        <div className="section-card" style={{ padding: 10 }}>
                          <span className="xs muted" style={{ fontWeight: 700 }}>靶场过关线（pass_rule）</span>
                          <span className="xs" style={{ color: 'var(--evidence-ink)' }}>{preview.passRule}</span>
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 6, borderTop: '1px solid var(--rule)' }}>
                      {adoptedContentId ? (
                        <>
                          <span className="chip chip-evidence">
                            <IconCheck size={13} />
                            已写入待审库 (reviewed)
                          </span>
                          <button
                            type="button"
                            className="btn btn-ink btn-sm"
                            onClick={() => onOpenContentReview(adoptedContentId)}
                            data-testid={`rsi-goto-review-${proposal.proposal_id}`}
                          >
                            前往内容审定页签终审发布
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={adoptingId === proposal.proposal_id}
                          onClick={() => handleAdopt(proposal)}
                          data-testid={`rsi-adopt-btn-${proposal.proposal_id}`}
                        >
                          <IconCheck size={15} />
                          {adoptingId === proposal.proposal_id
                            ? '正在写入待审库…'
                            : '采纳写入待审库 (reviewed)'}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </section>
        </div>
      )}
    </div>
  );
};
