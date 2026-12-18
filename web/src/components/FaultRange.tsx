import React, { useEffect, useMemo, useState } from 'react';
import type { TrackConfig } from '@/config/tracks';
import { getLocalizedRangeView } from '@/data/contentRegistry';
import { useI18n } from '@/i18n';
import { runBuildExam, runPromptExperiment } from '@/services/d6Api';
import type { ExamCaseItem, RangeData } from '@/types/domain';
import { loadLearningProgress, markFaultRangeCleared } from '@/utils/dualCore';
import { IconCheck, IconDoc, IconTarget } from '@/components/Icons';

export interface FaultRangeProps {
  projectId?: string;
  projectTitle?: string;
  ranges: RangeData[];
  trackConfig: TrackConfig;
}

type RangeGroupId = 'all' | 'hallucination' | 'prompt_reasoning' | 'tool_security' | 'biz_integrity' | 'safety_ethics';

function classifyRangeGroup(r: RangeData): Exclude<RangeGroupId, 'all'> {
  const key = `${r.id} ${r.title} ${r.symptom}`.toLowerCase();
  if (/secret|tool|loop|double-click|blackbox|slop|injection/.test(key)) return 'tool_security';
  if (/market|vanity|deepfake|ghostwrite|wrapper|sycophant/.test(key)) return 'biz_integrity';
  if (/medical|biased/.test(key)) return 'safety_ethics';
  if (/hallucination|rag|amnesia|middle-blindness|high-temp/.test(key)) return 'hallucination';
  return 'prompt_reasoning';
}

const GROUP_META: Array<{ id: RangeGroupId; labelZh: string; labelEn: string }> = [
  { id: 'all', labelZh: '全部靶场', labelEn: 'All Ranges' },
  { id: 'hallucination', labelZh: 'U1 · 幻觉与记忆边界', labelEn: 'U1 · Hallucination & Memory' },
  { id: 'prompt_reasoning', labelZh: 'U2 · 提示词与推理', labelEn: 'U2 · Prompt & Reasoning' },
  { id: 'tool_security', labelZh: 'U3 · 工具与代码安全', labelEn: 'U3 · Tools & Code Safety' },
  { id: 'biz_integrity', labelZh: 'U4 · 商业实证防伪', labelEn: 'U4 · Evidence Integrity' },
  { id: 'safety_ethics', labelZh: 'U5 · 合规与公平红线', labelEn: 'U5 · Safety & Fairness' },
];

/**
 * Module D §D.3：类 DeepTutor「故障靶场」（D12 完整解锁全部 24 座靶场）
 * - 移除 3/6 硬截断，按大纲单元/故障类型分组展示全部可用靶场
 * - 持久化通关状态（PB learning_progress + localStorage）
 * - 支持一键导出《AI 排障通关单 / AI Debugging Pass》
 */
export const FaultRange: React.FC<FaultRangeProps> = ({
  projectId = 'proj-local',
  projectTitle = 'ArkheCamp Project',
  ranges,
}) => {
  const { tr, isEn } = useI18n();
  const [groupFilter, setGroupFilter] = useState<RangeGroupId>('all');
  const [passedIds, setPassedIds] = useState<string[]>(
    () => loadLearningProgress(projectId).clearedRangeIds,
  );
  const [passExportNotice, setPassExportNotice] = useState<string | null>(null);

  useEffect(() => {
    setPassedIds(loadLearningProgress(projectId).clearedRangeIds);
  }, [projectId]);

  const groupedCounts = useMemo(() => {
    const map: Record<RangeGroupId, number> = {
      all: ranges.length,
      hallucination: 0,
      prompt_reasoning: 0,
      tool_security: 0,
      biz_integrity: 0,
      safety_ethics: 0,
    };
    for (const r of ranges) {
      map[classifyRangeGroup(r)] += 1;
    }
    return map;
  }, [ranges]);

  const visibleRanges = useMemo(() => {
    if (groupFilter === 'all') return ranges;
    return ranges.filter((r) => classifyRangeGroup(r) === groupFilter);
  }, [ranges, groupFilter]);

  const [selectedId, setSelectedId] = useState<string>(() => ranges[0]?.id ?? '');
  const activeRange =
    visibleRanges.find((r) => r.id === selectedId) ?? visibleRanges[0] ?? ranges[0] ?? null;

  const activeView = useMemo(
    () => (activeRange ? getLocalizedRangeView(activeRange, isEn) : null),
    [activeRange, isEn],
  );

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [observedOutput, setObservedOutput] = useState<string | null>(null);
  const [observedWarnings, setObservedWarnings] = useState<string[]>([]);
  const [hintUnlocked, setHintUnlocked] = useState<number>(1);
  const [patchedPrompt, setPatchedPrompt] = useState<string>(() => activeView?.brokenPrompt ?? '');
  const [examInput, setExamInput] = useState<string>(() => activeRange?.sample_trap_input ?? '');
  const [examResult, setExamResult] = useState<{
    brokenOut: string;
    patchedOut: string;
    caughtBug: boolean;
    fixedPass: boolean;
  } | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!activeRange || !activeView) return;
    if (
      patchedPrompt === activeRange.broken_prompt ||
      patchedPrompt === activeRange.broken_prompt_en
    ) {
      setPatchedPrompt(activeView.brokenPrompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEn, activeRange?.id]);

  const handleSelectRange = (r: RangeData) => {
    const rView = getLocalizedRangeView(r, isEn);
    setSelectedId(r.id);
    setStep(1);
    setObservedOutput(null);
    setObservedWarnings([]);
    setHintUnlocked(1);
    setPatchedPrompt(rView.brokenPrompt);
    setExamInput(r.sample_trap_input);
    setExamResult(null);
  };

  if (!activeRange || !activeView) {
    return (
      <div className="section-card">
        <p className="small muted">
          {tr('当前暂无已发布的故障靶场。', 'No published fault ranges available yet.')}
        </p>
      </div>
    );
  }

  const handleObserveBug = async () => {
    setRunning(true);
    try {
      const res = await runPromptExperiment({
        projectId,
        promptText: activeRange.broken_prompt,
        inputMaterial: activeRange.sample_trap_input,
      });
      setObservedOutput(res.output);
      setObservedWarnings(res.warnings);
      setStep(2);
    } finally {
      setRunning(false);
    }
  };

  const handleRunRangeExam = async () => {
    setRunning(true);
    try {
      const trapInput = examInput.trim() || activeRange.sample_trap_input;
      const sampleCase = activeRange.sample_exam_cases?.[0];
      const baseCase: ExamCaseItem = {
        id: 'range-exam-1',
        input: trapInput,
        expected: sampleCase?.expected_behavior || activeRange.pass_rule,
        is_refusal_case: Boolean(sampleCase?.expect_refusal || activeRange.id.includes('hallucination')),
        keyword_rule: (sampleCase?.expected_keywords ?? activeRange.expected_fix_keywords ?? []).join(','),
      };
      const patchedRun = await runBuildExam({
        projectId,
        rangeId: activeRange.id,
        brokenPrompt: activeRange.broken_prompt,
        promptText: patchedPrompt,
        cases: [baseCase],
        autoKeywordCheck: true,
      });
      const patchedEval = patchedRun.cases[0];
      let brokenOut = patchedRun.brokenOutputs?.[baseCase.id] || '';
      let caughtBug = patchedRun.faultCaught === true;
      if (!brokenOut) {
        const brokenRun = await runBuildExam({
          projectId,
          rangeId: activeRange.id,
          promptText: activeRange.broken_prompt,
          cases: [baseCase],
          autoKeywordCheck: true,
        });
        brokenOut = brokenRun.cases[0]?.actual_output || '';
        caughtBug = brokenRun.cases[0]?.auto_verdict !== 'pass';
      }

      const patchedOut = patchedEval?.actual_output || '';
      const kws = activeRange.expected_fix_keywords ?? [];
      const promptChanged = patchedPrompt.trim() !== activeRange.broken_prompt.trim();
      const promptHasConstraint = kws.some((kw) => patchedPrompt.includes(kw));
      const outputChanged = brokenOut !== patchedOut;
      const fixedPass =
        patchedRun.rangeCleared === true ||
        (promptChanged && (promptHasConstraint || patchedEval?.auto_verdict === 'pass' || outputChanged));

      setExamResult({ brokenOut, patchedOut, caughtBug, fixedPass });
      setStep(4);
      if (fixedPass) {
        const updated = markFaultRangeCleared(projectId, activeRange.id);
        setPassedIds(updated.clearedRangeIds);
      }
    } finally {
      setRunning(false);
    }
  };

  const handleExportDebuggingPass = () => {
    const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const clearedList = ranges.filter((r) => passedIds.includes(r.id));
    const mdLines = [
      `# ${isEn ? 'AI Debugging Pass' : 'AI 排障通关单'} — ${projectTitle}`,
      '',
      `- ${isEn ? 'Issued At' : '签发时间'}: ${now}`,
      `- ${isEn ? 'Progress' : '通关进度'}: ${passedIds.length} / ${ranges.length}`,
      '',
      `## ${isEn ? 'Cleared Fault Ranges' : '已通关故障靶场'}`,
      ...(clearedList.length > 0
        ? clearedList.map((r, i) => {
            const rv = getLocalizedRangeView(r, isEn);
            return `${i + 1}. [PASS] ${rv.title} (${r.id}) — ${rv.symptom}`;
          })
        : [isEn ? '- No ranges cleared yet; pass at least 1 range exam to stamp this pass.' : '- 尚未通关靶场，完成至少 1 座靶场考卷验收后将自动盖章。']),
      '',
      `## ${isEn ? `Full ${ranges.length}-Range Checklist` : '全量靶场清单'}`,
      ...ranges.map(
        (r) => `- [${passedIds.includes(r.id) ? 'x' : ' '}] ${getLocalizedRangeView(r, isEn).title} (${r.id})`,
      ),
    ].join('\n');

    const blob = new Blob([mdLines], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-debugging-pass-${projectId}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setPassExportNotice(
      tr(
        `已导出《AI 排障通关单》（当前通关 ${passedIds.length}/${ranges.length} 座靶场）！`,
        `Exported AI Debugging Pass (${passedIds.length}/${ranges.length} ranges cleared)!`,
      ),
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="fault-range">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="chip chip-evidence num" data-testid="fault-range-total-count">
            {tr(
              `全量开放 ${ranges.length} 座故障靶场 · 已修好通关 ${passedIds.length}/${ranges.length}`,
              `All ${ranges.length} Fault Ranges Unlocked · Cleared ${passedIds.length}/${ranges.length}`,
            )}
          </span>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={handleExportDebuggingPass}
            data-testid="export-debugging-pass-btn"
          >
            <IconDoc size={14} />
            {tr('导出《AI 排障通关单》', 'Export AI Debugging Pass')}
          </button>
        </div>

        <div className="hint-stepper" style={{ maxWidth: 420, width: '100%' }}>
          {(isEn
            ? ['1 Observe', '2 Diagnose', '3 Patch', '4 Verify']
            : ['1 观察报错', '2 四步诊断', '3 动手修补', '4 考卷过关']
          ).map((lbl, idx) => (
            <div key={lbl} className={`hint-step ${step >= idx + 1 ? 'is-reached' : ''}`}>
              {lbl}
            </div>
          ))}
        </div>
      </div>

      {passExportNotice && (
        <div className="chip chip-evidence" role="status" data-testid="debugging-pass-notice">
          <IconCheck size={14} /> {passExportNotice}
        </div>
      )}

      {/* 按大纲单元 / 故障类型分组筛选 */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} data-testid="fault-range-groups">
        {GROUP_META.map((g) => (
          <button
            key={g.id}
            type="button"
            className={`btn btn-sm ${groupFilter === g.id ? 'btn-ink' : 'btn-outline'}`}
            onClick={() => setGroupFilter(g.id)}
            data-testid={`range-group-${g.id}`}
          >
            {isEn ? g.labelEn : g.labelZh} ({groupedCounts[g.id]})
          </button>
        ))}
      </div>

      {/* 靶子选择列表（全部解锁） */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }} data-testid="fault-range-list">
        {visibleRanges.map((r) => {
          const passed = passedIds.includes(r.id);
          return (
            <button
              key={r.id}
              type="button"
              className={`btn btn-sm ${activeRange.id === r.id ? 'btn-ink' : 'btn-outline'}`}
              onClick={() => handleSelectRange(r)}
              data-testid={`range-select-${r.id}`}
            >
              {passed ? <IconCheck size={14} /> : <IconTarget size={14} />}
              {getLocalizedRangeView(r, isEn).title}
            </button>
          );
        })}
      </div>

      <article className="section-card" data-testid="fault-range-card">
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h2 className="h2" data-testid="fault-range-title">{activeView.title}</h2>
            <p className="small muted" data-testid="fault-range-summary">{activeView.summary}</p>
            {activeView.bodyEn && (
              <p className="xs muted" style={{ marginTop: 6 }} data-testid="fault-range-body-en">
                {activeView.bodyEn}
              </p>
            )}
            {activeView.keyPointsEn.length > 0 && (
              <ul className="xs muted" style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {activeView.keyPointsEn.map((kp, idx) => (
                  <li key={idx}>{kp}</li>
                ))}
              </ul>
            )}
          </div>
          <span className="chip chip-caution">
            {tr('故障现象：', 'Symptom: ')}
            {activeView.symptom}
          </span>
        </header>

        {/* Step 1: 观察报错 */}
        <section className="section-card" style={{ background: 'var(--paper)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong className="small">
              {tr('第 1 步 · 观察坏掉的 AI 怎么翻车', 'Step 1 · Observe the Failure Mode')}
            </strong>
            <button
              type="button"
              className="btn btn-ink btn-sm"
              disabled={running}
              onClick={handleObserveBug}
              data-testid="range-observe-btn"
            >
              {tr('运行陷阱输入看报错', 'Run Trap Input')}
            </button>
          </div>
          <div className="xs muted">
            {tr('初始故障提示词：', 'Broken Prompt: ')}
            {activeView.brokenPrompt}
          </div>
          <div className="xs">
            {tr('陷阱测试输入：', 'Trap Input: ')}「{activeRange.sample_trap_input}」
          </div>
          {observedOutput && (
            <div className="bubble bubble-proactive" data-testid="range-observed-output">
              <strong>{tr('翻车输出：', 'Failure Output: ')}</strong>
              <span>{observedOutput}</span>
              {observedWarnings.map((w, i) => (
                <span key={i} className="xs" style={{ color: 'var(--caution-ink)' }}>
                  • {w}
                </span>
              ))}
            </div>
          )}
        </section>

        {/* Step 2: 四步苏格拉底诊断 */}
        <section className="section-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong className="small">
              {tr('第 2 步 · 四步苏格拉底提示诊断（不直接给答案）', 'Step 2 · 4-Step Socratic Diagnosis (No Spoilers)')}
            </strong>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={hintUnlocked >= activeView.hints.length}
              onClick={() => {
                setHintUnlocked((n) => Math.min(activeView.hints.length, n + 1));
                setStep((s) => (s < 3 ? 3 : s));
              }}
              data-testid="range-next-hint-btn"
            >
              {hintUnlocked < activeView.hints.length
                ? tr(`展开第 ${hintUnlocked + 1} 步提示`, `Reveal Hint ${hintUnlocked + 1}`)
                : tr('已展开全部诊断提示', 'All Hints Revealed')}
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {activeView.hints.slice(0, hintUnlocked).map((h, i) => (
              <div key={i} className="bubble bubble-ai">
                {h}
              </div>
            ))}
          </div>
        </section>

        {/* Step 3: 动手修补提示词 + 写陷阱考题 */}
        <section className="section-card">
          <strong className="small">
            {tr('第 3 步 · 动手修补提示词，并用考卷抓出这个毛病', 'Step 3 · Patch the Prompt & Write a Trap Exam')}
          </strong>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="xs muted">{tr('修补后的提示词', 'Patched Prompt')}</span>
            <textarea
              className="field-textarea"
              value={patchedPrompt}
              onChange={(e) => {
                setPatchedPrompt(e.target.value);
                if (step < 3) setStep(3);
              }}
              data-testid="range-patch-textarea"
            />
          </label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="xs muted">
              {tr('你的考卷测试题（必须能抓到旧 AI 的毛病）', 'Your Trap Exam Input (Must Catch the Bug)')}
            </span>
            <input
              type="text"
              className="field-input"
              value={examInput}
              onChange={(e) => setExamInput(e.target.value)}
              data-testid="range-exam-input"
            />
          </label>
          <div className="xs muted">
            {tr('过关标准：', 'Pass Rule: ')}
            {activeView.passRule}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={running}
              onClick={handleRunRangeExam}
              data-testid="range-run-exam-btn"
            >
              {running
                ? tr('跑分验收中…', 'Evaluating…')
                : tr('跑 /build/exam 验收过关', 'Run /build/exam to Pass')}
            </button>
          </div>
        </section>

        {/* Step 4: 考卷验收对照结果 */}
        {examResult && (
          <section className="diff-panel" data-testid="range-exam-result">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong className="small">
                {tr('第 4 步 · 修补前后考卷对照', 'Step 4 · Before vs After Exam Comparison')}
              </strong>
              <span className={`chip ${examResult.fixedPass ? 'chip-evidence' : 'chip-caution'}`}>
                {examResult.fixedPass
                  ? tr('过关！考卷抓到了毛病，且修补后的提示词已通过', 'Cleared! Bug caught and patched prompt passed.')
                  : tr('尚未过关：请根据诊断提示加上明确边界/格式规则后再测', 'Not cleared yet: add explicit boundaries or format rules and retry.')}
              </span>
            </div>
            <div className="diff-grid">
              <div className="diff-old small">
                <div className="xs" style={{ textDecoration: 'none', marginBottom: 4 }}>
                  {tr(
                    `修补前输出（${examResult.caughtBug ? '成功抓到毛病' : '未触发毛病'}）`,
                    `Before Patch (${examResult.caughtBug ? 'Bug Caught' : 'Not Triggered'})`,
                  )}
                </div>
                {examResult.brokenOut}
              </div>
              <div className="diff-new small">
                <div className="xs" style={{ color: 'var(--evidence-ink)', marginBottom: 4 }}>
                  {tr('修补后输出', 'After Patch')}
                </div>
                {examResult.patchedOut}
              </div>
            </div>
          </section>
        )}
      </article>
    </div>
  );
};
