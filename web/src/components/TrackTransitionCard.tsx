import React, { useState } from 'react';
import { useI18n } from '@/i18n';
import { loadLearningProgress, updateTransitionChecks } from '@/utils/dualCore';
import { IconCheck, IconSpark } from '@/components/Icons';

export interface TrackTransitionCardProps {
  projectId: string;
  autoCompletedProject?: boolean;
  onUpgradeToTrackB: () => void;
}

export const TrackTransitionCard: React.FC<TrackTransitionCardProps> = ({
  projectId,
  autoCompletedProject = false,
  onUpgradeToTrackB,
}) => {
  const { tr } = useI18n();
  const [checks, setChecks] = useState(() => {
    const lp = loadLearningProgress(projectId).transitionChecks;
    return {
      completed_one_project: lp.completed_one_project || autoCompletedProject,
      two_min_walkthrough: lp.two_min_walkthrough,
      three_weeks_streak: lp.three_weeks_streak,
    };
  });

  const toggle = (key: keyof typeof checks) => {
    const next = { ...checks, [key]: !checks[key] };
    setChecks(next);
    updateTransitionChecks(projectId, next);
  };

  const count = Object.values(checks).filter(Boolean).length;
  const ready = count === 3;

  return (
    <section className="section-card" style={{ background: 'var(--paper)' }} data-testid="track-transition-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <span className="chip chip-ai-core">
            <IconSpark size={13} /> {tr('A 轨 → B 轨转轨三项达标自检卡', 'Track A → Track B Readiness Checklist')}
          </span>
          <h3 className="h3" style={{ marginTop: 4 }}>
            {tr('满足以下 3 项即可平滑升级至 B 轨独立开发', 'Check all 3 milestones to graduate smoothly into Track B Builder')}
          </h3>
        </div>
        <span className={`chip num ${ready ? 'chip-evidence' : ''}`} data-testid="transition-progress-pill">
          {count} / 3 {tr('已达标', 'Ready')}
        </span>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={checks.completed_one_project}
            onChange={() => toggle('completed_one_project')}
            data-testid="transition-check-project"
          />
          <span>
            {tr('1. 独立完成至少 1 个完整作品（包含真实访谈与可试用原型）', '1. Independently completed 1 full project (real interviews + testable prototype)')}
          </span>
        </label>
        <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={checks.two_min_walkthrough}
            onChange={() => toggle('two_min_walkthrough')}
            data-testid="transition-check-walkthrough"
          />
          <span>
            {tr('2. 无代写完成 2 分钟项目说明（能清楚讲出问题、证据与改动理由）', '2. Delivered a 2-minute walkthrough without ghostwriting (problem, evidence, iteration)')}
          </span>
        </label>
        <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
          <input
            type="checkbox"
            checked={checks.three_weeks_streak}
            onChange={() => toggle('three_weeks_streak')}
            data-testid="transition-check-streak"
          />
          <span>
            {tr('3. 连续 3 周按节奏完成任务打卡与 15 分钟三问复盘', '3. Completed 3 consecutive weeks of milestone tasks & 15-min reviews')}
          </span>
        </label>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="button"
          className={`btn btn-sm ${ready ? 'btn-primary' : 'btn-outline'}`}
          disabled={!ready}
          onClick={onUpgradeToTrackB}
          data-testid="transition-upgrade-btn"
        >
          <IconCheck size={14} />
          {ready
            ? tr('已达标 · 立即进入 B 轨工作室', 'Ready · Upgrade to Track B Studio')
            : tr('勾选全部 3 项解锁一键升级', 'Check all 3 items to unlock upgrade')}
        </button>
      </div>
    </section>
  );
};
