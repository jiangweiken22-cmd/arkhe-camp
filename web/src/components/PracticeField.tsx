import React, { useEffect, useState } from 'react';
import type { RoleplayDifficulty, RoleplayPatienceMood, StationNumber } from '@contracts/tutor-api';
import type { TrackConfig } from '@/config/tracks';
import { getRoleById } from '@/data/contentRegistry';
import { endRoleplay, sendRoleplayTurn, startRoleplay } from '@/services/tutorApi';
import type { RoleplaySessionState } from '@/types/domain';
import { IconSend } from '@/components/Icons';

export interface PracticeFieldProps {
  projectId: string;
  station: StationNumber;
  trackConfig: TrackConfig;
  roleId: string;
  onOpenCard?: (cardId: string) => void;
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
      {/* 几何眼睛 */}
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

export const PracticeField: React.FC<PracticeFieldProps> = ({
  projectId,
  station,
  trackConfig,
  roleId,
  onOpenCard,
}) => {
  const role = getRoleById(roleId);
  const override = role.track_overrides?.[trackConfig.track];
  const diffLevels = override?.difficulty_levels ?? role.difficulty_levels;

  const [difficulty, setDifficulty] = useState<RoleplayDifficulty>(
    trackConfig.stations.find((s) => s.station === station)?.recommended_roleplay_difficulty ?? 1,
  );
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [state, setState] = useState<RoleplaySessionState>({
    session_id: null,
    role_id: role.id,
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
    messages: [],
    debrief: null,
  });

  useEffect(() => {
    setState((prev) => ({
      ...prev,
      session_id: null,
      role_id: role.id,
      active: false,
      paused: false,
      ended: false,
      end_type: null,
      messages: [],
      debrief: null,
    }));
    setErrorMsg(null);
  }, [projectId, station, role.id]);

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
          setState((prev) => ({
            ...prev,
            paused: meta.break,
            revealed_count: meta.revealed_count,
            total_facts_count: meta.total_facts_count,
            turns_left: meta.turns_left,
            patience_mood: meta.patience_mood,
            coach_nudge: meta.coach_nudge,
            ended: meta.ended,
            end_type: meta.end_type,
          }));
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

      {/* 未开始：选三级难度并开练 */}
      {!state.active && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p className="small" style={{ color: 'var(--practice-ink-2)' }}>
            {role.public_profile.one_liner}
          </p>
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
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 300, overflowY: 'auto' }}>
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
                  问得越具体，越容易点亮右上角星星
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
                        <div className="xs muted">诱导问题数</div>
                        <div className="h2 num">{state.debrief.stats.leading_count}</div>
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
                    setState((prev) => ({ ...prev, active: false, ended: false, debrief: null }))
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
