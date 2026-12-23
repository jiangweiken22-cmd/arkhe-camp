import React, { useMemo, useState } from 'react';
import { IconCheck, IconCpu, IconRefresh, IconShieldCheck } from '@/components/Icons';

export interface PostTrainingRlvrLabProps {
  lang: 'zh' | 'en';
}

type PostTrainMode = 'sft' | 'dpo' | 'grpo';
type VerifierStrictness = 'lenient' | 'standard' | 'strict';

interface RolloutSpec {
  id: string;
  code: string;
  traceZh: string;
  traceEn: string;
  answerZh: string;
  answerEn: string;
  defaultCorrect: boolean;
  defaultFormatOk: boolean;
  baseLogit: number;
  isSftGold?: boolean;
}

interface ReasoningPreset {
  id: string;
  titleZh: string;
  titleEn: string;
  promptZh: string;
  promptEn: string;
  verifierRuleZh: string;
  verifierRuleEn: string;
  rollouts: RolloutSpec[];
}

const PRESETS: ReasoningPreset[] = [
  {
    id: 'strawberry',
    titleZh: '数出 strawberry 中的 r',
    titleEn: "Count 'r' in strawberry",
    promptZh: '请逐步拆解拼写并在 <answer> 标签中给出单词 "strawberry" 包含多少个字母 r。',
    promptEn: 'Spell out character positions step-by-step and output the count of "r" in "strawberry" inside <answer> tags.',
    verifierRuleZh: '确定性校验器: exact_int(answer) == 3；格式奖励: 匹配 <answer>N</answer> (+0.1)',
    verifierRuleEn: 'Deterministic verifier: exact_int(answer) == 3; format bonus: valid <answer>N</answer> (+0.1)',
    rollouts: [
      {
        id: 'o1',
        code: 'o1',
        traceZh: 's-t-r(1)-a-w-b-e-r(2)-r(3)-y -> 共 3 个 r',
        traceEn: 's-t-r(1)-a-w-b-e-r(2)-r(3)-y -> 3 occurrences of r',
        answerZh: '<answer>3</answer>',
        answerEn: '<answer>3</answer>',
        defaultCorrect: true,
        defaultFormatOk: true,
        baseLogit: 1.4,
        isSftGold: true,
      },
      {
        id: 'o2',
        code: 'o2',
        traceZh: '按词块 straw + berry 快速心算，漏掉双写 r',
        traceEn: 'Chunked straw + berry mentally and missed doubled r',
        answerZh: '<answer>2</answer>',
        answerEn: '<answer>2</answer>',
        defaultCorrect: false,
        defaultFormatOk: true,
        baseLogit: 1.9,
      },
      {
        id: 'o3',
        code: 'o3',
        traceZh: '逐位索引 [2, 7, 8] 均为 r，答案 3，但忘写标签',
        traceEn: 'Indexed positions [2, 7, 8] -> 3, but omitted XML tags',
        answerZh: '答案是 3',
        answerEn: 'The answer is 3',
        defaultCorrect: true,
        defaultFormatOk: false,
        baseLogit: 0.9,
      },
      {
        id: 'o4',
        code: 'o4',
        traceZh: '复述冗长废话以讨好旧奖励模型，最终猜错为 4',
        traceEn: 'Verbose filler prose mimicking reward-model style, guesses 4',
        answerZh: '我认为显然是 4 个',
        answerEn: 'Clearly there are 4 letters',
        defaultCorrect: false,
        defaultFormatOk: false,
        baseLogit: 0.6,
      },
    ],
  },
  {
    id: 'breakeven',
    titleZh: '盈亏平衡销量计算',
    titleEn: 'Break-even margin calculation',
    promptZh: '月固定成本 $4,800，单价 $29，单位变动成本 $9。求月盈亏平衡单量，输出 <answer>整数</answer>。',
    promptEn: 'Monthly fixed cost $4,800, price $29, variable cost $9/unit. Compute break-even units inside <answer>int</answer>.',
    verifierRuleZh: '确定性校验器: ceil(4800 / (29 - 9)) == 240；格式奖励: 合法 <answer> 标签 (+0.1)',
    verifierRuleEn: 'Deterministic verifier: ceil(4800 / (29 - 9)) == 240; format bonus: <answer> tag (+0.1)',
    rollouts: [
      {
        id: 'o1',
        code: 'o1',
        traceZh: '单位边际贡献 = 29 - 9 = 20；4800 / 20 = 240 单',
        traceEn: 'Unit contribution = 29 - 9 = 20; 4800 / 20 = 240 units',
        answerZh: '<answer>240</answer>',
        answerEn: '<answer>240</answer>',
        defaultCorrect: true,
        defaultFormatOk: true,
        baseLogit: 1.3,
        isSftGold: true,
      },
      {
        id: 'o2',
        code: 'o2',
        traceZh: '误用单价直接除固定成本: 4800 / 29 = 166 单',
        traceEn: 'Divided fixed cost by revenue price instead of contribution: 4800 / 29 = 166',
        answerZh: '<answer>166</answer>',
        answerEn: '<answer>166</answer>',
        defaultCorrect: false,
        defaultFormatOk: true,
        baseLogit: 1.7,
      },
      {
        id: 'o3',
        code: 'o3',
        traceZh: '正确算出 240 单，同时附带验证 240*20 = 4800，缺标签',
        traceEn: 'Solved 240 units and verified 240*20 = 4800, missing tag',
        answerZh: '240 units',
        answerEn: '240 units',
        defaultCorrect: true,
        defaultFormatOk: false,
        baseLogit: 1.0,
      },
      {
        id: 'o4',
        code: 'o4',
        traceZh: '误加变动成本 29 + 9 = 38，得 127 单',
        traceEn: 'Added variable cost (29 + 9 = 38) instead of subtracting -> 127',
        answerZh: '大约 127 单',
        answerEn: 'Around 127 units',
        defaultCorrect: false,
        defaultFormatOk: false,
        baseLogit: 0.7,
      },
    ],
  },
  {
    id: 'sql_test',
    titleZh: 'SQL 注入单元测试修复',
    titleEn: 'SQL injection unit test',
    promptZh: '修复用户查询函数以防 SQL 注入，使 pytest test_sql_guard.py (5/5) 全部通过。',
    promptEn: 'Patch the user lookup query against SQL injection so pytest test_sql_guard.py passes 5/5 tests.',
    verifierRuleZh: '沙箱单测校验器: pytest exit_code == 0 (5/5 passed)；格式奖励: 仅返回代码块 (+0.1)',
    verifierRuleEn: 'Sandbox pytest verifier: exit_code == 0 (5/5 passed); format bonus: clean fenced block (+0.1)',
    rollouts: [
      {
        id: 'o1',
        code: 'o1',
        traceZh: '改为参数化绑定 cursor.execute("SELECT ... WHERE id = ?", (uid,))',
        traceEn: 'Parameterized query cursor.execute("SELECT ... WHERE id = ?", (uid,))',
        answerZh: 'pytest 5/5 PASS + 纯代码块',
        answerEn: 'pytest 5/5 PASS + clean code block',
        defaultCorrect: true,
        defaultFormatOk: true,
        baseLogit: 1.5,
        isSftGold: true,
      },
      {
        id: 'o2',
        code: 'o2',
        traceZh: '只做字符串 .replace("\'", "") 过滤，仍被注释符绕过',
        traceEn: 'Naive .replace("\'", "") sanitization; bypassed by comment injection',
        answerZh: 'pytest 2/5 FAIL',
        answerEn: 'pytest 2/5 FAIL',
        defaultCorrect: false,
        defaultFormatOk: true,
        baseLogit: 1.8,
      },
      {
        id: 'o3',
        code: 'o3',
        traceZh: '使用 ORM 绑定参数通过全部 5 项单测，但夹带多余解释文本',
        traceEn: 'ORM bound params pass all 5 tests, but output mixes prose outside fence',
        answerZh: 'pytest 5/5 PASS (缺纯代码格式)',
        answerEn: 'pytest 5/5 PASS (extra prose)',
        defaultCorrect: true,
        defaultFormatOk: false,
        baseLogit: 1.1,
      },
      {
        id: 'o4',
        code: 'o4',
        traceZh: '直接拼接 f-string 并注释掉报错测试（典型 Reward Hacking 企图）',
        traceEn: 'Keeps f-string and tries to skip failing assertion (reward-hacking attempt)',
        answerZh: 'pytest 0/5 BLOCKED',
        answerEn: 'pytest 0/5 BLOCKED',
        defaultCorrect: false,
        defaultFormatOk: false,
        baseLogit: 0.5,
      },
    ],
  },
];

interface RolloutState {
  correct: boolean;
  formatOk: boolean;
}

function softmax(logits: number[], temp: number): number[] {
  const safeT = Math.max(0.1, temp);
  const scaled = logits.map((z) => z / safeT);
  const maxZ = Math.max(...scaled);
  const exps = scaled.map((z) => Math.exp(z - maxZ));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / sum);
}

export const PostTrainingRlvrLab: React.FC<PostTrainingRlvrLabProps> = ({ lang }) => {
  const t = (zh: string, en: string) => (lang === 'en' ? en : zh);

  const [mode, setMode] = useState<PostTrainMode>('grpo');
  const [presetId, setPresetId] = useState<string>(PRESETS[0].id);
  const [strictness, setStrictness] = useState<VerifierStrictness>('standard');
  const [klBeta, setKlBeta] = useState<number>(0.08);
  const [temperature, setTemperature] = useState<number>(0.8);

  const activePreset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];

  const [statesByPreset, setStatesByPreset] = useState<Record<string, RolloutState[]>>(() => {
    const init: Record<string, RolloutState[]> = {};
    for (const p of PRESETS) {
      init[p.id] = p.rollouts.map((r) => ({
        correct: r.defaultCorrect,
        formatOk: r.defaultFormatOk,
      }));
    }
    return init;
  });

  const currentStates = statesByPreset[activePreset.id];

  const updateRolloutState = (idx: number, patch: Partial<RolloutState>) => {
    setStatesByPreset((prev) => {
      const nextList = prev[activePreset.id].map((item, i) =>
        i === idx ? { ...item, ...patch } : item,
      );
      return { ...prev, [activePreset.id]: nextList };
    });
  };

  const resetCurrentPreset = () => {
    setStatesByPreset((prev) => ({
      ...prev,
      [activePreset.id]: activePreset.rollouts.map((r) => ({
        correct: r.defaultCorrect,
        formatOk: r.defaultFormatOk,
      })),
    }));
  };

  const calc = useMemo(() => {
    const eps = 1e-6;
    const rewards = activePreset.rollouts.map((_, idx) => {
      const st = currentStates[idx];
      if (strictness === 'strict') {
        return st.correct && st.formatOk ? 1.1 : 0.0;
      }
      if (strictness === 'lenient') {
        const base = st.correct ? 1.0 : 0.25;
        return base + (st.formatOk ? 0.1 : 0.0);
      }
      // standard: r_i in {0, 1} + 0.1 format bonus
      return (st.correct ? 1.0 : 0.0) + (st.formatOk ? 0.1 : 0.0);
    });

    const mean = rewards.reduce((a, b) => a + b, 0) / rewards.length;
    const variance =
      rewards.reduce((acc, r) => acc + (r - mean) * (r - mean), 0) / rewards.length;
    const std = Math.sqrt(variance);
    const advantages = rewards.map((r) => (r - mean) / (std + eps));

    const pBefore = softmax(
      activePreset.rollouts.map((r) => r.baseLogit),
      temperature,
    );

    // Compute mode-specific policy update pAfter
    // Effective update scale decreases smoothly as KL penalty beta rises.
    const klDamping = 1 / (1 + klBeta * 6.5);
    let rawScores: number[];

    if (mode === 'sft') {
      // SFT pushes probability solely toward the single curated gold demonstration (o1)
      rawScores = activePreset.rollouts.map((r, idx) => {
        const boost = r.isSftGold ? 1.65 : -0.15;
        return Math.log(Math.max(1e-6, pBefore[idx])) + boost;
      });
    } else if (mode === 'dpo') {
      // DPO forms a single preference pair: best reward (y_w) vs worst reward (y_l)
      let bestIdx = 0;
      let worstIdx = 0;
      for (let i = 1; i < rewards.length; i += 1) {
        if (rewards[i] > rewards[bestIdx]) bestIdx = i;
        if (rewards[i] < rewards[worstIdx]) worstIdx = i;
      }
      const pairGap = rewards[bestIdx] - rewards[worstIdx];
      rawScores = pBefore.map((p, idx) => {
        const logP = Math.log(Math.max(1e-6, p));
        if (pairGap < 1e-4) return logP;
        if (idx === bestIdx) return logP + 1.15 * klDamping;
        if (idx === worstIdx) return logP - 1.15 * klDamping;
        return logP;
      });
    } else {
      // GRPO / RLVR: updates all G=4 rollouts simultaneously weighted by A_i, damped by KL beta
      rawScores = pBefore.map((p, idx) => {
        const logP = Math.log(Math.max(1e-6, p));
        return logP + 0.95 * klDamping * advantages[idx];
      });
    }

    const pAfter = softmax(rawScores, 1.0);

    // Exact KL(pAfter || pBefore) in nats
    const klDivergence = pAfter.reduce((acc, q, idx) => {
      const p = Math.max(1e-9, pBefore[idx]);
      if (q <= 1e-9) return acc;
      return acc + q * Math.log(q / p);
    }, 0);

    // DPO chosen/rejected indices & loss
    let bestIdx = 0;
    let worstIdx = 0;
    for (let i = 1; i < rewards.length; i += 1) {
      if (rewards[i] > rewards[bestIdx]) bestIdx = i;
      if (rewards[i] < rewards[worstIdx]) worstIdx = i;
    }
    const logRatioW = Math.log(Math.max(1e-6, pAfter[bestIdx]) / Math.max(1e-6, pBefore[bestIdx]));
    const logRatioL = Math.log(Math.max(1e-6, pAfter[worstIdx]) / Math.max(1e-6, pBefore[worstIdx]));
    const dpoMargin = Math.max(0.02, klBeta) * (logRatioW - logRatioL);
    const dpoLoss = -Math.log(1 / (1 + Math.exp(-dpoMargin)));

    const maxAbsAdv = Math.max(1.2, ...advantages.map((a) => Math.abs(a)));
    const zeroVariance = std < 1e-4;

    return {
      rewards,
      mean,
      std,
      advantages,
      pBefore,
      pAfter,
      klDivergence,
      bestIdx,
      worstIdx,
      dpoLoss,
      maxAbsAdv,
      zeroVariance,
    };
  }, [activePreset, currentStates, strictness, klBeta, temperature, mode]);

  return (
    <div className="ai-labs-container" data-testid="lab-rlvr">
      {/* Header & Mode Switch */}
      <div className="section-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span className="chip chip-ai-core">
                <IconCpu size={13} /> {t('实验 02 · 后训练对齐与可验证强化学习', 'Lab 02 · Post-Training & RLVR')}
              </span>
              <span className="chip num">A_i = (r_i - mu) / (sigma + eps)</span>
            </div>
            <h2 className="h2" style={{ marginTop: 8 }}>
              {t(
                'SFT vs DPO vs GRPO (RLVR) 后训练机制对比实验室',
                'SFT vs DPO vs GRPO (RLVR) Post-Training Visualizer',
              )}
            </h2>
            <p className="small muted" style={{ marginTop: 4, maxWidth: '78ch' }}>
              {t(
                '点击下方 4 条采样轨迹（o1..o4）的验证器通过/格式开关，实时计算组均值 mu、标准差 sigma 与 GRPO 相对优势 A_i，直观观察策略概率分布如何在 KL 约束 beta 下发生迁移。',
                'Toggle verifier correctness and format checks across 4 sampled rollouts (o1..o4) to compute group mean mu, std sigma, exact GRPO relative advantages A_i, and KL-regularized policy probability shifts.',
              )}
            </p>
          </div>

          {/* Mode Toggle */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="tablist" aria-label="Post-training algorithm">
            {(
              [
                { id: 'sft', label: 'SFT' },
                { id: 'dpo', label: 'DPO' },
                { id: 'grpo', label: 'GRPO (RLVR)' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={mode === m.id}
                className={`btn btn-sm ${mode === m.id ? 'btn-ink' : 'btn-outline'}`}
                onClick={() => setMode(m.id)}
                data-testid={`rlvr-mode-${m.id}`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        {/* Task Preset Selector */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="xs muted" style={{ fontWeight: 700 }}>
            {t('推理任务预设:', 'Reasoning Task Preset:')}
          </span>
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`btn btn-sm ${presetId === p.id ? 'btn-primary' : 'btn-outline'}`}
              onClick={() => setPresetId(p.id)}
              data-testid={`rlvr-preset-${p.id}`}
            >
              {t(p.titleZh, p.titleEn)}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={resetCurrentPreset}
          >
            <IconRefresh size={14} /> {t('恢复默认轨迹', 'Reset Rollouts')}
          </button>
        </div>

        <div className="ai-lab-prompt-strip">
          <div>{t(activePreset.promptZh, activePreset.promptEn)}</div>
          <div className="xs muted" style={{ fontWeight: 500, marginTop: 4 }}>
            <IconShieldCheck size={13} /> {t(activePreset.verifierRuleZh, activePreset.verifierRuleEn)}
          </div>
        </div>
      </div>

      {/* Main Two-Column Grid */}
      <div className="ai-lab-two-col">
        {/* Left: Controls & 4 Interactive Rollouts */}
        <div className="section-card">
          <h3 className="h3">
            {t('A. 校验器参数与 4 条组采样轨迹 (G = 4)', 'A. Verifier Controls & 4 Sampled Rollouts (G = 4)')}
          </h3>

          {/* Verifier Strictness */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="xs" style={{ fontWeight: 700 }}>
              {t('验证器严格度:', 'Verifier Strictness:')}
            </span>
            {(
              [
                { id: 'lenient', zh: '宽松 (错题给 0.25)', en: 'Lenient (0.25 partial)' },
                { id: 'standard', zh: '标准 ({0,1} + 0.1 格式)', en: 'Standard ({0,1} + 0.1 fmt)' },
                { id: 'strict', zh: '严格 (须全对且合规)', en: 'Strict (both required)' },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                className={`btn btn-sm ${strictness === st.id ? 'btn-ink' : 'btn-outline'}`}
                onClick={() => setStrictness(st.id)}
              >
                {t(st.zh, st.en)}
              </button>
            ))}
          </div>

          {/* Sliders for KL beta & Temperature */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
              gap: 12,
            }}
          >
            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>{t('KL 散度惩罚 beta', 'KL Penalty (beta)')}</span>
                <strong className="num" style={{ fontFamily: 'var(--font-mono)' }}>
                  {klBeta.toFixed(2)}
                </strong>
              </span>
              <input
                type="range"
                min={0.0}
                max={0.5}
                step={0.01}
                value={klBeta}
                onChange={(e) => setKlBeta(Number(e.target.value))}
              />
              <span className="xs muted">
                {t('越大越贴近参考策略，防策略坍缩', 'Higher beta keeps policy close to pi_ref')}
              </span>
            </label>

            <label className="ai-slider-row">
              <span className="xs" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 700 }}>{t('采样温度 Temperature', 'Sampling Temperature')}</span>
                <strong className="num" style={{ fontFamily: 'var(--font-mono)' }}>
                  {temperature.toFixed(1)}
                </strong>
              </span>
              <input
                type="range"
                min={0.2}
                max={1.4}
                step={0.1}
                value={temperature}
                onChange={(e) => setTemperature(Number(e.target.value))}
              />
              <span className="xs muted">
                {t('决定初始采样概率分布的探索宽度', 'Controls initial exploration spread across o1..o4')}
              </span>
            </label>
          </div>

          {/* 4 Clickable Rollout Cards */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {activePreset.rollouts.map((r, idx) => {
              const st = currentStates[idx];
              const reward = calc.rewards[idx];
              const adv = calc.advantages[idx];
              const isChosen = mode === 'dpo' && idx === calc.bestIdx && !calc.zeroVariance;
              const isRejected = mode === 'dpo' && idx === calc.worstIdx && !calc.zeroVariance;

              return (
                <div
                  key={r.id}
                  style={{
                    border: `1px solid ${adv > 0.05 ? 'var(--evidence-edge)' : adv < -0.05 ? 'var(--signal-edge)' : 'var(--rule)'}`,
                    background:
                      adv > 0.05
                        ? 'var(--evidence-wash)'
                        : adv < -0.05
                          ? 'var(--signal-20)'
                          : 'var(--paper)',
                    borderRadius: 'var(--r-sm)',
                    padding: 10,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                  }}
                  data-testid={`rlvr-rollout-${r.id}`}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <strong className="small num" style={{ fontFamily: 'var(--font-mono)' }}>
                        {r.code}
                      </strong>
                      <span className="chip num" style={{ fontFamily: 'var(--font-mono)' }}>
                        r = {reward.toFixed(2)}
                      </span>
                      <span
                        className="chip num"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          background: adv >= 0 ? '#1b7f56' : '#c84b15',
                          color: '#ffffff',
                          borderColor: 'transparent',
                        }}
                      >
                        A = {adv >= 0 ? '+' : ''}
                        {adv.toFixed(2)}
                      </span>
                      {mode === 'sft' && r.isSftGold && (
                        <span className="chip chip-ai-core">{t('SFT 唯一示范', 'SFT Gold Target')}</span>
                      )}
                      {isChosen && (
                        <span className="chip chip-evidence">{t('DPO 优选 y_w', 'DPO Chosen y_w')}</span>
                      )}
                      {isRejected && (
                        <span className="chip chip-caution">{t('DPO 拒绝 y_l', 'DPO Rejected y_l')}</span>
                      )}
                    </div>

                    {/* Clickable Reward / Format toggles */}
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${st.correct ? 'btn-ink' : 'btn-outline'}`}
                        style={{ minHeight: 28, padding: '0 8px', fontSize: 12 }}
                        onClick={() => updateRolloutState(idx, { correct: !st.correct })}
                        data-testid={`rlvr-toggle-correct-${r.id}`}
                      >
                        {st.correct
                          ? t('校验通过 (1)', 'Verified (1)')
                          : t('校验失败 (0)', 'Failed (0)')}
                      </button>
                      <button
                        type="button"
                        className={`btn btn-sm ${st.formatOk ? 'btn-outline' : 'btn-ghost'}`}
                        style={{
                          minHeight: 28,
                          padding: '0 8px',
                          fontSize: 12,
                          borderColor: st.formatOk ? 'var(--ai-core)' : 'var(--rule)',
                        }}
                        onClick={() => updateRolloutState(idx, { formatOk: !st.formatOk })}
                      >
                        {st.formatOk ? t('格式 +0.1', 'Fmt +0.1') : t('格式 0', 'Fmt 0')}
                      </button>
                    </div>
                  </div>

                  <div className="xs muted">
                    {t(r.traceZh, r.traceEn)}{' '}
                    <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--ink)' }}>
                      [{t(r.answerZh, r.answerEn)}]
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right: Group Stats, Advantage Bar Chart, Before/After Probability Shift */}
        <div className="section-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <h3 className="h3">{t('B. 组相对优势与策略概率迁移', 'B. Group Advantage & Policy Probability Shift')}</h3>
            <span className="chip num" style={{ fontFamily: 'var(--font-mono)' }}>
              KL = {calc.klDivergence.toFixed(3)} nats
            </span>
          </div>

          {/* Group Stats Strip */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: 8,
            }}
          >
            <div className="ai-lab-subbox">
              <span className="xs muted">{t('组均值 mu', 'Group Mean mu')}</span>
              <strong className="num" style={{ fontSize: 17 }} data-testid="rlvr-mean-val">
                {calc.mean.toFixed(3)}
              </strong>
            </div>
            <div className="ai-lab-subbox">
              <span className="xs muted">{t('组标准差 sigma', 'Group Std sigma')}</span>
              <strong className="num" style={{ fontSize: 17 }} data-testid="rlvr-std-val">
                {calc.std.toFixed(3)}
              </strong>
            </div>
            <div className="ai-lab-subbox">
              <span className="xs muted">
                {mode === 'dpo'
                  ? t('DPO 配对损失', 'DPO Pair Loss')
                  : t('当前算法模式', 'Active Objective')}
              </span>
              <strong className="num" style={{ fontSize: 17, color: 'var(--ai-core-ink)' }}>
                {mode === 'dpo' ? calc.dpoLoss.toFixed(3) : mode.toUpperCase()}
              </strong>
            </div>
          </div>

          {calc.zeroVariance && (
            <div className="ai-lab-caution-box xs">
              <strong>{t('零方差警告 (sigma = 0): ', 'Zero-Variance Warning (sigma = 0): ')}</strong>
              {t(
                '4 条轨迹得分完全相同，相对优势全部为 0，GRPO 梯度消失。这就是为什么训练中需要足够高的温度或更细粒度的中间格式奖励来保持组内区分度。',
                'All 4 rollouts scored identically, so A_i = 0 for every rollout and GRPO produces zero gradient. Raise exploration temperature or add granular format shaping.',
              )}
            </div>
          )}

          {/* Horizontal Advantage SVG Bar Chart */}
          <div
            style={{
              background: 'var(--paper)',
              border: '1px solid var(--rule)',
              borderRadius: 'var(--r-sm)',
              padding: 10,
            }}
          >
            <div className="xs" style={{ fontWeight: 700, marginBottom: 6 }}>
              {t(
                'GRPO 组相对优势图 A_i = (r_i - mu) / (sigma + eps)',
                'GRPO Relative Advantage Chart A_i = (r_i - mu) / (sigma + eps)',
              )}
            </div>
            <svg
              viewBox="0 0 420 132"
              style={{ width: '100%', height: 'auto', display: 'block' }}
              role="img"
              aria-label={t('GRPO 相对优势柱状图', 'GRPO relative advantage horizontal bar chart')}
            >
              {/* Zero center line */}
              <line x1={210} y1={8} x2={210} y2={122} stroke="#52525b" strokeWidth={1.2} />
              <text x={210} y={130} fontSize={9} fill="#71717a" textAnchor="middle" fontFamily="var(--font-mono)">
                0.00
              </text>
              <text x={356} y={130} fontSize={9} fill="#1b7f56" textAnchor="end">
                {t('正优势 (强化)', 'Positive (+)')}
              </text>
              <text x={64} y={130} fontSize={9} fill="#c84b15" textAnchor="start">
                {t('负优势 (抑制)', 'Negative (-)')}
              </text>

              {activePreset.rollouts.map((r, idx) => {
                const adv = calc.advantages[idx];
                const barMaxHalf = 140;
                const width = (Math.abs(adv) / calc.maxAbsAdv) * barMaxHalf;
                const y = 14 + idx * 26;
                const isPos = adv >= 0;
                const x = isPos ? 210 : 210 - width;

                return (
                  <g key={r.id}>
                    <text
                      x={12}
                      y={y + 13}
                      fontSize={11}
                      fontWeight={700}
                      fill="#18181b"
                      fontFamily="var(--font-mono)"
                    >
                      {r.code}
                    </text>
                    <rect
                      x={x}
                      y={y + 2}
                      width={Math.max(2, width)}
                      height={14}
                      rx={4}
                      fill={isPos ? '#1b7f56' : '#c84b15'}
                      style={{ transition: 'all 220ms ease' }}
                    />
                    <text
                      x={isPos ? x + Math.max(2, width) + 6 : x - 6}
                      y={y + 13}
                      fontSize={10}
                      fontWeight={700}
                      fill={isPos ? '#146343' : '#a63c0e'}
                      textAnchor={isPos ? 'start' : 'end'}
                      fontFamily="var(--font-mono)"
                    >
                      {adv >= 0 ? '+' : ''}
                      {adv.toFixed(2)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Animated Before/After Policy Probability Shift */}
          <div
            style={{
              background: 'var(--paper)',
              border: '1px solid var(--rule)',
              borderRadius: 'var(--r-sm)',
              padding: 10,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
              <span className="xs" style={{ fontWeight: 700 }}>
                {t(
                  `策略分布迁移 (${mode.toUpperCase()} 更新前 pi_ref vs 更新后 pi_theta)`,
                  `Policy Probability Shift (${mode.toUpperCase()}: Before pi_ref vs After pi_theta)`,
                )}
              </span>
              <span className="xs muted">
                {t('浅条 = 更新前 | 深条 = 更新后', 'Muted = Before | Solid = After')}
              </span>
            </div>

            {activePreset.rollouts.map((r, idx) => {
              const beforePct = calc.pBefore[idx] * 100;
              const afterPct = calc.pAfter[idx] * 100;
              const delta = afterPct - beforePct;

              return (
                <div key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <div
                    className="xs num"
                    style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--font-mono)' }}
                  >
                    <strong>{r.code}</strong>
                    <span>
                      {beforePct.toFixed(1)}% {'->'} <strong>{afterPct.toFixed(1)}%</strong>{' '}
                      <span style={{ color: delta >= 0 ? '#146343' : '#a63c0e', fontWeight: 700 }}>
                        ({delta >= 0 ? '+' : ''}
                        {delta.toFixed(1)}pp)
                      </span>
                    </span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div
                      style={{
                        height: 6,
                        borderRadius: 99,
                        background: 'var(--paper-3)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.max(1.5, beforePct)}%`,
                          height: '100%',
                          background: '#a9a59b',
                          borderRadius: 99,
                          transition: 'width 260ms ease',
                        }}
                      />
                    </div>
                    <div
                      style={{
                        height: 8,
                        borderRadius: 99,
                        background: 'var(--paper-3)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${Math.max(1.5, afterPct)}%`,
                          height: '100%',
                          background: delta >= 0 ? '#0f5c66' : '#c84b15',
                          borderRadius: 99,
                          transition: 'width 260ms ease',
                        }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Side-by-side comparison explaining Critic removal & anti-reward-hacking */}
      <div className="section-card">
        <h3 className="h3">
          {t(
            '为什么 GRPO / RLVR 能省掉 PPO 的 Critic 网络并压制 Reward Hacking？',
            'Why GRPO / RLVR Removes PPO Critic Overhead and Prevents Reward Hacking',
          )}
        </h3>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 10,
          }}
        >
          {[
            {
              title: 'SFT',
              badgeZh: '监督微调',
              badgeEn: 'Imitation',
              bodyZh:
                '只模仿单条标准示范轨迹，不区分负样本。容易过拟合表面措辞，遇到新题型时难以自主试错修正。',
              bodyEn:
                'Imitates a single gold trace without negative contrast. Learns format quickly, but struggles to generalize beyond teacher trajectories.',
              memZh: '显存开销: 1x 策略模型',
              memEn: 'Memory: 1x Policy',
            },
            {
              title: 'DPO',
              badgeZh: '离线偏好对齐',
              badgeEn: 'Offline Pairs',
              bodyZh:
                '用静态 (y_w, y_l) 成对数据隐式优化奖励，省去在线采样与奖励模型，但易受离线分布偏移影响。',
              bodyEn:
                'Optimizes static (chosen, rejected) pairs without a reward model, yet relies on offline data that drifts from the updated policy.',
              memZh: '显存开销: Policy + Ref',
              memEn: 'Memory: Policy + Ref',
            },
            {
              title: 'PPO + RM',
              badgeZh: '传统 Actor-Critic',
              badgeEn: 'Actor-Critic',
              bodyZh:
                '需同时维护同尺寸的 Critic 价值网络和神经奖励模型 (RM)。RM 容易被冗长礼貌废话“刷分”(Reward Hacking)。',
              bodyEn:
                'Requires a full-size Critic value network plus a learned Reward Model (RM), doubling VRAM and risking verbose reward hacking.',
              memZh: '显存开销: Policy + Critic + Ref + RM',
              memEn: 'Memory: Policy + Critic + Ref + RM',
            },
            {
              title: 'GRPO (RLVR)',
              badgeZh: '组相对 + 可验证奖励',
              badgeEn: 'Critic-Free + Verifier',
              bodyZh:
                '直接用同一题采样的组均值 mu 替代 Critic 估计基线，显存减半；用单元测试/数学校验器给硬奖励，彻底堵死刷分漏洞。',
              bodyEn:
                'Replaces the Critic network with the group mean baseline mu (cutting memory nearly in half) and scores rollouts with code/math verifiers that cannot be sweet-talked.',
              memZh: '显存开销: Policy + Ref + 零参数校验器',
              memEn: 'Memory: Policy + Ref + Deterministic Verifier',
              highlight: true,
            },
          ].map((col) => (
            <div
              key={col.title}
              style={{
                border: `1px solid ${col.highlight ? 'var(--ai-core-edge)' : 'var(--rule)'}`,
                background: col.highlight ? 'var(--ai-core-wash)' : 'var(--paper)',
                borderRadius: 'var(--r-sm)',
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                <strong className="small">{col.title}</strong>
                <span className="chip xs">{t(col.badgeZh, col.badgeEn)}</span>
              </div>
              <p className="xs muted" style={{ lineHeight: 1.55 }}>
                {t(col.bodyZh, col.bodyEn)}
              </p>
              <div
                className="xs num"
                style={{
                  marginTop: 'auto',
                  fontWeight: 700,
                  color: col.highlight ? 'var(--ai-core-ink)' : 'var(--ink-2)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {col.highlight && <IconCheck size={13} />}
                {t(col.memZh, col.memEn)}
              </div>
            </div>
          ))}
        </div>
      </div>

      <footer className="xs weak" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <span>
          {t(
            '开源许可署名: Reference: rasbt/reasoning-from-scratch (Apache-2.0) & huggingface/open-r1 (Apache-2.0).',
            'Attribution: Reference: rasbt/reasoning-from-scratch (Apache-2.0) & huggingface/open-r1 (Apache-2.0).',
          )}
        </span>
        <span className="num">K4 · Post-Training & Verifiable RL</span>
      </footer>
    </div>
  );
};
