import React, { useMemo, useState } from 'react';
import type { StationNumber } from '@contracts/tutor-api';
import type { TrackConfig } from '@/config/tracks';
import { STANCE_LABELS } from '@/data/d6Builtins';
import { isPbAuthenticated } from '@/services/pb';
import {
  generateRealPersonTwin,
  lockPredictionOnApi,
  saveLocalTwin,
  sendTwinChatTurn,
  submitPredictionActualOnApi,
} from '@/services/d6Api';
import { extractCalibrationSeries } from '@/utils/predictionMath';
import type {
  PredictionActualItem,
  PredictionConfidence,
  PredictionItem,
  PredictionRecord,
  RealPersonTwin,
  SubmissionRecord,
  TwinChatMessage,
} from '@/types/domain';
import { IconCheck, IconLock, IconSend, IconUserTwin } from '@/components/Icons';

/**
 * 可复用的「我的预言准确度成长折线（SVG）」——同时用于工作台与个人创刊号
 */
export const CalibrationCurveSvg: React.FC<{
  predictions: PredictionRecord[];
  compact?: boolean;
}> = ({ predictions, compact = false }) => {
  const series = useMemo(() => extractCalibrationSeries(predictions), [predictions]);
  const avgOverconf = useMemo(() => {
    if (series.length === 0) return 0;
    const sum = series.reduce((acc, p) => acc + p.overconfidence, 0);
    return Number((sum / series.length).toFixed(2));
  }, [series]);

  if (series.length === 0) {
    return (
      <div className="section-card" data-testid="calibration-curve-empty">
        <div className="xs muted">完成首轮「先预测 → 锁定 → 真人实测开封」后，这里会自动绘出你的预言准确度成长折线。</div>
      </div>
    );
  }

  const W = compact ? 310 : 540;
  const H = compact ? 150 : 185;
  const padL = 40;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xFor = (i: number) =>
    series.length <= 1 ? padL + plotW / 2 : padL + (i / (series.length - 1)) * plotW;
  const yFor = (acc: number) => padT + plotH * (1 - Math.max(0, Math.min(100, acc)) / 100);

  const poly = series.map((pt, i) => `${xFor(i).toFixed(1)},${yFor(pt.accuracy).toFixed(1)}`).join(' ');

  return (
    <div className="section-card" data-testid="calibration-curve-svg">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <strong className="small">我的预言准确度成长折线</strong>
        <span className={`chip num ${avgOverconf > 0.12 ? 'chip-caution' : 'chip-evidence'}`}>
          过度自信指数：{avgOverconf >= 0 ? `+${Math.round(avgOverconf * 100)}%` : `${Math.round(avgOverconf * 100)}%`}
          {avgOverconf > 0.12 ? '（略偏乐观）' : '（校准稳健）'}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="预言准确度成长折线图">
        {[0, 50, 100].map((v) => {
          const y = yFor(v);
          return (
            <g key={v}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--rule)" strokeWidth="1" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="var(--ink-2)">
                {v}%
              </text>
            </g>
          );
        })}
        <polyline
          fill="none"
          stroke="var(--ink)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={poly}
        />
        {series.map((pt, i) => {
          const cx = xFor(i);
          const cy = yFor(pt.accuracy);
          return (
            <g key={pt.round}>
              <circle cx={cx} cy={cy} r={5.5} fill="var(--signal)" stroke="var(--surface)" strokeWidth="2" />
              <text x={cx} y={cy - 9} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--ink)">
                {pt.accuracy}%
              </text>
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="10" fill="var(--ink-2)">
                第{pt.round}轮
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

export interface TwinCalibrationPanelProps {
  projectId: string;
  station: StationNumber;
  trackConfig: TrackConfig;
  submissions: SubmissionRecord[];
  twins: RealPersonTwin[];
  predictions: PredictionRecord[];
  onTwinCreated: (twin: RealPersonTwin) => void;
  onTwinUpdated: (twin: RealPersonTwin) => void;
  onPredictionSaved: (pred: PredictionRecord) => void;
}

const CONFIDENCE_VALUES: PredictionConfidence[] = [0.5, 0.7, 0.9];

/**
 * Module C.1–C.4：1v1 真人分身 + 先预测 → 锁定 → 真人实测对账面板
 * 严格遵守冻结红线：不包含 C.5 多分身焦点小组入口！
 */
export const TwinCalibrationPanel: React.FC<TwinCalibrationPanelProps> = ({
  projectId,
  station,
  trackConfig,
  submissions,
  twins,
  predictions,
  onTwinCreated,
  onTwinUpdated,
  onPredictionSaved,
}) => {
  const [subMode, setSubMode] = useState<'twin' | 'predict'>(station >= 3 ? 'predict' : 'twin');
  const [selectedTwinId, setSelectedTwinId] = useState<string>(() => twins[0]?.id ?? '');
  const [creatingTwin, setCreatingTwin] = useState(false);
  const [chatMap, setChatMap] = useState<Record<string, TwinChatMessage[]>>({});
  const [chatInput, setChatInput] = useState('');
  const [sendingChat, setSendingChat] = useState(false);

  // 预测表单状态
  const [stuckClaim, setStuckClaim] = useState('他会卡在第二屏找不到登记按钮');
  const [stuckConf, setStuckConf] = useState<PredictionConfidence>(0.7);
  const [wantPred, setWantPred] = useState(4);
  const [wantConf, setWantConf] = useState<PredictionConfidence>(0.7);
  const [payPred, setPayPred] = useState(true);
  const [payConf, setPayConf] = useState<PredictionConfidence>(0.5);
  const [quoteGuess, setQuoteGuess] = useState('如果不用扫二维码，我就愿意放走廊试试。');
  const [lockNotice, setLockNotice] = useState<string | null>(null);

  // 实测开封表单状态
  const [unsealingId, setUnsealingId] = useState<string | null>(null);
  const [actualStuckHappened, setActualStuckHappened] = useState(true);
  const [actualWant, setActualWant] = useState(4);
  const [actualPayHappened, setActualPayHappened] = useState(false);
  const [actualQuote, setActualQuote] = useState('挂钩高度正好，但我希望能匿名贴编号。');
  const [actualFromReceipt, setActualFromReceipt] = useState(true);
  const [justUnsealedId, setJustUnsealedId] = useState<string | null>(null);

  // 从 ② 站提取可供生成 1v1 分身的真人受访者列表
  const interviewCandidates = useMemo(() => {
    const out: Array<{
      speaker: string;
      profile: string;
      quotes: Array<{ text: string; evidenceId?: string; verified?: boolean }>;
    }> = [];
    const s2Subs = submissions.filter((s) => s.station === 2).sort((a, b) => b.version - a.version);
    const latest = s2Subs[0];
    if (latest) {
      const ivs = Array.isArray(latest.content.interviews)
        ? (latest.content.interviews as Array<Record<string, unknown>>)
        : [];
      ivs.forEach((iv, idx) => {
        const speaker = String(iv.label || iv.who || `U${idx + 1}`);
        const profile = String(iv.profile || iv.who || speaker);
        const qs: Array<{ text: string; evidenceId?: string; verified?: boolean }> = (
          Array.isArray(iv.quotes) ? (iv.quotes as string[]) : []
        )
          .filter((x) => Boolean(x && x.trim()))
          .map((t) => ({ text: t.trim() }));
        // 附加上对应受访者的回执原话
        latest.evidence
          .filter((e) => e.receipt?.status === 'confirmed' && e.receipt.respondent_quote)
          .forEach((e) => {
            if (!e.speaker || e.speaker.includes(speaker)) {
              qs.push({
                text: e.receipt!.respondent_quote!,
                evidenceId: e.id,
                verified: true,
              });
            }
          });
        if (qs.length > 0) {
          out.push({ speaker, profile: `${speaker} · ${profile}`, quotes: qs });
        }
      });
    }
    return out;
  }, [submissions]);

  const activeTwin = twins.find((t) => t.id === selectedTwinId) ?? twins[0] ?? null;
  const confLabels = trackConfig.d6_prediction.confidence_labels;

  const handleCreateTwin = async (cand: (typeof interviewCandidates)[number]) => {
    setCreatingTwin(true);
    try {
      const created = await generateRealPersonTwin({
        projectId,
        speakerLabel: cand.speaker,
        personaLabel: cand.profile,
        quotes: cand.quotes,
      });
      onTwinCreated(created);
      setSelectedTwinId(created.id);
    } finally {
      setCreatingTwin(false);
    }
  };

  const handleSendTwinChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTwin || !chatInput.trim() || sendingChat) return;
    const text = chatInput.trim();
    setChatInput('');
    setSendingChat(true);
    const kidMsg: TwinChatMessage = {
      id: `tk-${Date.now()}`,
      role: 'kid',
      text,
      created_at: '刚刚',
    };
    setChatMap((prev) => ({
      ...prev,
      [activeTwin.id]: [...(prev[activeTwin.id] ?? []), kidMsg],
    }));

    try {
      const res = await sendTwinChatTurn({ twin: activeTwin, message: text });
      setChatMap((prev) => ({
        ...prev,
        [activeTwin.id]: [...(prev[activeTwin.id] ?? []), res.reply],
      }));
      const nextTwin: RealPersonTwin = {
        ...activeTwin,
        stance: res.nextStance,
        pending_questions:
          res.addedPendingQuestion && !activeTwin.pending_questions.includes(res.addedPendingQuestion)
            ? [...activeTwin.pending_questions, res.addedPendingQuestion]
            : activeTwin.pending_questions,
      };
      if (!isPbAuthenticated()) {
        saveLocalTwin(nextTwin);
      }
      onTwinUpdated(nextTwin);
    } finally {
      setSendingChat(false);
    }
  };

  const handleLockPrediction = async (e: React.FormEvent) => {
    e.preventDefault();
    setLockNotice(null);
    const twinTarget = activeTwin ?? {
      id: 'twin-default',
      persona_label: interviewCandidates[0]?.profile || '受访同学 U1',
    };
    const items: PredictionItem[] = [
      { id: 'p-stuck', type: 'stuck_point', claim: stuckClaim.trim() || '会卡在第一步', confidence: stuckConf },
      { id: 'p-want', type: 'want', claim: `想要程度 ${wantPred}/5 分`, predicted_want: wantPred, confidence: wantConf },
      { id: 'p-pay', type: 'pay', claim: payPred ? '愿意付费/投入时间使用' : '不愿意付费', predicted_pay: payPred, confidence: payConf },
      { id: 'p-quote', type: 'quote_guess', claim: quoteGuess.trim() || '他会说挺顺手的', confidence: 0.5 },
    ];
    try {
      const locked = await lockPredictionOnApi({
        projectId,
        twinId: twinTarget.id,
        twinLabel: twinTarget.persona_label,
        station: station === 4 ? 4 : 3,
        items,
      });
      onPredictionSaved(locked);
      setLockNotice('预测已封存锁定（后端 409 防篡改），请带原型去找真人实测后再开封对账！');
    } catch (err) {
      setLockNotice(err instanceof Error ? err.message : '锁定预测失败');
    }
  };

  const handleUnsealSubmit = async (pred: PredictionRecord) => {
    const actuals: PredictionActualItem[] = [
      { item_id: 'p-stuck', happened: actualStuckHappened, from_receipt: actualFromReceipt },
      {
        item_id: 'p-want',
        actual_want: actualWant,
        from_receipt: actualFromReceipt,
        unverified_notice: !actualFromReceipt,
      },
      { item_id: 'p-pay', happened: actualPayHappened, from_receipt: actualFromReceipt },
      { item_id: 'p-quote', actual_quote: actualQuote.trim(), quote_hit: false, from_receipt: actualFromReceipt },
    ];
    const updated = await submitPredictionActualOnApi(pred, actuals);
    onPredictionSaved(updated);
    setUnsealingId(null);
    setJustUnsealedId(updated.id);
    setTimeout(() => setJustUnsealedId(null), 650);
  };

  const handleToggleQuoteHit = async (pred: PredictionRecord, hit: boolean) => {
    if (!pred.actual) return;
    const nextActual = pred.actual.map((a) =>
      a.item_id === 'p-quote' ? { ...a, quote_hit: hit } : a,
    );
    const updated = { ...pred, actual: nextActual };
    onPredictionSaved(updated);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="twin-calibration-panel">
      {/* 仅含 1v1 真人分身 + 先预测后实测两区（严禁 C.5 多分身焦点小组） */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6 }}>
        <button
          type="button"
          className={`btn btn-sm ${subMode === 'twin' ? 'btn-ink' : 'btn-outline'}`}
          onClick={() => setSubMode('twin')}
          data-testid="twin-subtab-1v1"
        >
          <IconUserTwin size={15} />
          1v1 真人分身 ({twins.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${subMode === 'predict' ? 'btn-ink' : 'btn-outline'}`}
          onClick={() => setSubMode('predict')}
          data-testid="twin-subtab-predict"
        >
          <IconLock size={15} />
          先预测后实测 ({predictions.length})
        </button>
      </div>

      {subMode === 'twin' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="chip chip-practice-ban" style={{ whiteSpace: 'normal' }} data-testid="twin-safety-notice">
            分身仅基于已有原话回答，未聊到的问题会说“这个你得去问真的他”；分身对话永不可当证据。
          </div>

          {/* 从 ② 站受访者生成 1v1 分身 */}
          {interviewCandidates.length > 0 && (
            <div className="section-card">
              <div className="xs muted">从 ② 站已记录的真人原话生成 1v1 分身：</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {interviewCandidates.map((cand) => {
                  const already = twins.some((t) => t.source_speaker === cand.speaker);
                  return (
                    <button
                      key={cand.speaker}
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={creatingTwin}
                      onClick={() => handleCreateTwin(cand)}
                      data-testid={`generate-twin-${cand.speaker}`}
                    >
                      <IconUserTwin size={14} />
                      {already ? `更新 ${cand.speaker} 分身` : `生成 ${cand.speaker} 分身（${cand.quotes.length} 句原话）`}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 已有分身切换 */}
          {twins.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {twins.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`btn btn-sm ${activeTwin?.id === t.id ? 'btn-ink' : 'btn-outline'}`}
                  onClick={() => setSelectedTwinId(t.id)}
                >
                  <span className="twin-badge">分身</span>
                  {t.persona_label}
                </button>
              ))}
            </div>
          )}

          {/* 1v1 分身卡片（虚线描边头像 + 分身角标 + 引用溯源 + 待问清单） */}
          {activeTwin ? (
            <div className="twin-card" data-testid="active-twin-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div className="twin-avatar-dashed" aria-label="分身虚线头像">
                    <IconUserTwin size={22} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <strong>{activeTwin.persona_label}</strong>
                      <span className="twin-badge">分身</span>
                    </div>
                    <div className="xs muted">
                      基于 {activeTwin.quotes.length} 句真人原话 · 当前态度：{STANCE_LABELS[activeTwin.stance]}
                    </div>
                  </div>
                </div>
              </div>

              {/* 编号原话依据 */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div className="xs muted">分身唯一依据（编号原话）：</div>
                {activeTwin.quotes.slice(0, 3).map((q) => (
                  <div key={q.id} className="xs" style={{ padding: '4px 8px', background: 'var(--paper)', borderRadius: 'var(--r-sm)' }}>
                    <strong className="num">{q.id}</strong>：{q.text}
                  </div>
                ))}
              </div>

              {/* 1v1 分身对话区（严禁使用宋体！） */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 190, overflowY: 'auto' }}>
                {(chatMap[activeTwin.id] ?? []).map((m) => (
                  <div
                    key={m.id}
                    className={m.role === 'kid' ? 'bubble bubble-kid' : 'bubble bubble-ai'}
                    style={m.role === 'twin' ? { borderStyle: 'dashed' } : undefined}
                  >
                    <div className="xs muted" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <span>{m.role === 'kid' ? '我' : `${activeTwin.persona_label}（分身）`}</span>
                      {m.cites && m.cites.length > 0 && (
                        <span className="chip num" style={{ padding: '0 6px' }}>
                          依据 {m.cites.join(', ')}
                        </span>
                      )}
                      {m.refused && (
                        <span className="chip chip-caution" style={{ padding: '0 6px' }}>
                          无依据拒答
                        </span>
                      )}
                    </div>
                    <div>{m.text}</div>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSendTwinChat} style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="field-input"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="试着问一个原话里聊过或没聊过的问题……"
                  disabled={sendingChat}
                  data-testid="twin-chat-input"
                />
                <button
                  type="submit"
                  className="btn btn-ink"
                  disabled={sendingChat || !chatInput.trim()}
                  aria-label="向分身提问"
                  data-testid="twin-chat-send-btn"
                >
                  <IconSend size={16} />
                </button>
              </form>

              {/* 待问清单 */}
              {activeTwin.pending_questions.length > 0 && (
                <div className="section-card" data-testid="twin-pending-questions">
                  <div className="xs muted" style={{ fontWeight: 700 }}>
                    待问清单（下次去问真人 {activeTwin.source_speaker}）：
                  </div>
                  <ul style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {activeTwin.pending_questions.map((pq, idx) => (
                      <li key={idx} className="xs">
                        • {pq}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="section-card">
              <p className="small muted">先在 ② 站记录至少 1 位受访者原话，点击上方按钮即可生成 1v1 真人分身。</p>
            </div>
          )}
        </div>
      )}

      {subMode === 'predict' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* 预言准确度成长折线 */}
          <CalibrationCurveSvg predictions={predictions} compact />

          {lockNotice && (
            <div className="chip chip-evidence" role="status" style={{ whiteSpace: 'normal' }} data-testid="prediction-lock-notice">
              <IconCheck size={14} />
              {lockNotice}
            </div>
          )}

          {/* 新建并锁定预测表单 */}
          <form className="section-card" onSubmit={handleLockPrediction} data-testid="prediction-form">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <strong className="small">见真人前先写下你的预测</strong>
              <span className="xs muted">锁定后封存不可改</span>
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="xs muted">1. 我猜真人会卡在哪（stuck_point）</span>
              <input
                type="text"
                className="field-input"
                value={stuckClaim}
                onChange={(e) => setStuckClaim(e.target.value)}
                required
              />
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {CONFIDENCE_VALUES.map((cv) => (
                  <button
                    key={cv}
                    type="button"
                    className={`btn btn-sm ${stuckConf === cv ? 'btn-ink' : 'btn-outline'}`}
                    onClick={() => setStuckConf(cv)}
                  >
                    {confLabels[String(cv) as '0.5' | '0.7' | '0.9']}
                  </button>
                ))}
              </div>
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="xs muted">2. 猜他多想要（1–5）</span>
                <select
                  className="field-input"
                  value={wantPred}
                  onChange={(e) => setWantPred(Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} 分
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="xs muted">3. 猜他愿不愿意花钱/投入</span>
                <select
                  className="field-input"
                  value={payPred ? 'yes' : 'no'}
                  onChange={(e) => setPayPred(e.target.value === 'yes')}
                >
                  <option value="yes">愿意</option>
                  <option value="no">不愿意</option>
                </select>
              </label>
            </div>

            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="xs muted">把握度：</span>
              {CONFIDENCE_VALUES.map((cv) => (
                <button
                  key={cv}
                  type="button"
                  className={`btn btn-sm ${wantConf === cv ? 'btn-ink' : 'btn-outline'}`}
                  onClick={() => {
                    setWantConf(cv);
                    setPayConf(cv);
                  }}
                >
                  {confLabels[String(cv) as '0.5' | '0.7' | '0.9']}
                </button>
              ))}
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="xs muted">4. 我猜他会怎么评价（quote_guess，反思项不计分）</span>
              <input
                type="text"
                className="field-input"
                value={quoteGuess}
                onChange={(e) => setQuoteGuess(e.target.value)}
              />
            </label>

            <button
              type="submit"
              className="btn btn-primary btn-sm"
              data-testid="lock-prediction-btn"
            >
              <IconLock size={15} />
              锁定预测并封存
            </button>
          </form>

          {/* 已封存 / 已开封对账的预测卡列表 */}
          {predictions.map((pred) => {
            const isUnsealed = Boolean(pred.actual && pred.score);
            return (
              <div
                key={pred.id}
                className={`prediction-card ${isUnsealed ? 'is-unsealed' : 'is-sealed'} ${justUnsealedId === pred.id ? 'unseal-anim' : ''}`}
                data-testid={`prediction-card-${pred.id}`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div>
                    <strong className="small">对象：{pred.twin_label}</strong>
                    <div className="xs muted num">
                      封存于 {pred.locked_at?.slice(0, 16).replace('T', ' ')}
                    </div>
                  </div>
                  {isUnsealed ? (
                    <span className="chip chip-evidence num">
                      已开封 · 准确度 {pred.score!.accuracy}%
                    </span>
                  ) : (
                    <span className="chip" data-testid="prediction-sealed-badge">
                      <IconLock size={12} />
                      已封存（只读）
                    </span>
                  )}
                </div>

                {!isUnsealed ? (
                  <>
                    <ul style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {pred.items.map((it) => (
                        <li key={it.id} className="xs">
                          • {it.claim}（{confLabels[String(it.confidence) as '0.5' | '0.7' | '0.9']}）
                        </li>
                      ))}
                    </ul>

                    {unsealingId === pred.id ? (
                      <div className="section-card" data-testid="prediction-unseal-form">
                        <div className="xs muted" style={{ fontWeight: 700 }}>
                          填入真人实测结果，开封对账：
                        </div>
                        <label className="xs" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <input
                            type="checkbox"
                            checked={actualStuckHappened}
                            onChange={(e) => setActualStuckHappened(e.target.checked)}
                          />
                          卡点预测真的发生了
                        </label>
                        <label className="xs" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          真人想要评分（1–5）：
                          <select
                            className="select-compact"
                            value={actualWant}
                            onChange={(e) => setActualWant(Number(e.target.value))}
                          >
                            {[1, 2, 3, 4, 5].map((n) => (
                              <option key={n} value={n}>
                                {n} 分
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="xs" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <input
                            type="checkbox"
                            checked={actualPayHappened}
                            onChange={(e) => setActualPayHappened(e.target.checked)}
                          />
                          真人实际愿意付费/投入使用
                        </label>
                        <label className="xs" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          <input
                            type="checkbox"
                            checked={actualFromReceipt}
                            onChange={(e) => setActualFromReceipt(e.target.checked)}
                          />
                          来自受访者已核验回执（否则标注“未经回执”）
                        </label>
                        <input
                          type="text"
                          className="field-input quote-text"
                          value={actualQuote}
                          onChange={(e) => setActualQuote(e.target.value)}
                          placeholder="受访者现场真实原话……"
                        />
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            onClick={() => setUnsealingId(null)}
                          >
                            取消
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleUnsealSubmit(pred)}
                            data-testid="confirm-unseal-btn"
                          >
                            确认实测并开封
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-ink btn-sm"
                        onClick={() => setUnsealingId(pred.id)}
                        data-testid="open-unseal-btn"
                      >
                        录入真人实测并开封对账
                      </button>
                    )}
                  </>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="prediction-vs-actual-card">
                    <div className="prediction-compare-grid">
                      {pred.items.map((it) => {
                        const act = pred.actual?.find((a) => a.item_id === it.id);
                        const isQuote = it.type === 'quote_guess';
                        const isHit =
                          it.type === 'want'
                            ? Math.abs((it.predicted_want ?? 3) - (act?.actual_want ?? 3)) <= 1
                            : it.type === 'pay'
                              ? Boolean(act?.happened) === Boolean(it.predicted_pay)
                              : Boolean(act?.happened);
                        return (
                          <div key={it.id} className="prediction-compare-row">
                            <div className="xs">
                              <span className="muted">我以为：</span>
                              {it.claim}
                            </div>
                            <div className="xs">
                              <span className="muted">真实的：</span>
                              {isQuote ? (
                                <span className="quote-serif">“{act?.actual_quote || '（未记录）'}”</span>
                              ) : it.type === 'want' ? (
                                <span className="num">
                                  {act?.actual_want}/5 分
                                  {act?.unverified_notice ? '（未经回执）' : '（回执核验）'}
                                </span>
                              ) : (
                                <span>{act?.happened ? '发生了 / 愿意' : '没发生 / 不愿意'}</span>
                              )}
                            </div>
                            {isQuote ? (
                              <div style={{ display: 'flex', gap: 4 }}>
                                <button
                                  type="button"
                                  className={`btn btn-sm ${act?.quote_hit ? 'btn-ink' : 'btn-outline'}`}
                                  style={{ minHeight: 28, padding: '0 8px' }}
                                  onClick={() => handleToggleQuoteHit(pred, true)}
                                >
                                  猜中了
                                </button>
                                <button
                                  type="button"
                                  className={`btn btn-sm ${act?.quote_hit === false ? 'btn-ink' : 'btn-outline'}`}
                                  style={{ minHeight: 28, padding: '0 8px' }}
                                  onClick={() => handleToggleQuoteHit(pred, false)}
                                >
                                  没猜中
                                </button>
                              </div>
                            ) : (
                              <span className={`chip ${isHit ? 'chip-evidence' : 'chip-caution'}`}>
                                {isHit ? '命中' : '落空'}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
