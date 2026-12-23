import React, { useEffect, useState } from 'react';
import { CURRICULUM_SUMMARY_STATS } from '@/data/curriculumCatalog';
import { SeminarStudioPage } from './SeminarStudioPage';
import { DebateArenaPage, type ArkheOsVetoPayload } from './DebateArenaPage';
import { ArkheSimLab } from './ArkheSimLab';

export type StudioHubTab = 'seminars' | 'debates' | 'arkhesim';

export interface StudiosHubProps {
  lang: 'zh' | 'en';
  initialTab?: StudioHubTab;
  onLaunchClassroom?: (sourceType: string, sourceId: string) => void;
  onSendToArkheOsVeto?: (payload: ArkheOsVetoPayload) => void;
}

export const StudiosHub: React.FC<StudiosHubProps> = ({
  lang,
  initialTab = 'seminars',
  onLaunchClassroom,
  onSendToArkheOsVeto,
}) => {
  const isZh = lang === 'zh';
  const [activeTab, setActiveTab] = useState<StudioHubTab>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const tabs: Array<{
    id: StudioHubTab;
    badgeZh: string;
    badgeEn: string;
    titleZh: string;
    titleEn: string;
    metaZh: string;
    metaEn: string;
  }> = [
    {
      id: 'seminars',
      badgeZh: '讨论课工坊',
      badgeEn: 'Seminar Studio',
      titleZh: '两难研讨 · HBS 案卷 · 论文圆桌',
      titleEn: 'Conundrums · HBS Cases · Paper Club',
      metaZh: `${CURRICULUM_SUMMARY_STATS.seminarsTotal} 份案卷`,
      metaEn: `${CURRICULUM_SUMMARY_STATS.seminarsTotal} Assets`,
    },
    {
      id: 'debates',
      badgeZh: '结构化辩论场',
      badgeEn: 'Debate Arena',
      titleZh: '五大赛制 · 钢人化反转 · 红蓝军 IC',
      titleEn: '5 Formats · Steelman · Red-Team IC',
      metaZh: `${CURRICULUM_SUMMARY_STATS.debateMotionsCount} 辩题 · ${CURRICULUM_SUMMARY_STATS.fallacyYellowCardsCount} 黄牌`,
      metaEn: `${CURRICULUM_SUMMARY_STATS.debateMotionsCount} Motions · ${CURRICULUM_SUMMARY_STATS.fallacyYellowCardsCount} Cards`,
    },
    {
      id: 'arkhesim',
      badgeZh: 'ArkheSim 实验室',
      badgeEn: 'ArkheSim Lab',
      titleZh: '4 款复杂系统隐藏规则博弈微模拟',
      titleEn: '4 Playable Complex-Systems Micro-Sims',
      metaZh: `${CURRICULUM_SUMMARY_STATS.arkheSimScenariosCount} 款 MIT 模拟`,
      metaEn: `${CURRICULUM_SUMMARY_STATS.arkheSimScenariosCount} MIT Sims`,
    },
  ];

  return (
    <div className="ark-hub-shell" data-testid="studios-hub">
      <style>{HUB_STYLES}</style>

      <nav className="ark-hub-nav" aria-label={isZh ? '三大互动工坊切换' : 'Interactive Studios'}>
        <div className="ark-hub-brand">
          <span className="ark-hub-kicker">
            {isZh ? 'ArkheCamp 互动思辨与博弈工坊' : 'ArkheCamp Signature Studios'}
          </span>
          <p>
            {isZh
              ? '把高密度讨论课、结构化辩论对抗与复杂系统微模拟整合在同一工作台。'
              : 'Seminar roundtables, structured adversarial debates, and playable complex-systems simulations in one workspace.'}
          </p>
        </div>

        <div className="ark-hub-tabs" role="tablist">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`studios-tab-${tab.id}`}
                className={`ark-hub-tab ${active ? 'is-active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <div className="ark-hub-tab-top">
                  <span className="ark-hub-tab-badge">
                    {isZh ? tab.badgeZh : tab.badgeEn}
                  </span>
                  <span className="ark-hub-tab-meta num">
                    {isZh ? tab.metaZh : tab.metaEn}
                  </span>
                </div>
                <strong>{isZh ? tab.titleZh : tab.titleEn}</strong>
              </button>
            );
          })}
        </div>
      </nav>

      <div className="ark-hub-body">
        {activeTab === 'seminars' && (
          <SeminarStudioPage lang={lang} onLaunchClassroom={onLaunchClassroom} />
        )}
        {activeTab === 'debates' && (
          <DebateArenaPage
            lang={lang}
            onLaunchClassroom={onLaunchClassroom}
            onSendToArkheOsVeto={onSendToArkheOsVeto}
          />
        )}
        {activeTab === 'arkhesim' && (
          <ArkheSimLab lang={lang} onLaunchClassroom={onLaunchClassroom} />
        )}
      </div>
    </div>
  );
};

const HUB_STYLES = `
.ark-hub-shell {
  width: 100%;
  max-width: 1280px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
  color: var(--ink, #18181b);
}
.ark-hub-nav {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 20px;
  background: var(--paper-2, #f3efe8);
  border: 1px solid var(--rule, #e6e0d5);
  border-radius: 16px;
}
.ark-hub-brand {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 12px;
  flex-wrap: wrap;
}
.ark-hub-kicker {
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.03em;
  color: var(--ink, #18181b);
}
.ark-hub-brand p {
  font-size: 13px;
  color: var(--ink-2, #52525b);
}
.ark-hub-tabs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.ark-hub-tab {
  text-align: left;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--paper, #faf8f5);
  color: var(--ink-2, #52525b);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 5px;
  transition: border-color 140ms ease, background-color 140ms ease, box-shadow 140ms ease;
}
.ark-hub-tab:hover {
  background: var(--surface, #ffffff);
  border-color: var(--rule-2, #cdc5b7);
}
.ark-hub-tab.is-active {
  background: var(--surface, #ffffff);
  color: var(--ink, #18181b);
  border-color: var(--signal, #c84b15);
  box-shadow: 0 2px 10px -4px rgba(200, 75, 21, 0.25), 0 0 0 1px var(--signal, #c84b15);
}
.ark-hub-tab-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
}
.ark-hub-tab-badge {
  font-size: 11px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ai-core, #0f5c66);
}
.ark-hub-tab.is-active .ark-hub-tab-badge {
  color: var(--signal-ink, #a63c0e);
}
.ark-hub-tab-meta {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--paper-2, #f3efe8);
  color: var(--ink-2, #52525b);
}
.ark-hub-tab strong {
  font-size: 14px;
  font-weight: 800;
  line-height: 1.35;
}
.ark-hub-body {
  min-width: 0;
}
@media (max-width: 820px) {
  .ark-hub-tabs {
    grid-template-columns: 1fr;
  }
}
`;

export default StudiosHub;
