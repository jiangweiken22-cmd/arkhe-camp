import React, { useEffect, useMemo, useState } from 'react';
import type {
  ContentStatus,
  PreviewDimensionScore,
  PreviewResponse,
  StationNumber,
  Track,
} from '@contracts/tutor-api';
import { getStationConfig, getTrackConfig } from '@/config/tracks';
import {
  buildInitialContentItems,
  getCardsForStationAndTrack,
  getTemplateById,
} from '@/data/contentRegistry';
import {
  buildSeedMentorKids,
  DEMO_ACCOUNTS,
  SEED_CARD_USAGES,
  SEED_EXPLAIN_MESSAGES,
  SEED_HAND_RAISES,
  SEED_PROJECTS,
  SEED_STATION_PROGRESS,
  SEED_SUBMISSIONS,
} from '@/data/seed';
import { checkPocketBaseHealth } from '@/services/pb';
import type {
  CardUsageRecord,
  ContentItemWrapper,
  EvidenceItem,
  ExplainMessage,
  HandRaiseRecord,
  KnowledgeCardData,
  MentorKidRow,
  ProjectRecord,
  StationProgress,
  SubmissionRecord,
  UserAccount,
} from '@/types/domain';
import { AuthModal } from '@/components/AuthModal';
import { IconBrandMark, IconPlus } from '@/components/Icons';
import { MentorDeskPage } from '@/pages/MentorDeskPage';
import { PortfolioPage } from '@/pages/PortfolioPage';
import { WorkbenchPage } from '@/pages/WorkbenchPage';

type AppView = 'workbench' | 'mentor' | 'portfolio';

function readInitialRoute(): { view: AppView; accountId: string } {
  const params = new URLSearchParams(window.location.search);
  const v = params.get('view');
  const view: AppView =
    v === 'mentor' || v === 'portfolio' || v === 'workbench' ? v : 'workbench';
  const accountId = params.get('account') || DEMO_ACCOUNTS[0].id;
  return { view, accountId };
}

export const App: React.FC = () => {
  const initRoute = readInitialRoute();

  const [accounts, setAccounts] = useState<UserAccount[]>(DEMO_ACCOUNTS);
  const [activeAccountId, setActiveAccountId] = useState<string>(initRoute.accountId);
  const [activeView, setActiveView] = useState<AppView>(initRoute.view);
  const [pbOnline, setPbOnline] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [newProjectVision, setNewProjectVision] = useState('');

  const [projectsByOwner, setProjectsByOwner] =
    useState<Record<string, ProjectRecord>>(SEED_PROJECTS);
  const [progressByProject] =
    useState<Record<string, StationProgress[]>>(SEED_STATION_PROGRESS);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>(SEED_SUBMISSIONS);
  const [activeSubmissionByKey, setActiveSubmissionByKey] = useState<Record<string, string>>({});
  const [explainByProject, setExplainByProject] =
    useState<Record<string, ExplainMessage[]>>(SEED_EXPLAIN_MESSAGES);
  const [hintLevelByProject, setHintLevelByProject] = useState<Record<string, 0 | 1 | 2 | 3>>({
    'proj-senior-01': 2,
    'proj-junior-01': 2,
  });
  const [cardUsages, setCardUsages] = useState<CardUsageRecord[]>(SEED_CARD_USAGES);
  const [handRaises, setHandRaises] = useState<HandRaiseRecord[]>(SEED_HAND_RAISES);
  const [mentorKids, setMentorKids] = useState<MentorKidRow[]>(() => buildSeedMentorKids());
  const [contentItems, setContentItems] = useState<ContentItemWrapper[]>(() =>
    buildInitialContentItems(),
  );

  const activeUser = accounts.find((a) => a.id === activeAccountId) ?? accounts[0];
  const kidProfileForWorkspace =
    activeUser.role === 'mentor' ? accounts[0] : activeUser;
  const trackConfig = getTrackConfig(kidProfileForWorkspace.track);

  // 同步 <html data-track="..."> 与令牌密度
  useEffect(() => {
    document.documentElement.setAttribute(
      'data-track',
      activeView === 'mentor' ? 'senior' : trackConfig.layout.typography_scale,
    );
  }, [activeView, trackConfig.layout.typography_scale]);

  useEffect(() => {
    checkPocketBaseHealth().then((st) => setPbOnline(st.online));
  }, []);

  const currentProject: ProjectRecord = projectsByOwner[kidProfileForWorkspace.id] ?? {
    id: `proj-${kidProfileForWorkspace.id}`,
    owner: kidProfileForWorkspace.id,
    title: `${kidProfileForWorkspace.name}的创业项目`,
    vision: '从身边真实小烦恼出发，做出真正帮到人的作品。',
    current_station: 2,
    status: 'active',
    created_at: new Date().toISOString().slice(0, 10),
  };

  const currentProgressList: StationProgress[] =
    progressByProject[currentProject.id] ??
    trackConfig.stations.map((s) => ({
      station: s.station,
      status:
        s.station === 1
          ? 'passed'
          : s.station === currentProject.current_station
            ? 'current'
            : trackConfig.navigation.allow_free_jump
              ? 'available'
              : 'locked',
      elapsed_minutes: s.station === currentProject.current_station ? 20 : 0,
      return_count: 0,
      hint_level_max: 0,
    }));

  const currentStation = currentProject.current_station;
  const stationSubmissions = useMemo(() => {
    const list = submissions
      .filter((s) => s.project_id === currentProject.id && s.station === currentStation)
      .sort((a, b) => a.version - b.version);
    return list;
  }, [submissions, currentProject.id, currentStation]);

  // 确保任意站点都有至少一个可编辑 v1 版本
  useEffect(() => {
    if (stationSubmissions.length > 0) return;
    const stCfg = getStationConfig(trackConfig, currentStation);
    const tpl = getTemplateById(stCfg.template_id);
    const blankContent: Record<string, unknown> = {};
    for (const sec of tpl.sections) {
      if (sec.field_type === 'list' || sec.field_type === 'quote_list') blankContent[sec.id] = [''];
      else if (sec.field_type === 'repeat_group') blankContent[sec.id] = [];
      else blankContent[sec.id] = '';
    }
    const newSub: SubmissionRecord = {
      id: `sub-${currentProject.id}-s${currentStation}-v1`,
      project_id: currentProject.id,
      owner: kidProfileForWorkspace.id,
      station: currentStation,
      version: 1,
      template_id: tpl.id,
      content: blankContent,
      status: 'draft',
      evidence: [],
      feedbacks: [],
    };
    setSubmissions((prev) => [...prev, newSub]);
  }, [stationSubmissions.length, currentProject.id, currentStation, kidProfileForWorkspace.id, trackConfig]);

  const versionKey = `${currentProject.id}:${currentStation}`;
  const activeSubmissionId =
    activeSubmissionByKey[versionKey] &&
    stationSubmissions.some((s) => s.id === activeSubmissionByKey[versionKey])
      ? activeSubmissionByKey[versionKey]
      : stationSubmissions[stationSubmissions.length - 1]?.id ?? '';

  const stationCards = useMemo(
    () => getCardsForStationAndTrack(contentItems, currentStation, kidProfileForWorkspace.track),
    [contentItems, currentStation, kidProfileForWorkspace.track],
  );

  const verifiedCardIds = useMemo(
    () =>
      new Set(
        cardUsages
          .filter((u) => u.project_id === currentProject.id && u.verified_by_kid)
          .map((u) => u.card_id),
      ),
    [cardUsages, currentProject.id],
  );

  const handleSelectStation = (st: StationNumber) => {
    setProjectsByOwner((prev) => ({
      ...prev,
      [kidProfileForWorkspace.id]: { ...currentProject, current_station: st },
    }));
  };

  const handleCreateNewVersion = () => {
    const latest = stationSubmissions[stationSubmissions.length - 1];
    const nextVer = (latest?.version ?? 0) + 1;
    const stCfg = getStationConfig(trackConfig, currentStation);
    const created: SubmissionRecord = {
      id: `sub-${currentProject.id}-s${currentStation}-v${nextVer}-${Date.now()}`,
      project_id: currentProject.id,
      owner: kidProfileForWorkspace.id,
      station: currentStation,
      version: nextVer,
      template_id: latest?.template_id ?? stCfg.template_id,
      content: latest ? JSON.parse(JSON.stringify(latest.content)) : {},
      status: 'draft',
      change_summary: `基于 v${nextVer - 1} 修改迭代`,
      evidence: latest ? latest.evidence.map((e) => ({ ...e })) : [],
      preview_result: null, // 新版本解锁评审预演
      feedbacks: [],
    };
    setSubmissions((prev) => [...prev, created]);
    setActiveSubmissionByKey((prev) => ({ ...prev, [versionKey]: created.id }));
  };

  const handleToggleVerifyCard = (card: KnowledgeCardData) => {
    setCardUsages((prev) => {
      const exists = prev.find(
        (u) => u.project_id === currentProject.id && u.card_id === card.id,
      );
      if (exists) {
        return prev.map((u) =>
          u.id === exists.id ? { ...u, verified_by_kid: !u.verified_by_kid } : u,
        );
      }
      return [
        ...prev,
        {
          id: `cu-${Date.now()}`,
          owner: kidProfileForWorkspace.id,
          project_id: currentProject.id,
          station: currentStation,
          card_id: card.id,
          domain: card.domain,
          verified_by_kid: true,
          verified_at: new Date().toISOString().slice(0, 10),
        },
      ];
    });
  };

  const handleRaiseHand = (note: string) => {
    const hr: HandRaiseRecord = {
      id: `hr-${Date.now()}`,
      owner: kidProfileForWorkspace.id,
      kid_name: kidProfileForWorkspace.name,
      project_id: currentProject.id,
      project_title: currentProject.title,
      station: currentStation,
      reason: `第 0${currentStation} 站主动举手求助`,
      note,
      status: 'open',
      created_at: '刚刚',
    };
    setHandRaises((prev) => [hr, ...prev]);
    setMentorKids((prev) =>
      prev.map((k) =>
        k.kid_id === kidProfileForWorkspace.id
          ? { ...k, hand_raised: true, hand_raise_reason: note }
          : k,
      ),
    );
  };

  const handleChangeTrack = (kidId: string, nextTrack: Track) => {
    setAccounts((prev) =>
      prev.map((a) => (a.id === kidId ? { ...a, track: nextTrack } : a)),
    );
    setMentorKids((prev) =>
      prev.map((k) => (k.kid_id === kidId ? { ...k, track: nextTrack } : k)),
    );
  };

  const handleCreateNewProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectTitle.trim()) return;
    const projId = `proj-${Date.now()}`;
    const nextProj: ProjectRecord = {
      id: projId,
      owner: kidProfileForWorkspace.id,
      title: newProjectTitle.trim(),
      vision: newProjectVision.trim() || '用真实访谈和动手验证，做出真正有用的作品。',
      current_station: 1,
      status: 'active',
      created_at: new Date().toISOString().slice(0, 10),
    };
    setProjectsByOwner((prev) => ({ ...prev, [kidProfileForWorkspace.id]: nextProj }));
    setNewProjectTitle('');
    setNewProjectVision('');
    setNewProjectModalOpen(false);
    setActiveView('workbench');
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* 全局顶部导航栏 */}
      <header className="topbar">
        <div className="topbar-brand">
          <IconBrandMark size={22} />
          <span>源点少年</span>
          <span className="chip">{pbOnline ? 'PocketBase 在线' : '离线演示模式'}</span>
        </div>

        <nav className="topbar-nav" aria-label="主视图切换">
          <button
            type="button"
            className={`nav-pill ${activeView === 'workbench' ? 'is-active' : ''}`}
            onClick={() => setActiveView('workbench')}
            data-testid="nav-workbench"
          >
            工作台
          </button>
          <button
            type="button"
            className={`nav-pill ${activeView === 'mentor' ? 'is-active' : ''}`}
            onClick={() => setActiveView('mentor')}
            data-testid="nav-mentor"
          >
            导师台
          </button>
          <button
            type="button"
            className={`nav-pill ${activeView === 'portfolio' ? 'is-active' : ''}`}
            onClick={() => setActiveView('portfolio')}
            data-testid="nav-portfolio"
          >
            个人创刊号
          </button>
        </nav>

        <div className="topbar-right">
          <select
            className="select-compact"
            value={activeAccountId}
            onChange={(e) => {
              const id = e.target.value;
              setActiveAccountId(id);
              const acc = accounts.find((a) => a.id === id);
              if (acc?.role === 'mentor') setActiveView('mentor');
              else if (activeView === 'mentor') setActiveView('workbench');
            }}
            aria-label="切换演示账号"
            data-testid="account-switcher"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}（
                {acc.role === 'mentor' ? '真人导师' : getTrackConfig(acc.track).label}）
              </option>
            ))}
          </select>

          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setNewProjectModalOpen(true)}
            data-testid="new-project-btn"
          >
            <IconPlus size={15} />
            新项目
          </button>

          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setAuthModalOpen(true)}
            data-testid="open-auth-btn"
          >
            登录/注册
          </button>
        </div>
      </header>

      {/* 主页面路由 */}
      {activeView === 'workbench' && (
        <WorkbenchPage
          project={currentProject}
          trackConfig={trackConfig}
          progressList={currentProgressList}
          currentStation={currentStation}
          submissions={stationSubmissions}
          activeSubmissionId={activeSubmissionId}
          cards={stationCards}
          verifiedCardIds={verifiedCardIds}
          explainMessages={explainByProject[currentProject.id] ?? []}
          hintLevel={hintLevelByProject[currentProject.id] ?? 0}
          handRaised={handRaises.some(
            (h) => h.owner === kidProfileForWorkspace.id && h.status !== 'resolved',
          )}
          onSelectStation={handleSelectStation}
          onSelectVersion={(subId) =>
            setActiveSubmissionByKey((prev) => ({ ...prev, [versionKey]: subId }))
          }
          onUpdateContent={(subId, content) =>
            setSubmissions((prev) =>
              prev.map((s) => (s.id === subId ? { ...s, content } : s)),
            )
          }
          onAddEvidence={(subId, ev: EvidenceItem) =>
            setSubmissions((prev) =>
              prev.map((s) =>
                s.id === subId ? { ...s, evidence: [...s.evidence, ev] } : s,
              ),
            )
          }
          onCreateNewVersion={handleCreateNewVersion}
          onSubmitVersion={(subId) => {
            setSubmissions((prev) =>
              prev.map((s) =>
                s.id === subId
                  ? {
                      ...s,
                      status: 'submitted',
                      submitted_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
                    }
                  : s,
              ),
            );
            setMentorKids((prev) =>
              prev.map((k) =>
                k.kid_id === kidProfileForWorkspace.id
                  ? { ...k, pending_submissions: k.pending_submissions + 1 }
                  : k,
              ),
            );
          }}
          onSavePreview={(subId, preview: PreviewResponse) =>
            setSubmissions((prev) =>
              prev.map((s) => (s.id === subId ? { ...s, preview_result: preview } : s)),
            )
          }
          onAppendExplain={(msg) =>
            setExplainByProject((prev) => ({
              ...prev,
              [currentProject.id]: [...(prev[currentProject.id] ?? []), msg],
            }))
          }
          onUpdateExplainText={(msgId, text, cardIds) =>
            setExplainByProject((prev) => ({
              ...prev,
              [currentProject.id]: (prev[currentProject.id] ?? []).map((m) =>
                m.id === msgId ? { ...m, text, card_ids: cardIds ?? m.card_ids } : m,
              ),
            }))
          }
          onHintLevelChange={(lvl) =>
            setHintLevelByProject((prev) => ({ ...prev, [currentProject.id]: lvl }))
          }
          onToggleVerifyCard={handleToggleVerifyCard}
          onRaiseHand={handleRaiseHand}
          onUpgradeTrack={() => handleChangeTrack(kidProfileForWorkspace.id, 'senior')}
        />
      )}

      {activeView === 'mentor' && (
        <MentorDeskPage
          mentorId="mentor-zhou"
          mentorName="周老师"
          kids={mentorKids}
          handRaises={handRaises}
          contentItems={contentItems}
          onClaimKid={(kidId) =>
            setMentorKids((prev) =>
              prev.map((k) =>
                k.kid_id === kidId
                  ? { ...k, claimed_by: 'mentor-zhou', claimed_by_name: '周老师' }
                  : k,
              ),
            )
          }
          onReleaseKid={(kidId) =>
            setMentorKids((prev) =>
              prev.map((k) =>
                k.kid_id === kidId ? { ...k, claimed_by: null, claimed_by_name: null } : k,
              ),
            )
          }
          onGradeSubmission={(
            kidId,
            decision,
            feedbackText,
            dimensions: PreviewDimensionScore[],
            total,
          ) => {
            setMentorKids((prev) =>
              prev.map((k) => {
                if (k.kid_id !== kidId) return k;
                const nextSub: SubmissionRecord = {
                  ...k.latest_submission,
                  status: decision === 'pass' ? 'passed' : 'returned',
                  mentor_score: {
                    id: `ms-${Date.now()}`,
                    submission_id: k.latest_submission.id,
                    scorer_type: 'human_mentor',
                    scorer_name: '周老师',
                    rubric_id: `rubric-s${k.current_station}-${k.track}`,
                    dimensions,
                    total,
                    missing_evidence_list: [],
                    created_at: new Date().toISOString().slice(0, 10),
                  },
                  feedbacks: [
                    {
                      id: `fb-${Date.now()}`,
                      submission_id: k.latest_submission.id,
                      author_name: '周老师',
                      decision,
                      body: feedbackText,
                      created_at: '刚刚',
                    },
                    ...k.latest_submission.feedbacks,
                  ],
                };
                return {
                  ...k,
                  pending_submissions: Math.max(0, k.pending_submissions - 1),
                  return_count: decision === 'return' ? k.return_count + 1 : k.return_count,
                  latest_submission: nextSub,
                };
              }),
            );
          }}
          onSendMentorMessage={(kidId, body, meetingUrl) =>
            setMentorKids((prev) =>
              prev.map((k) =>
                k.kid_id === kidId
                  ? {
                      ...k,
                      mentor_messages: [
                        ...k.mentor_messages,
                        {
                          id: `mm-${Date.now()}`,
                          owner: kidId,
                          project_id: k.project_id,
                          sender_name: '周老师',
                          sender_role: 'mentor',
                          body,
                          meeting_url: meetingUrl,
                          created_at: '刚刚',
                        },
                      ],
                    }
                  : k,
              ),
            )
          }
          onChangeKidTrack={handleChangeTrack}
          onUpdateContentStatus={(id, status: ContentStatus, reviewNote) =>
            setContentItems((prev) =>
              prev.map((item) =>
                item.id === id
                  ? { ...item, status, review_note: reviewNote, reviewed_by: '周老师' }
                  : item,
              ),
            )
          }
        />
      )}

      {activeView === 'portfolio' && (
        <PortfolioPage
          user={kidProfileForWorkspace}
          project={currentProject}
          trackConfig={trackConfig}
          progressList={currentProgressList}
          submissions={submissions.filter((s) => s.project_id === currentProject.id)}
          cardUsages={cardUsages.filter((u) => u.project_id === currentProject.id)}
        />
      )}

      {/* 登录/注册弹窗 */}
      {authModalOpen && (
        <AuthModal
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={(u) => {
            setAccounts((prev) =>
              prev.some((x) => x.id === u.id) ? prev : [...prev, u],
            );
            setActiveAccountId(u.id);
            setActiveView(u.role === 'mentor' ? 'mentor' : 'workbench');
          }}
        />
      )}

      {/* 新建项目弹窗 */}
      {newProjectModalOpen && (
        <div className="modal-backdrop" onClick={() => setNewProjectModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h2 className="h2">新建创业项目</h2>
            <form onSubmit={handleCreateNewProject} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="xs muted">项目名称</span>
                <input
                  type="text"
                  className="field-input"
                  value={newProjectTitle}
                  onChange={(e) => setNewProjectTitle(e.target.value)}
                  placeholder="比如：课间静音自习提醒牌"
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="xs muted">一句话愿景</span>
                <input
                  type="text"
                  className="field-input"
                  value={newProjectVision}
                  onChange={(e) => setNewProjectVision(e.target.value)}
                  placeholder="让……能够……"
                />
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setNewProjectModalOpen(false)}
                >
                  取消
                </button>
                <button type="submit" className="btn btn-primary btn-sm">
                  创建并从第 01 站开始
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
