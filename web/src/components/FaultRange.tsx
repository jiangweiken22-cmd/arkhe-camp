import React, { useMemo, useState } from 'react';
import type { TrackConfig } from '@/config/tracks';
import { runBuildExam, runPromptExperiment } from '@/services/d6Api';
import type { ExamCaseItem, RangeData } from '@/types/domain';
import { IconCheck, IconTarget } from '@/components/Icons';

export interface FaultRangeProps {
  projectId?: string;
  ranges: RangeData[];
  trackConfig: TrackConfig;
}

/**
 * Module D §D.3：类 DeepTutor「故障靶场」
 * 闭环：1.观察报错 → 2.四步苏格拉底提示诊断 → 3.动手修补 → 4.跑 /build/exam 考卷过关
 */
export const FaultRange: React.FC<FaultRangeProps> = ({ projectId, ranges, trackConfig }) => {
  const visibleRanges = useMemo(
    () => ranges.slice(0, trackConfig.d6_build_bench.range_limit),
    [ranges, trackConfig.d6_build_bench.range_limit],
  );
  const [selectedId, setSelectedId] = useState<string>(() => visibleRanges[0]?.id ?? '');
  const activeRange =
    visibleRanges.find((r) => r.id === selectedId) ?? visibleRanges[0] ?? null;

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [observedOutput, setObservedOutput] = useState<string | null>(null);
  const [observedWarnings, setObservedWarnings] = useState<string[]>([]);
  const [hintUnlocked, setHintUnlocked] = useState<number>(1);
  const [patchedPrompt, setPatchedPrompt] = useState<string>(() => activeRange?.broken_prompt ?? '');
  const [examInput, setExamInput] = useState<string>(() => activeRange?.sample_trap_input ?? '');
  const [examResult, setExamResult] = useState<{
    brokenOut: string;
    patchedOut: string;
    caughtBug: boolean;
    fixedPass: boolean;
  } | null>(null);
  const [running, setRunning] = useState(false);
  const [passedIds, setPassedIds] = useState<string[]>([]);

  const handleSelectRange = (r: RangeData) => {
    setSelectedId(r.id);
    setStep(1);
    setObservedOutput(null);
    setObservedWarnings([]);
    setHintUnlocked(1);
    setPatchedPrompt(r.broken_prompt);
    setExamInput(r.sample_trap_input);
    setExamResult(null);
  };

  if (!activeRange) {
    return (
      <div className="section-card">
        <p className="small muted">当前档位暂无已发布的故障靶场。</p>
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
      if (fixedPass && !passedIds.includes(activeRange.id)) {
        setPassedIds((prev) => [...prev, activeRange.id]);
      }
    } finally {
      setRunning(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }} data-testid="fault-range">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div className="xs muted">
          已开放 {visibleRanges.length} 个坏掉的 AI 靶子 · 已修好通关 {passedIds.length}/{visibleRanges.length}
        </div>
        <div className="hint-stepper" style={{ maxWidth: 420, width: '100%' }}>
          {['1 观察报错', '2 四步诊断', '3 动手修补', '4 考卷过关'].map((lbl, idx) => (
            <div key={lbl} className={`hint-step ${step >= idx + 1 ? 'is-reached' : ''}`}>
              {lbl}
            </div>
          ))}
        </div>
      </div>

      {/* 靶子选择列表 */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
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
              {r.title}
            </button>
          );
        })}
      </div>

      <article className="section-card" data-testid="fault-range-card">
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h2 className="h2">{activeRange.title}</h2>
            <p className="small muted">{activeRange.summary}</p>
          </div>
          <span className="chip chip-caution">故障现象：{activeRange.symptom}</span>
        </header>

        {/* Step 1: 观察报错 */}
        <section className="section-card" style={{ background: 'var(--paper)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong className="small">第 1 步 · 观察坏掉的 AI 怎么翻车</strong>
            <button
              type="button"
              className="btn btn-ink btn-sm"
              disabled={running}
              onClick={handleObserveBug}
              data-testid="range-observe-btn"
            >
              运行陷阱输入看报错
            </button>
          </div>
          <div className="xs muted">初始故障提示词：{activeRange.broken_prompt}</div>
          <div className="xs">陷阱测试输入：「{activeRange.sample_trap_input}」</div>
          {observedOutput && (
            <div className="bubble bubble-proactive" data-testid="range-observed-output">
              <strong>翻车输出：</strong>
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
            <strong className="small">第 2 步 · 四步苏格拉底提示诊断（不直接给答案）</strong>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              disabled={hintUnlocked >= activeRange.hints.length}
              onClick={() => {
                setHintUnlocked((n) => Math.min(activeRange.hints.length, n + 1));
                setStep((s) => (s < 3 ? 3 : s));
              }}
              data-testid="range-next-hint-btn"
            >
              {hintUnlocked < activeRange.hints.length
                ? `展开第 ${hintUnlocked + 1} 步提示`
                : '已展开全部 4 步诊断提示'}
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {activeRange.hints.slice(0, hintUnlocked).map((h, i) => (
              <div key={i} className="bubble bubble-ai">
                {h}
              </div>
            ))}
          </div>
        </section>

        {/* Step 3: 动手修补提示词 + 写陷阱考题 */}
        <section className="section-card">
          <strong className="small">第 3 步 · 动手修补提示词，并用考卷抓出这个毛病</strong>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="xs muted">修补后的提示词</span>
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
            <span className="xs muted">你的考卷测试题（必须能抓到旧 AI 的毛病）</span>
            <input
              type="text"
              className="field-input"
              value={examInput}
              onChange={(e) => setExamInput(e.target.value)}
              data-testid="range-exam-input"
            />
          </label>
          <div className="xs muted">过关标准：{activeRange.pass_rule}</div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={running}
              onClick={handleRunRangeExam}
              data-testid="range-run-exam-btn"
            >
              {running ? '跑分验收中…' : '跑 /build/exam 验收过关'}
            </button>
          </div>
        </section>

        {/* Step 4: 考卷验收对照结果 */}
        {examResult && (
          <section className="diff-panel" data-testid="range-exam-result">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong className="small">第 4 步 · 修补前后考卷对照</strong>
              <span className={`chip ${examResult.fixedPass ? 'chip-evidence' : 'chip-caution'}`}>
                {examResult.fixedPass
                  ? '过关！考卷抓到了毛病，且修补后的提示词已通过'
                  : '尚未过关：请根据诊断提示加上明确边界/格式规则后再测'}
              </span>
            </div>
            <div className="diff-grid">
              <div className="diff-old small">
                <div className="xs" style={{ textDecoration: 'none', marginBottom: 4 }}>
                  修补前输出（{examResult.caughtBug ? '成功抓到毛病' : '未触发毛病'}）
                </div>
                {examResult.brokenOut}
              </div>
              <div className="diff-new small">
                <div className="xs" style={{ color: 'var(--evidence-ink)', marginBottom: 4 }}>
                  修补后输出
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
