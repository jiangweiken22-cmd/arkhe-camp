import React, { useEffect, useState } from 'react';
import type { StationNumber } from '@contracts/tutor-api';
import { useI18n } from '@/i18n';
import {
  appendReflectionEntry,
  incrementFocusBlock,
  loadLearningProgress,
} from '@/utils/dualCore';
import type { ReflectionCardEntry } from '@/types/domain';
import { IconCheck, IconSend, IconSpark } from '@/components/Icons';

export interface WorkbenchToolsDrawerProps {
  projectId: string;
  currentStation: StationNumber;
  onSendQuestionsToMentor?: (compiledText: string) => void;
}

const FOCUS_DURATION_SEC = 25 * 60;

export const WorkbenchToolsDrawer: React.FC<WorkbenchToolsDrawerProps> = ({
  projectId,
  currentStation,
  onSendQuestionsToMentor,
}) => {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  const [activeTool, setActiveTool] = useState<'timer' | 'three_q' | 'review'>('timer');

  // 1. 25 分钟专注块倒计时
  const [secondsLeft, setSecondsLeft] = useState(FOCUS_DURATION_SEC);
  const [running, setRunning] = useState(false);
  const [focusDoneCount, setFocusDoneCount] = useState(
    () => loadLearningProgress(projectId).focusBlocksCompleted,
  );

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          const updated = incrementFocusBlock(projectId);
          setFocusDoneCount(updated.focusBlocksCompleted);
          return FOCUS_DURATION_SEC;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [running, projectId]);

  // 2. 卡住先写 3 个问题前置引导
  const [stuckQ1, setStuckQ1] = useState('');
  const [stuckQ2, setStuckQ2] = useState('');
  const [stuckQ3, setStuckQ3] = useState('');
  const [stuckNotice, setStuckNotice] = useState<string | null>(null);

  // 3. 每场 15 分钟三问复盘卡
  const [missed, setMissed] = useState('');
  const [why, setWhy] = useState('');
  const [nextStep, setNextStep] = useState('');
  const [reflections, setReflections] = useState<ReflectionCardEntry[]>(
    () => loadLearningProgress(projectId).reflections,
  );
  const [reviewSavedNotice, setReviewSavedNotice] = useState<string | null>(null);

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  const handleSaveReflection = () => {
    if (!missed.trim() && !why.trim() && !nextStep.trim()) return;
    const updated = appendReflectionEntry(projectId, {
      station: currentStation,
      missed: missed.trim(),
      why: why.trim(),
      next_step: nextStep.trim(),
    });
    setReflections(updated.reflections);
    setMissed('');
    setWhy('');
    setNextStep('');
    setReviewSavedNotice(
      tr(
        '已保存三问复盘卡，并自动同步至学习进度与项目作品集！',
        '15-min review saved and synced to your learning progress & portfolio!',
      ),
    );
  };

  return (
    <section className="section-card" style={{ padding: '10px 14px' }} data-testid="micro-tools-bar">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="chip">
            <IconSpark size={13} /> {tr('通用能力微工具箱', 'Focus & Reflection Toolkit')}
          </span>
          <span className="xs muted num">
            {tr(`专注块 ${mm}:${ss}（已完成 ${focusDoneCount} 个）`, `Focus ${mm}:${ss} (${focusDoneCount} done)`)}
          </span>
          <span className="xs muted num">
            {tr(`· 复盘卡 ${reflections.length} 条`, `· ${reflections.length} review(s)`)}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => setOpen((v) => !v)}
          data-testid="micro-tools-toggle-btn"
        >
          {open ? tr('收起工具箱', 'Collapse Tools') : tr('展开专注与复盘工具', 'Open Focus & Review Tools')}
        </button>
      </div>

      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--rule)' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={`btn btn-sm ${activeTool === 'timer' ? 'btn-ink' : 'btn-outline'}`}
              onClick={() => setActiveTool('timer')}
              data-testid="micro-tool-tab-timer"
            >
              {tr('25 分钟专注块', '25-Min Focus Timer')}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${activeTool === 'three_q' ? 'btn-ink' : 'btn-outline'}`}
              onClick={() => setActiveTool('three_q')}
              data-testid="micro-tool-tab-stuck"
            >
              {tr('卡住先写 3 个问题', '3 Questions Before Asking')}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${activeTool === 'review' ? 'btn-ink' : 'btn-outline'}`}
              onClick={() => setActiveTool('review')}
              data-testid="micro-tool-tab-review"
            >
              {tr('15 分钟三问复盘卡', '15-Min 3-Question Review')}
            </button>
          </div>

          {activeTool === 'timer' && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: 10, background: 'var(--paper)', borderRadius: 'var(--r-sm)' }}>
              <div>
                <div className="h1 num" data-testid="focus-timer-display">
                  {mm}:{ss}
                </div>
                <div className="xs muted">
                  {tr('25 分钟只推进 1 个可验证小步骤，不切屏、不空想。', 'Spend 25 focused minutes shipping one verifiable micro-step.')}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setRunning((r) => !r)}
                  data-testid="focus-timer-start-btn"
                >
                  {running ? tr('暂停', 'Pause') : tr('开始专注', 'Start Focus')}
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    setRunning(false);
                    setSecondsLeft(FOCUS_DURATION_SEC);
                  }}
                >
                  {tr('重置', 'Reset')}
                </button>
              </div>
            </div>
          )}

          {activeTool === 'three_q' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="three-questions-panel">
              <div className="xs muted">
                {tr('求助前先写出 3 个具体问题，帮自己理清思路，也让导师一针见血帮你拆解：', 'Write 3 concrete questions before asking for help to sharpen your thinking:')}
              </div>
              <input
                type="text"
                className="field-input"
                value={stuckQ1}
                onChange={(e) => setStuckQ1(e.target.value)}
                placeholder={tr('问题 1：我具体卡在哪一步 / 哪一个现象？', 'Q1: Exactly which step or observation am I stuck on?')}
                data-testid="stuck-q1-input"
              />
              <input
                type="text"
                className="field-input"
                value={stuckQ2}
                onChange={(e) => setStuckQ2(e.target.value)}
                placeholder={tr('问题 2：我已经试过哪两种办法？结果怎样？', 'Q2: What two approaches have I already tried, and what happened?')}
                data-testid="stuck-q2-input"
              />
              <input
                type="text"
                className="field-input"
                value={stuckQ3}
                onChange={(e) => setStuckQ3(e.target.value)}
                placeholder={tr('问题 3：我猜最可能的原因是什么？下一步我想怎么验证？', 'Q3: What is my best hypothesis, and how can I test it next?')}
                data-testid="stuck-q3-input"
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {stuckNotice && <span className="xs" style={{ color: 'var(--evidence-ink)' }}>{stuckNotice}</span>}
                <button
                  type="button"
                  className="btn btn-ink btn-sm"
                  disabled={!stuckQ1.trim() && !stuckQ2.trim() && !stuckQ3.trim()}
                  onClick={() => {
                    const compiled = [
                      tr('【求助前置三问】', '[3 Questions Before Asking]'),
                      stuckQ1.trim() ? `1) ${stuckQ1.trim()}` : '',
                      stuckQ2.trim() ? `2) ${stuckQ2.trim()}` : '',
                      stuckQ3.trim() ? `3) ${stuckQ3.trim()}` : '',
                    ]
                      .filter(Boolean)
                      .join('\n');
                    onSendQuestionsToMentor?.(compiled);
                    setStuckNotice(tr('已整理并填入导师提问框！', 'Compiled and sent to Mentor input!'));
                  }}
                  data-testid="send-three-q-btn"
                >
                  <IconSend size={14} /> {tr('一键发给导师', 'Send to Mentor')}
                </button>
              </div>
            </div>
          )}

          {activeTool === 'review' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="reflection-card-panel">
              <div className="xs muted">
                {tr('每场结束花 15 分钟回答三个问题，系统会自动记录进学习进度与个人作品集：', 'Spend 15 minutes answering three questions—saved automatically to your progress & portfolio:')}
              </div>
              <input
                type="text"
                className="field-input"
                value={missed}
                onChange={(e) => setMissed(e.target.value)}
                placeholder={tr('1. 哪没做到？（客观写下今天未达预期的地方）', '1. What fell short today? (Objective facts)')}
                data-testid="reflection-missed-input"
              />
              <input
                type="text"
                className="field-input"
                value={why}
                onChange={(e) => setWhy(e.target.value)}
                placeholder={tr('2. 为什么？（区分假设偏差、方法问题还是时间安排）', '2. Why did it happen? (Assumption gap, method, or pacing)')}
                data-testid="reflection-why-input"
              />
              <input
                type="text"
                className="field-input"
                value={nextStep}
                onChange={(e) => setNextStep(e.target.value)}
                placeholder={tr('3. 下一步做什么？（给出 48h 内可执行的具体动作）', '3. Next concrete step within 48 hours?')}
                data-testid="reflection-next-input"
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                {reviewSavedNotice ? (
                  <span className="chip chip-evidence">
                    <IconCheck size={13} /> {reviewSavedNotice}
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!missed.trim() && !why.trim() && !nextStep.trim()}
                  onClick={handleSaveReflection}
                  data-testid="reflection-save-btn"
                >
                  {tr('保存复盘卡到作品集', 'Save Review to Portfolio')}
                </button>
              </div>

              {reflections.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                  {reflections.slice(0, 3).map((r) => (
                    <div key={r.id} style={{ padding: 8, background: 'var(--paper)', borderRadius: 'var(--r-sm)', border: '1px solid var(--rule)' }} className="xs">
                      <div className="muted num">
                        {r.created_at} · {tr(`第 0${r.station} 站`, `Station 0${r.station}`)}
                      </div>
                      {r.missed && <div><strong>{tr('哪没做到：', 'Missed: ')}</strong>{r.missed}</div>}
                      {r.why && <div><strong>{tr('为什么：', 'Why: ')}</strong>{r.why}</div>}
                      {r.next_step && <div><strong>{tr('下一步：', 'Next: ')}</strong>{r.next_step}</div>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
