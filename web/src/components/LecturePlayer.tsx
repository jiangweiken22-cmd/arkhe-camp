import React, { useMemo, useState } from 'react';
import type { TrackConfig } from '@/config/tracks';
import type { BuildBenchZone, LectureData } from '@/types/domain';
import { IconCheck, IconSend, IconTool } from '@/components/Icons';

export interface LecturePlayerProps {
  lectures: LectureData[];
  trackConfig: TrackConfig;
  onJumpToZone?: (zone: BuildBenchZone, instruction: string) => void;
}

/**
 * Module D §D.4：类 OpenMAIC 互动讲堂（严格禁止自动连播，每幕必须动手一步再解锁下一幕，零 TTS 按钮）
 */
export const LecturePlayer: React.FC<LecturePlayerProps> = ({
  lectures,
  trackConfig,
  onJumpToZone,
}) => {
  const [selectedId, setSelectedId] = useState<string>(() => lectures[0]?.id ?? '');
  const [currentActIndex, setCurrentActIndex] = useState<number>(0);
  const [completedActs, setCompletedActs] = useState<Record<string, number[]>>({});
  const [interruptInput, setInterruptInput] = useState('');
  const [interruptLog, setInterruptLog] = useState<
    Record<string, Array<{ q: string; a: string }>>
  >({});

  const activeLecture = useMemo(
    () => lectures.find((l) => l.id === selectedId) ?? lectures[0] ?? null,
    [lectures, selectedId],
  );

  if (!activeLecture) {
    return (
      <div className="section-card" data-testid="lecture-player-empty">
        <p className="small muted">当前档位暂无已发布的互动讲堂。</p>
      </div>
    );
  }

  const acts = activeLecture.acts;
  const doneList = completedActs[activeLecture.id] ?? [];
  const safeIdx = Math.min(currentActIndex, Math.max(0, acts.length - 1));
  const act = acts[safeIdx];
  const isCurrentDone = doneList.includes(safeIdx);
  const maxUnlocked = Math.min(acts.length - 1, doneList.length);
  const isBlocksStyle = trackConfig.d6_build_bench.lecture_style === 'blocks';

  const markActDone = (idx: number) => {
    setCompletedActs((prev) => {
      const list = prev[activeLecture.id] ?? [];
      if (list.includes(idx)) return prev;
      return { ...prev, [activeLecture.id]: [...list, idx] };
    });
  };

  const handleInterrupt = (e: React.FormEvent) => {
    e.preventDefault();
    const q = interruptInput.trim();
    if (!q) return;
    setInterruptInput('');
    const answer = `【讲解员回应你的打断】你问的「${q}」正好戳中这一幕的关键！${act.classmate_answer || '别光听我说，现在就点下面按钮去造物台试一遍，看实际输出验证你的猜想。'}`;
    setInterruptLog((prev) => ({
      ...prev,
      [`${activeLecture.id}:${safeIdx}`]: [
        ...(prev[`${activeLecture.id}:${safeIdx}`] ?? []),
        { q, a: answer },
      ],
    }));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="lecture-player">
      {/* 讲堂选择列表 */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {lectures.map((lec) => {
          const lecDone = (completedActs[lec.id] ?? []).length;
          return (
            <button
              key={lec.id}
              type="button"
              className={`btn btn-sm ${activeLecture.id === lec.id ? 'btn-ink' : 'btn-outline'}`}
              onClick={() => {
                setSelectedId(lec.id);
                setCurrentActIndex(0);
              }}
              data-testid={`lecture-select-${lec.id}`}
            >
              {lec.title}（{lecDone}/{lec.acts.length} 幕）
            </button>
          );
        })}
      </div>

      {/* 讲堂主舞台 */}
      <article className="section-card" data-testid="lecture-stage">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <span className="chip">
              {isBlocksStyle ? '积木分镜讲堂 · 不超过 3 分钟' : '工程链路分镜讲堂 · 不超过 3 分钟'}
            </span>
            <h2 className="h2" style={{ marginTop: 6 }}>
              {activeLecture.title}
            </h2>
            <p className="xs muted">{activeLecture.summary}</p>
          </div>
          <span className="chip num">
            第 {safeIdx + 1} / {acts.length} 幕（暂停动手后解锁下一幕）
          </span>
        </div>

        {/* 分幕切换步进条（未完成前置动手步骤时禁用后续幕，禁止连续播放） */}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {acts.map((a, idx) => {
            const locked = idx > maxUnlocked;
            const done = doneList.includes(idx);
            return (
              <button
                key={a.act_no}
                type="button"
                className={`btn btn-sm ${safeIdx === idx ? 'btn-ink' : 'btn-outline'}`}
                disabled={locked}
                onClick={() => setCurrentActIndex(idx)}
                data-testid={`lecture-act-tab-${idx}`}
              >
                {done && <IconCheck size={14} />}
                第 {a.act_no} 幕：{a.title.slice(0, 10)}
              </button>
            );
          })}
        </div>

        {/* 双角色分镜对话（讲解员 + 会问傻问题的同学） */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="bubble bubble-ai">
            <div className="xs muted" style={{ fontWeight: 700 }}>
              讲解员 · 第 {act.act_no} 幕「{act.title}」
            </div>
            <div>{act.narration}</div>
          </div>

          <div className="bubble bubble-kid" style={{ border: '1px dashed var(--rule-2)' }}>
            <div className="xs muted" style={{ fontWeight: 700 }}>
              好奇同学（小问号）举手插话：
            </div>
            <div>“{act.classmate_question}”</div>
          </div>

          {act.classmate_answer && (
            <div className="bubble bubble-ai">
              <div className="xs muted" style={{ fontWeight: 700 }}>
                讲解员解答：
              </div>
              <div>{act.classmate_answer}</div>
            </div>
          )}
        </div>

        {/* 可视化流程图解（由 trackConfig.d6_build_bench.lecture_style 驱动积木态 vs 工程链路态） */}
        <div
          className={isBlocksStyle ? 'lecture-flow-blocks' : 'lecture-flow-pipeline'}
          data-testid="lecture-flow-diagram"
          aria-label="概念流程图解"
        >
          {act.diagram_steps.map((step, idx) => (
            <React.Fragment key={idx}>
              <div className="lecture-flow-node">
                <span className="xs num muted">0{idx + 1}</span>
                <span className="small" style={{ fontWeight: 700 }}>
                  {step}
                </span>
              </div>
              {idx < act.diagram_steps.length - 1 && (
                <span className="lecture-flow-arrow" aria-hidden="true">
                  →
                </span>
              )}
            </React.Fragment>
          ))}
        </div>

        {/* 随时打断提问区 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(interruptLog[`${activeLecture.id}:${safeIdx}`] ?? []).map((item, idx) => (
            <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div className="bubble bubble-kid">我打断问：{item.q}</div>
              <div className="bubble bubble-ai">{item.a}</div>
            </div>
          ))}
          <form onSubmit={handleInterrupt} style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="field-input"
              value={interruptInput}
              onChange={(e) => setInterruptInput(e.target.value)}
              placeholder="没听懂？随时打断向讲解员提一个问题……"
              data-testid="lecture-interrupt-input"
            />
            <button
              type="submit"
              className="btn btn-outline"
              disabled={!interruptInput.trim()}
              data-testid="lecture-interrupt-btn"
            >
              <IconSend size={16} />
              打断提问
            </button>
          </form>
        </div>

        {/* 每幕必停的造物台动手门禁 */}
        <div className="do-it-block" data-testid="lecture-do-step-gate">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
              <IconTool size={17} />
              <span>本幕动手一步（完成后解锁下一幕）</span>
            </div>
            {isCurrentDone && (
              <span className="chip chip-evidence">
                <IconCheck size={13} />
                已完成本幕动手
              </span>
            )}
          </div>
          <p className="small">{act.do_step.instruction}</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {onJumpToZone && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  markActDone(safeIdx);
                  onJumpToZone(act.do_step.target_zone, act.do_step.instruction);
                }}
                data-testid="lecture-jump-zone-btn"
              >
                {act.do_step.label}
              </button>
            )}
            <button
              type="button"
              className="btn btn-ink btn-sm"
              onClick={() => {
                markActDone(safeIdx);
                if (safeIdx < acts.length - 1) {
                  setCurrentActIndex(safeIdx + 1);
                }
              }}
              data-testid="lecture-complete-act-btn"
            >
              <IconCheck size={15} />
              {safeIdx < acts.length - 1 ? `${act.check} → 进入下一幕` : `${act.check}（完成本讲堂）`}
            </button>
          </div>
        </div>
      </article>
    </div>
  );
};
