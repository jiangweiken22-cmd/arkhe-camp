import React, { useEffect, useState } from 'react';
import type { RoleplayDifficulty, RoleplayPatienceMood, StationNumber } from '@contracts/tutor-api';
import type { TrackConfig } from '@/config/tracks';
import { getRoleById } from '@/data/contentRegistry';
import {
  KEY_TRIGGER_LABELS,
  LOCK_TRIGGER_LABELS,
  STANCE_LABELS,
  STANCE_LADDER,
} from '@/data/d6Builtins';
import { endRoleplay, sendRoleplayTurn, startRoleplay } from '@/services/tutorApi';
import type { RoleplaySessionState, StanceLevel, StanceTurnPoint } from '@/types/domain';
import { IconSend } from '@/components/Icons';

export interface PracticeFieldProps {
  projectId: string;
  station: StationNumber;
  trackConfig: TrackConfig;
  roleId: string;
  onOpenCard?: (cardId: string) => void;
  onOpenConsumerSandbox?: () => void;
}

const RoleAvatar: React.FC<{ mood: RoleplayPatienceMood; large?: boolean }> = ({
  mood,
  large = false,
}) => {
  const size = large ? 56 : 44;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      aria-label={`角色状态：${mood === 'focused' ? '专注' : mood === 'polite' ? '礼貌' : '走神'}`}
      style={{ flex: 'none' }}
    >
      <circle
        cx="24"
        cy="24"
        r="21"
        fill="var(--practice-bg-2)"
        stroke="var(--practice-accent)"
        strokeWidth="2"
        strokeDasharray={mood === 'distracted' ? '4 4' : undefined}
      />
      {mood === 'focused' && (
        <>
          <circle cx="17" cy="20" r="2.6" fill="var(--practice-ink)" />
          <circle cx="31" cy="20" r="2.6" fill="var(--practice-ink)" />
          <path d="M17 30 Q24 35 31 30" fill="none" stroke="var(--practice-accent)" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}
      {mood === 'polite' && (
        <>
          <circle cx="17" cy="20" r="2.2" fill="var(--practice-ink)" />
          <circle cx="31" cy="20" r="2.2" fill="var(--practice-ink)" />
          <line x1="18" y1="30" x2="30" y2="30" stroke="var(--practice-ink)" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}
      {mood === 'distracted' && (
        <>
          <line x1="14" y1="20" x2="20" y2="20" stroke="var(--practice-ink-2)" strokeWidth="2.2" strokeLinecap="round" />
          <line x1="28" y1="20" x2="34" y2="20" stroke="var(--practice-ink-2)" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M19 32 Q24 29 29 32" fill="none" stroke="var(--practice-ink-2)" strokeWidth="2" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
};

const StarCounter: React.FC<{ lit: number; total: number }> = ({ lit, total }) => (
  <div className="star-row" aria-label={`已挖出 ${lit} 条真话，共 ${total} 条`}>
    {Array.from({ length: total }).map((_, idx) => (
      <span key={idx} className={idx < lit ? 'star-lit' : undefined}>
        {idx < lit ? '★' : '☆'}
      </span>
    ))}
  </div>
);

/**
 * Module A：陪练态度阶梯指示器（遵循零红色红线，仅用青色/琥珀色描边表达状态）
 */
const StanceLadderBar: React.FC<{
  ladder: StanceLevel[];
  current: StanceLevel;
  ceiling: StanceLevel;
}> = ({ ladder, current, ceiling }) => {
  const curIdx = ladder.indexOf(current);
  const ceilIdx = ladder.indexOf(ceiling);
  return (
    <div className="stance-ladder-box" data-testid="practice-stance-ladder">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <span className="xs" style={{ color: 'var(--practice-ink)', fontWeight: 700 }}>
          对方当前态度：{STANCE_LABELS[current]}
        </span>
        <span className="xs" style={{ color: 'var(--practice-ink-2)' }}>
          无真实证据上限：{STANCE_LABELS[ceiling]}
        </span>
      </div>
      <div className="stance-steps">
        {ladder.map((lv, idx) => {
          const isCurrent = idx === curIdx;
          const isReached = idx <= curIdx;
          const isAboveCeiling = idx > ceilIdx;
          return (
            <div
              key={lv}
              className={`stance-step ${isCurrent ? 'is-current' : isReached ? 'is-reached' : ''} ${isAboveCeiling ? 'is-ceiling-locked' : ''}`}
              title={STANCE_LABELS[lv]}
            >
              <span>{STANCE_LABELS[lv].split('·')[0]}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/**
 * Module A §A.4：复盘态度变化折线图（横轴轮次，纵轴态度阶梯）
 */
const StanceCurveChart: React.FC<{
  history: StanceTurnPoint[];
  ladder: StanceLevel[];
}> = ({ history, ladder }) => {
  if (history.length === 0) return null;
  const W = 320;
  const H = 148;
  const padL = 56;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const yFor = (st: StanceLevel) => {
    const idx = Math.max(0, ladder.indexOf(st));
    const ratio = idx / Math.max(1, ladder.length - 1);
    return padT + plotH * (1 - ratio);
  };
  const xFor = (i: number) => {
    if (history.length <= 1) return padL + plotW / 2;
    return padL + (i / (history.length - 1)) * plotW;
  };

  const points = history.map((pt, i) => `${xFor(i).toFixed(1)},${yFor(pt.stance).toFixed(1)}`).join(' ');

  return (
    <div className="stance-curve-card" data-testid="practice-stance-curve">
      <div className="xs muted" style={{ fontWeight: 700, marginBottom: 6 }}>
        态度变化曲线（推销/诱导那几轮曲线走平或回落）
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="陪练态度变化折线图">
        {ladder.map((lv) => {
          const y = yFor(lv);
          return (
            <g key={lv}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--rule)" strokeWidth="1" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="var(--ink-2)">
                {STANCE_LABELS[lv].split('·')[0]}
              </text>
            </g>
          );
        })}
        <polyline
          fill="none"
          stroke="var(--ink)"
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={points}
        />
        {history.map((pt, i) => {
          const cx = xFor(i);
          const cy = yFor(pt.stance);
          const fill =
            pt.delta === 'up'
              ? 'var(--evidence)'
              : pt.lock_triggered
                ? 'var(--caution)'
                : 'var(--ink)';
          return (
            <g key={pt.turn}>
              <circle cx={cx} cy={cy} r={5} fill={fill} stroke="var(--surface)" strokeWidth="1.5" />
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="10" fill="var(--ink-2)">
                R{pt.turn}
              </text>
            </g>
          );
        })}
      </svg>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
        {history.map((pt) => (
          <div key={pt.turn} className="xs" style={{ display: 'flex', gap: 6, alignItems: 'baseline', flexWrap: 'wrap' }}>
            <span className="num muted">R{pt.turn}</span>
            <span
              className={`chip ${pt.delta === 'up' ? 'chip-evidence' : pt.lock_triggered ? 'chip-caution' : ''}`}
              style={{ padding: '1px 7px' }}
            >
              {pt.delta === 'up'
                ? `↑ 解锁：${KEY_TRIGGER_LABELS[pt.key_unlocked || ''] || '有效追问'}`
                : pt.lock_triggered
                  ? `锁：${LOCK_TRIGGER_LABELS[pt.lock_triggered] || pt.lock_triggered}`
                  : STANCE_LABELS[pt.stance]}
            </span>
            <span className="muted">“{pt.kid_message.slice(0, 24)}{pt.kid_message.length > 24 ? '…' : ''}”</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const PracticeField: React.FC<PracticeFieldProps> = ({
  projectId,
  station,
  trackConfig,
  roleId,
  onOpenCard,
  onOpenConsumerSandbox,
}) => {
  const role = getRoleById(roleId);
  const override = role?.track_overrides?.[trackConfig.track];
  const diffLevels = override?.difficulty_levels ?? role?.difficulty_levels ?? [];

  const [difficulty, setDifficulty] = useState<RoleplayDifficulty>(
    trackConfig.stations.find((s) => s.station === station)?.recommended_roleplay_difficulty ?? 1,
  );
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [state, setState] = useState<RoleplaySessionState>({
    session_id: null,
    role_id: role?.id ?? roleId,
    difficulty,
    active: false,
    paused: false,
    ended: false,
    end_type: null,
    turns_left: diffLevels[0]?.max_turns ?? 10,
    max_turns: diffLevels[0]?.max_turns ?? 10,
    revealed_count: 0,
    total_facts_count: diffLevels[0]?.facts_count ?? 4,
    patience_mood: 'focused',
    coach_nudge: null,
    current_stance: 'skeptical',
    stance_ladder: STANCE_LADDER,
    stance_ceiling: 'curious',
    last_lock_triggered: null,
    last_lock_notice: null,
    last_key_unlocked: null,
    stance_history: [],
    keys_unlocked: [],
    locks_triggered_count: 0,
    messages: [],
    debrief: null,
  });

  useEffect(() => {
    setState((prev) => ({
      ...prev,
      session_id: null,
      role_id: role?.id ?? roleId,
      active: false,
      paused: false,
      ended: false,
      end_type: null,
      current_stance: 'skeptical',
      last_lock_triggered: null,
      last_lock_notice: null,
      last_key_unlocked: null,
      stance_history: [],
      keys_unlocked: [],
      locks_triggered_count: 0,
      messages: [],
      debrief: null,
    }));
    setErrorMsg(null);
  }, [projectId, station, role?.id, roleId]);

  if (!role) {
    return (
      <section className="practice-stage" data-testid="practice-field">
        <div className="practice-banner">{trackConfig.copy.practice_banner}</div>
        <p className="small">当前站点角色卡正在加载中…</p>
      </section>
    );
  }

  const handleStart = async () => {
    setSending(true);
    setErrorMsg(null);
    try {
      const resp = await startRoleplay(
        { project_id: projectId, station, role_id: role.id, difficulty },
        trackConfig.track,
      );
      setState({
        session_id: resp.session_id,
        role_id: resp.role_id,
        difficulty: resp.difficulty,
        active: true,
        paused: false,
        ended: false,
        end_type: null,
        turns_left: resp.max_turns,
        max_turns: resp.max_turns,
        revealed_count: 0,
        total_facts_count: resp.total_facts_count,
        patience_mood: 'focused',
        coach_nudge: resp.coach_nudges ? '试着用“上次……的时候发生了什么？”开启真实经历。' : null,
        current_stance: resp.initial_stance ?? 'skeptical',
        stance_ladder: resp.stance_ladder ?? STANCE_LADDER,
        stance_ceiling: resp.ceiling_without_evidence ?? 'curious',
        last_lock_triggered: null,
        last_lock_notice: null,
        last_key_unlocked: null,
        stance_history: [],
        keys_unlocked: [],
        locks_triggered_count: 0,
        messages: [
          {
            id: `rp-open-${Date.now()}`,
            role: 'role_play',
            text: resp.public_profile.opening_line,
            created_at: '刚刚',
          },
        ],
        debrief: null,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '启动练习场失败');
    } finally {
      setSending(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || !state.session_id || sending || state.ended) return;

    const kidMsgId = `rp-k-${Date.now()}`;
    const replyId = `rp-r-${Date.now() + 1}`;
    setInput('');
    setSending(true);
    setState((prev) => ({
      ...prev,
      messages: [
        ...prev.messages,
        { id: kidMsgId, role: 'kid', text: trimmed, created_at: '刚刚' },
        { id: replyId, role: 'role_play', text: '', created_at: '刚刚' },
      ],
    }));

    try {
      let acc = '';
      let endedAfterTurn = false;
      await sendRoleplayTurn({
        sessionId: state.session_id,
        message: trimmed,
        onDelta: (chunk) => {
          acc += chunk;
          const isBreak = acc.startsWith('【暂停练习】');
          setState((prev) => ({
            ...prev,
            paused: isBreak,
            messages: prev.messages.map((m) =>
              m.id === replyId
                ? { ...m, role: isBreak ? 'ai_mentor' : 'role_play', is_break: isBreak, text: acc }
                : m,
            ),
          }));
        },
        onMeta: (meta) => {
          endedAfterTurn = meta.ended;
          setState((prev) => {
            const nextStance = meta.current_stance ?? prev.current_stance;
            const turnNo = prev.stance_history.length + 1;
            const lockTrig = meta.lock_triggered ?? null;
            const keyUnl = meta.key_unlocked ?? null;
            const delta = meta.stance_delta ?? 'same';
            const nextPoint: StanceTurnPoint = {
              turn: turnNo,
              stance: nextStance,
              previous_stance: meta.previous_stance ?? prev.current_stance,
              delta,
              kid_message: trimmed,
              lock_triggered: lockTrig,
              key_unlocked: keyUnl,
              note:
                meta.lock_notice ||
                (keyUnl
                  ? `问到关键痛点（${KEY_TRIGGER_LABELS[keyUnl] || keyUnl}），对方态度松动`
                  : '保持中立继续探索'),
            };
            const nextKeys =
              keyUnl && !prev.keys_unlocked.includes(keyUnl)
                ? [...prev.keys_unlocked, keyUnl]
                : prev.keys_unlocked;
            return {
              ...prev,
              paused: meta.break,
              revealed_count: meta.revealed_count,
              total_facts_count: meta.total_facts_count,
              turns_left: meta.turns_left,
              patience_mood: meta.patience_mood,
              coach_nudge: meta.coach_nudge,
              current_stance: nextStance,
              last_lock_triggered: lockTrig,
              last_lock_notice:
                meta.lock_notice ??
                (lockTrig
                  ? `触发${LOCK_TRIGGER_LABELS[lockTrig] || '防备'}锁：你刚才在推销/诱导，对方立刻竖起防备`
                  : keyUnl
                    ? `问到过去真实痛点（${KEY_TRIGGER_LABELS[keyUnl] || keyUnl}），对方态度松动`
                    : null),
              last_key_unlocked: keyUnl,
              stance_history: [...prev.stance_history, nextPoint],
              keys_unlocked: nextKeys,
              locks_triggered_count: prev.locks_triggered_count + (lockTrig ? 1 : 0),
              ended: meta.ended,
              end_type: meta.end_type,
            };
          });
        },
      });
      if (endedAfterTurn && state.session_id) {
        const deb = await endRoleplay(state.session_id);
        setState((prev) => ({
          ...prev,
          ended: true,
          debrief: {
            stats: deb.stats,
            debrief_text: deb.debrief_text,
            recommended_card_ids: deb.recommended_card_ids,
            stance_history: deb.stance_history?.length ? deb.stance_history : prev.stance_history,
            keys_unlocked: deb.keys_unlocked?.length ? deb.keys_unlocked : prev.keys_unlocked,
            locks_triggered_count: deb.locks_triggered_count ?? prev.locks_triggered_count,
          },
        }));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '练习场对话失败');
    } finally {
      setSending(false);
    }
  };

  const handleEnd = async () => {
    if (!state.session_id) return;
    setSending(true);
    setErrorMsg(null);
    try {
      const deb = await endRoleplay(state.session_id);
      setState((prev) => ({
        ...prev,
        ended: true,
        end_type: deb.end_type,
        debrief: {
          stats: deb.stats,
          debrief_text: deb.debrief_text,
          recommended_card_ids: deb.recommended_card_ids,
          stance_history: deb.stance_history?.length ? deb.stance_history : prev.stance_history,
          keys_unlocked: deb.keys_unlocked?.length ? deb.keys_unlocked : prev.keys_unlocked,
          locks_triggered_count: deb.locks_triggered_count ?? prev.locks_triggered_count,
        },
      }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '结束复盘失败');
    } finally {
      setSending(false);
    }
  };

  return (
    <section
      className={`practice-stage ${state.paused ? 'is-paused' : ''}`}
      data-testid="practice-field"
      aria-label="练习场陪练舞台"
    >
      {/* 常驻隔离横幅：绝不提供任何提交或引用为证据的入口 */}
      <div className="practice-banner" role="status">
        {trackConfig.copy.practice_banner} · 对话仅作练习，不可作为真实访谈证据
      </div>

      {onOpenConsumerSandbox && trackConfig.consumerSandbox.enabledStations.includes(station) && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            padding: '8px 10px',
            borderRadius: 'var(--r-sm)',
            border: '1px dashed var(--practice-rule)',
            background: 'var(--practice-bg-2)',
          }}
        >
          <span className="xs" style={{ color: 'var(--practice-ink-2)' }}>
            想提前听多位模拟顾客挑刺？（同样不计入证据）
          </span>
          <button
            type="button"
            className="btn btn-practice-outline btn-sm"
            onClick={onOpenConsumerSandbox}
            data-testid="practice-open-sandbox-btn"
          >
            打开{trackConfig.consumerSandbox.panelTitle}
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="chip chip-caution" role="alert" data-testid="practice-error">
          {errorMsg}
        </div>
      )}

      {/* 顶部角色与进度信息（绝不展示耐心原始数字） */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <RoleAvatar
            mood={state.patience_mood}
            large={trackConfig.layout.min_tap_target_px >= 56}
          />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700 }}>{role.name}</div>
            <div className="xs" style={{ color: 'var(--practice-ink-2)' }}>
              {state.active ? `还能问 ${state.turns_left} 句` : role.public_profile.kid_goal}
            </div>
          </div>
        </div>
        {state.active && (
          <StarCounter lit={state.revealed_count} total={state.total_facts_count} />
        )}
      </div>

      {/* Module A：实时态度阶梯与反讨好锁定提示 */}
      {state.active && (
        <StanceLadderBar
          ladder={state.stance_ladder}
          current={state.current_stance}
          ceiling={state.stance_ceiling}
        />
      )}

      {state.active && state.last_lock_notice && !state.ended && (
        <div
          className={`stance-signal-strip ${state.last_lock_triggered ? 'is-locked' : 'is-unlocked'}`}
          role="status"
          data-testid="practice-stance-signal"
        >
          {state.last_lock_notice}
        </div>
      )}

      {/* 未开始：选三级难度并开练 */}
      {!state.active && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p className="small" style={{ color: 'var(--practice-ink-2)' }}>
            {role.public_profile.one_liner}
          </p>
          <div className="xs" style={{ color: 'var(--practice-accent)' }}>
            反讨好规则已开启：推销点子会触发防备锁；只有问到过去真实痛点，对方态度才会松动。
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
            {diffLevels.map((lvl) => (
              <button
                key={lvl.level}
                type="button"
                className={`btn btn-sm ${difficulty === lvl.level ? 'btn-practice' : 'btn-practice-outline'}`}
                onClick={() => setDifficulty(lvl.level)}
              >
                {lvl.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-practice"
            onClick={handleStart}
            disabled={sending}
            data-testid="practice-start-btn"
          >
            开始练习
          </button>
        </div>
      )}

      {/* 练习对话区 */}
      {state.active && (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
            {state.messages.map((m) =>
              m.role === 'kid' ? (
                <div key={m.id} className="practice-bubble-kid">
                  {m.text}
                </div>
              ) : m.is_break ? (
                <div key={m.id} className="bubble bubble-ai" style={{ color: 'var(--ink)' }}>
                  <span className="xs muted">AI 导师 · 暂停练习</span>
                  <span>{m.text}</span>
                </div>
              ) : (
                <div key={m.id} className="practice-bubble-role">
                  {m.text || '……'}
                </div>
              ),
            )}
          </div>

          {state.coach_nudge && !state.ended && (
            <div className="practice-nudge" role="note">
              导师小声提示：{state.coach_nudge}
            </div>
          )}

          {!state.ended ? (
            <form onSubmit={handleSend} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="practice-input"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="试着问对方上次真实发生过的事……"
                  disabled={sending}
                  data-testid="practice-input"
                />
                <button
                  type="submit"
                  className="btn btn-practice"
                  disabled={sending || !input.trim()}
                  aria-label="发送练习问题"
                >
                  <IconSend size={18} />
                </button>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span className="xs" style={{ color: 'var(--practice-ink-2)' }}>
                  问过去真实经历才能松动态度，推销会触发防备锁
                </span>
                <button
                  type="button"
                  className="btn btn-practice-outline btn-sm"
                  onClick={handleEnd}
                  disabled={sending}
                  data-testid="practice-end-btn"
                >
                  结束并看复盘
                </button>
              </div>
            </form>
          ) : (
            state.debrief && (
              <div className="debrief-card" data-testid="practice-debrief-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <h4 className="h3">练习复盘</h4>
                  <StarCounter
                    lit={state.debrief.stats.facts_revealed}
                    total={state.debrief.stats.total_facts}
                  />
                </div>

                {/* 解锁关键钥匙与触发推销锁汇总 */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  <span className="chip chip-evidence" data-testid="debrief-keys-count">
                    解锁钥匙：{(state.debrief.keys_unlocked ?? []).length} 把
                  </span>
                  <span className="chip chip-caution" data-testid="debrief-locks-count">
                    触发推销/防备锁：{state.debrief.locks_triggered_count ?? 0} 次
                  </span>
                  {(state.debrief.keys_unlocked ?? []).map((k) => (
                    <span key={k} className="chip">
                      {KEY_TRIGGER_LABELS[k] || k}
                    </span>
                  ))}
                </div>

                {/* Module A：复盘态度变化曲线 */}
                <StanceCurveChart
                  history={state.debrief.stance_history ?? state.stance_history}
                  ladder={state.stance_ladder}
                />

                {trackConfig.copy.debrief_style === 'stars_and_praise' ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <p className="small">{state.debrief.debrief_text}</p>
                    <div className="chip chip-evidence">{trackConfig.copy.debrief_next_starter}</div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        gap: 8,
                      }}
                    >
                      <div className="stat-tile" style={{ padding: 10 }}>
                        <div className="xs muted">好问题占比</div>
                        <div className="h2 num">
                          {Math.round(state.debrief.stats.good_question_ratio * 100)}%
                        </div>
                      </div>
                      <div className="stat-tile" style={{ padding: 10 }}>
                        <div className="xs muted">推销/诱导锁</div>
                        <div className="h2 num">
                          {state.debrief.locks_triggered_count ?? state.debrief.stats.leading_count}
                        </div>
                      </div>
                      <div className="stat-tile" style={{ padding: 10 }}>
                        <div className="xs muted">挖出隐藏信息</div>
                        <div className="h2 num">
                          {state.debrief.stats.facts_revealed}/{state.debrief.stats.total_facts}
                        </div>
                      </div>
                    </div>
                    <p className="small">{state.debrief.debrief_text}</p>
                  </div>
                )}

                {state.debrief.recommended_card_ids.length > 0 && onOpenCard && (
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {state.debrief.recommended_card_ids.map((cid) => (
                      <button
                        key={cid}
                        type="button"
                        className="card-cite-btn"
                        onClick={() => onOpenCard(cid)}
                      >
                        看推荐卡：{cid}
                      </button>
                    ))}
                  </div>
                )}

                <div className="chip chip-practice-ban">
                  练习复盘仅用于提升提问技巧，不可作为作品证据提交
                </div>

                <button
                  type="button"
                  className="btn btn-ink btn-sm"
                  onClick={() =>
                    setState((prev) => ({
                      ...prev,
                      active: false,
                      ended: false,
                      debrief: null,
                      stance_history: [],
                      keys_unlocked: [],
                      locks_triggered_count: 0,
                    }))
                  }
                >
                  再练一轮
                </button>
              </div>
            )
          )}
        </>
      )}
    </section>
  );
};
