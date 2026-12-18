import React, { useMemo, useState } from 'react';
import type { TrackConfig } from '@/config/tracks';
import { getLocalizedLectureView } from '@/data/contentRegistry';
import { useI18n } from '@/i18n';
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
  const { tr, isEn } = useI18n();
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
        <p className="small muted">
          {tr('当前档位暂无已发布的互动讲堂。', 'No published interactive lectures available for this track yet.')}
        </p>
      </div>
    );
  }

  const lecView = getLocalizedLectureView(activeLecture, isEn);
  const acts = lecView.acts;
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
    const answer = isEn
      ? `[Narrator Response] Your question "${q}" hits the heart of this act! ${act.displayAnswer || 'Try the hands-on step in Build Bench below to verify with real output.'}`
      : `【讲解员回应你的打断】你问的「${q}」正好戳中这一幕的关键！${act.classmate_answer || '别光听我说，现在就点下面按钮去造物台试一遍，看实际输出验证你的猜想。'}`;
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
          const itemTitle = isEn && lec.title_en ? lec.title_en : lec.title;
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
              {itemTitle} ({lecDone}/{lec.acts.length} {tr('幕', 'acts')})
            </button>
          );
        })}
      </div>

      {/* 讲堂主舞台 */}
      <article className="section-card" data-testid="lecture-stage">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <span className="chip">
              {isBlocksStyle
                ? tr('积木分镜讲堂 · 不超过 3 分钟', 'Visual Blocks Lecture · ≤ 3 min')
                : tr('工程链路分镜讲堂 · 不超过 3 分钟', 'Engineering Pipeline Lecture · ≤ 3 min')}
            </span>
            <h2 className="h2" style={{ marginTop: 6 }} data-testid="lecture-active-title">
              {lecView.title}
            </h2>
            <p className="xs muted" data-testid="lecture-active-summary">{lecView.summary}</p>
            {lecView.bodyEn && (
              <p className="xs muted" style={{ marginTop: 6 }} data-testid="lecture-active-body-en">
                {lecView.bodyEn}
              </p>
            )}
            {lecView.keyPointsEn.length > 0 && (
              <ul className="xs muted" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {lecView.keyPointsEn.map((kp, idx) => (
                  <li key={idx}>{kp}</li>
                ))}
              </ul>
            )}
          </div>
          <span className="chip num">
            {tr(
              `第 ${safeIdx + 1} / ${acts.length} 幕（暂停动手后解锁下一幕）`,
              `Act ${safeIdx + 1} / ${acts.length} (Complete Hands-On Step to Unlock Next)`,
            )}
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
                {tr(`第 ${a.act_no} 幕：`, `Act ${a.act_no}: `)}{a.displayTitle.slice(0, isEn ? 24 : 10)}
              </button>
            );
          })}
        </div>

        {/* 双角色分镜对话（讲解员 + 会问傻问题的同学） */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="bubble bubble-ai">
            <div className="xs muted" style={{ fontWeight: 700 }}>
              {tr(`讲解员 · 第 ${act.act_no} 幕「${act.displayTitle}」`, `Narrator · Act ${act.act_no}: "${act.displayTitle}"`)}
            </div>
            <div>{act.displayNarration}</div>
          </div>

          <div className="bubble bubble-kid" style={{ border: '1px dashed var(--rule-2)' }}>
            <div className="xs muted" style={{ fontWeight: 700 }}>
              {tr('好奇同学（小问号）举手插话：', 'Curious Classmate asks:')}
            </div>
            <div>“{act.displayQuestion}”</div>
          </div>

          {act.displayAnswer && (
            <div className="bubble bubble-ai">
              <div className="xs muted" style={{ fontWeight: 700 }}>
                {tr('讲解员解答：', 'Narrator explains:')}
              </div>
              <div>{act.displayAnswer}</div>
            </div>
          )}
        </div>

        {/* 可视化流程图解（由 trackConfig.d6_build_bench.lecture_style 驱动积木态 vs 工程链路态） */}
        <div
          className={isBlocksStyle ? 'lecture-flow-blocks' : 'lecture-flow-pipeline'}
          data-testid="lecture-flow-diagram"
          aria-label={tr('概念流程图解', 'Concept Flow Diagram')}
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
              <div className="bubble bubble-kid">{tr('我打断问：', 'My question: ')}{item.q}</div>
              <div className="bubble bubble-ai">{item.a}</div>
            </div>
          ))}
          <form onSubmit={handleInterrupt} style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="field-input"
              value={interruptInput}
              onChange={(e) => setInterruptInput(e.target.value)}
              placeholder={tr('没听懂？随时打断向讲解员提一个问题……', 'Have a question? Pause and ask the narrator anytime…')}
              data-testid="lecture-interrupt-input"
            />
            <button
              type="submit"
              className="btn btn-outline"
              disabled={!interruptInput.trim()}
              data-testid="lecture-interrupt-btn"
            >
              <IconSend size={16} />
              {tr('打断提问', 'Ask Now')}
            </button>
          </form>
        </div>

        {/* 每幕必停的造物台动手门禁 */}
        <div className="do-it-block" data-testid="lecture-do-step-gate">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
              <IconTool size={17} />
              <span>{tr('本幕动手一步（完成后解锁下一幕）', 'Hands-On Gate (Complete to Unlock Next Act)')}</span>
            </div>
            {isCurrentDone && (
              <span className="chip chip-evidence">
                <IconCheck size={13} />
                {tr('已完成本幕动手', 'Act Completed')}
              </span>
            )}
          </div>
          <p className="small">{act.displayDoInstruction}</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {onJumpToZone && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  markActDone(safeIdx);
                  onJumpToZone(act.do_step.target_zone, act.displayDoInstruction);
                }}
                data-testid="lecture-jump-zone-btn"
              >
                {tr(act.do_step.label, `Try in Build Bench (${act.do_step.target_zone})`)}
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
              {safeIdx < acts.length - 1
                ? `${act.displayCheck} → ${tr('进入下一幕', 'Next Act')}`
                : `${act.displayCheck} (${tr('完成本讲堂', 'Finish Lecture')})`}
            </button>
          </div>
        </div>
      </article>
    </div>
  );
};
