import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import {
  checkPocketBaseHealth,
  claimKidOnPb,
  createEvidenceOnPb,
  createHandRaiseOnPb,
  createProjectOnPb,
  createSubmissionOnPb,
  ensureStationOnPb,
  fetchMentorTakeover,
  gradeSubmissionOnPb,
  isPbAuthenticated,
  loadKidWorkspaceFromPb,
  loadMentorDeskFromPb,
  logoutPocketBase,
  releaseKidOnPb,
  sendMentorMessageOnPb,
  submitSubmissionOnPb,
  updateContentItemStatusOnPb,
  updateKidTrackOnPb,
  updateSubmissionContentOnPb,
  upsertCardUsageOnPb,
} from '@/services/pb';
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
  const [pbLoggedIn, setPbLoggedIn] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [newProjectVision, setNewProjectVision] = useState('');

  const [projectsByOwner, setProjectsByOwner] =
    useState<Record<string, ProjectRecord>>(SEED_PROJECTS);
  const [progressByProject, setProgressByProject] =
    useState<Record<string, StationProgress[]>>(SEED_STATION_PROGRESS);
  const [submissions, setSubmissions] = useState<SubmissionRecord[]>(SEED_SUBMISSIONS);
  const [activeSubmissionByKey, setActiveSubmissionByKey] = useState<Record<string, string>>({});
  const [explainByProject, setExplainByProject] =
    useState<Record<string, ExplainMessage[]>>(SEED_EXPLAIN_MESSAGES);
  const [explainSessionByKey, setExplainSessionByKey] = useState<Record<string, string>>({});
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

  const submissionsRef = useRef(submissions);
  submissionsRef.current = submissions;
  const mentorKidsRef = useRef(mentorKids);
  mentorKidsRef.current = mentorKids;
  const contentItemsRef = useRef(contentItems);
  contentItemsRef.current = contentItems;
  const saveTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const [saveError, setSaveError] = useState<string | null>(null);

  // 有未落库的草稿时，关页/刷新前提醒
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (saveTimersRef.current.size === 0) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  const activeUser = accounts.find((a) => a.id === activeAccountId) ?? accounts[0];
  const kidProfileForWorkspace =
    activeUser.role === 'mentor' || activeUser.role === 'admin' ? accounts[0] : activeUser;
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

  // 离线演示模式下确保任意站点都有至少一个可编辑 v1 版本
  useEffect(() => {
    if (pbLoggedIn) return;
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
  }, [pbLoggedIn, stationSubmissions.length, currentProject.id, currentStation, kidProfileForWorkspace.id, trackConfig]);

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

  const hydrateAfterPbAuth = useCallback(async (u: UserAccount) => {
    setAccounts((prev) => {
      const exists = prev.some((x) => x.id === u.id);
      return exists ? prev.map((x) => (x.id === u.id ? u : x)) : [u, ...prev];
    });
    setActiveAccountId(u.id);
    const liveAuth = isPbAuthenticated();
    setPbLoggedIn(liveAuth);

    if (!liveAuth) {
      setActiveView(u.role === 'mentor' || u.role === 'admin' ? 'mentor' : 'workbench');
      return;
    }

    if (u.role === 'mentor' || u.role === 'admin') {
      const desk = await loadMentorDeskFromPb();
      setMentorKids(desk.kids);
      setHandRaises(desk.handRaises);
      setContentItems(desk.contentItems);
      setActiveView('mentor');
      return;
    }

    const ws = await loadKidWorkspaceFromPb(u);
    setProjectsByOwner((prev) => ({ ...prev, [u.id]: ws.project }));
    setProgressByProject((prev) => ({ ...prev, [ws.project.id]: ws.progressList }));
    setSubmissions(ws.submissions);
    setActiveSubmissionByKey({});
    setExplainByProject((prev) => ({ ...prev, [ws.project.id]: ws.explainMessages }));
    if (ws.explainSessionId) {
      setExplainSessionByKey((prev) => ({
        ...prev,
        [`${ws.project.id}:${ws.project.current_station}`]: ws.explainSessionId!,
      }));
    }
    setHintLevelByProject((prev) => ({ ...prev, [ws.project.id]: ws.hintLevel }));
    setCardUsages(ws.cardUsages);
    setHandRaises(ws.handRaises);
    if (ws.contentItems.length > 0) {
      setContentItems(ws.contentItems);
    }
    setActiveView('workbench');
  }, []);

  const handleSelectStation = (st: StationNumber) => {
    setProjectsByOwner((prev) => ({
      ...prev,
      [kidProfileForWorkspace.id]: { ...currentProject, current_station: st },
    }));
  };

  const handleUpdateContent = (subId: string, content: Record<string, unknown>) => {
    setSubmissions((prev) =>
      prev.map((s) => (s.id === subId ? { ...s, content } : s)),
    );
    if (!isPbAuthenticated()) return;
    const sub = submissionsRef.current.find((s) => s.id === subId);
    if (!sub || sub.status !== 'draft') return;
    const existingTimer = saveTimersRef.current.get(subId);
    if (existingTimer) clearTimeout(existingTimer);
    // ponytail: 只把最近一次草稿备份到 localStorage，尚未做读回恢复与离线队列；导师/孩子真遇到丢稿再加
    try {
      localStorage.setItem(`draft:${subId}`, JSON.stringify(content));
    } catch {
      // 存储满或隐私模式：仍继续尝试远端保存
    }
    const timer = setTimeout(() => {
      updateSubmissionContentOnPb(subId, content)
        .then(() => {
          localStorage.removeItem(`draft:${subId}`);
          setSaveError(null);
        })
        .catch((err: unknown) => {
          console.error('[autosave] 保存草稿失败', subId, err);
          setSaveError('草稿没保存上，已先存在这台设备上。检查网络后再改一下就会重新保存。');
        })
        .finally(() => saveTimersRef.current.delete(subId));
    }, 300);
    saveTimersRef.current.set(subId, timer);
  };

  const handleCreateNewVersion = async () => {
    const latest = stationSubmissions[stationSubmissions.length - 1];
    const nextVer = (latest?.version ?? 0) + 1;
    const stCfg = getStationConfig(trackConfig, currentStation);
    const tpl = getTemplateById(latest?.template_id ?? stCfg.template_id);
    const clonedContent: Record<string, unknown> = latest
      ? JSON.parse(JSON.stringify(latest.content))
      : Object.fromEntries(
          tpl.sections.map((sec) => [
            sec.id,
            sec.field_type === 'list' || sec.field_type === 'quote_list'
              ? ['']
              : sec.field_type === 'repeat_group'
                ? []
                : '',
          ]),
        );

    if (isPbAuthenticated()) {
      const curProgress = currentProgressList.find((p) => p.station === currentStation);
      const pbStationId =
        latest?.pb_station_id ||
        curProgress?.pb_station_id ||
        (await ensureStationOnPb(currentProject.id, currentStation));

      const pbSub = await createSubmissionOnPb({
        owner: kidProfileForWorkspace.id,
        station: pbStationId,
        version: nextVer,
        template_id: latest?.template_id ?? stCfg.template_id,
        template_version: '0.1.0',
        content: clonedContent,
      });
      if (!pbSub) {
        throw new Error('创建新版本失败：未获取到 PocketBase 记录');
      }
      const created: SubmissionRecord = {
        id: String(pbSub.id),
        pb_station_id: pbStationId,
        project_id: currentProject.id,
        owner: kidProfileForWorkspace.id,
        station: currentStation,
        version: nextVer,
        template_id: latest?.template_id ?? stCfg.template_id,
        content: clonedContent,
        status: 'draft',
        change_summary: `基于 v${nextVer - 1} 修改迭代`,
        evidence: [],
        preview_result: null,
        feedbacks: [],
      };
      setSubmissions((prev) => [...prev, created]);
      setActiveSubmissionByKey((prev) => ({ ...prev, [versionKey]: created.id }));
      return;
    }

    const created: SubmissionRecord = {
      id: `sub-${currentProject.id}-s${currentStation}-v${nextVer}-${Date.now()}`,
      project_id: currentProject.id,
      owner: kidProfileForWorkspace.id,
      station: currentStation,
      version: nextVer,
      template_id: latest?.template_id ?? stCfg.template_id,
      content: clonedContent,
      status: 'draft',
      change_summary: `基于 v${nextVer - 1} 修改迭代`,
      evidence: latest ? latest.evidence.map((e) => ({ ...e })) : [],
      preview_result: null,
      feedbacks: [],
    };
    setSubmissions((prev) => [...prev, created]);
    setActiveSubmissionByKey((prev) => ({ ...prev, [versionKey]: created.id }));
  };

  const handleSubmitVersion = async (subId: string) => {
    const pendingTimer = saveTimersRef.current.get(subId);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      saveTimersRef.current.delete(subId);
    }
    const targetSub = submissionsRef.current.find((s) => s.id === subId);
    if (isPbAuthenticated() && targetSub) {
      if (targetSub.status === 'draft') {
        await submitSubmissionOnPb(subId, targetSub.content, targetSub.pb_station_id);
      } else {
        // 如果当前版本已提交过，自动基于最新修改创建新版本并提交
        const latest = stationSubmissions[stationSubmissions.length - 1];
        const nextVer = (latest?.version ?? targetSub.version) + 1;
        const pbStationId =
          targetSub.pb_station_id || (await ensureStationOnPb(currentProject.id, currentStation));
        const pbNew = await createSubmissionOnPb({
          owner: kidProfileForWorkspace.id,
          station: pbStationId,
          version: nextVer,
          template_id: targetSub.template_id,
          template_version: '0.1.0',
          content: targetSub.content,
        });
        if (!pbNew) throw new Error('创建提交版本失败');
        await submitSubmissionOnPb(String(pbNew.id), targetSub.content, pbStationId);
        const created: SubmissionRecord = {
          ...targetSub,
          id: String(pbNew.id),
          pb_station_id: pbStationId,
          version: nextVer,
          status: 'submitted',
          submitted_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
          preview_result: null,
          feedbacks: [],
        };
        setSubmissions((prev) => [...prev, created]);
        setActiveSubmissionByKey((prev) => ({ ...prev, [versionKey]: created.id }));
        return;
      }
    }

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
  };

  const handleAddEvidence = async (subId: string, ev: EvidenceItem) => {
    let savedId = ev.id;
    if (isPbAuthenticated()) {
      const created = await createEvidenceOnPb({
        owner: kidProfileForWorkspace.id,
        submission: subId,
        type: ev.type,
        section: ev.section,
        item: ev.item,
        text: ev.text,
        speaker: ev.speaker,
        url: ev.url && ev.url.startsWith('http') ? ev.url : undefined,
      });
      if (created) savedId = String(created.id);
    }
    setSubmissions((prev) =>
      prev.map((s) =>
        s.id === subId ? { ...s, evidence: [...s.evidence, { ...ev, id: savedId }] } : s,
      ),
    );
  };

  const handleToggleVerifyCard = async (card: KnowledgeCardData) => {
    const exists = cardUsages.find(
      (u) => u.project_id === currentProject.id && u.card_id === card.id,
    );
    const nextVerified = exists ? !exists.verified_by_kid : true;
    let pbId = exists?.id;
    if (isPbAuthenticated()) {
      const rec = await upsertCardUsageOnPb({
        existingId: exists?.id,
        owner: kidProfileForWorkspace.id,
        project: currentProject.id,
        station: currentStation,
        card_id: card.id,
        domain: card.domain,
        verified_by_kid: nextVerified,
      });
      if (rec) pbId = String(rec.id);
    }
    setCardUsages((prev) => {
      if (exists) {
        return prev.map((u) =>
          u.id === exists.id ? { ...u, id: pbId || u.id, verified_by_kid: nextVerified } : u,
        );
      }
      return [
        ...prev,
        {
          id: pbId || `cu-${Date.now()}`,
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

  const handleRaiseHand = async (note: string) => {
    let hrId = `hr-${Date.now()}`;
    if (isPbAuthenticated()) {
      const rec = await createHandRaiseOnPb({
        owner: kidProfileForWorkspace.id,
        project: currentProject.id,
        station: currentStation,
        note,
      });
      if (rec) hrId = String(rec.id);
    }
    const hr: HandRaiseRecord = {
      id: hrId,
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

  const handleSelectMentorKid = useCallback(async (kidId: string) => {
    if (!isPbAuthenticated()) return;
    const kid = mentorKidsRef.current.find((k) => k.kid_id === kidId);
    if (!kid) return;
    const tk = await fetchMentorTakeover(kid.project_id, kid.track);
    setMentorKids((prev) =>
      prev.map((k) =>
        k.kid_id === kidId
          ? {
              ...k,
              latest_submission: tk.latest_submission ?? k.latest_submission,
              ai_conversation: tk.ai_conversation,
              mentor_messages: tk.mentor_messages,
              open_hand_raise_ids: tk.open_hand_raise_ids,
              claimed_hand_raise_ids: tk.claimed_hand_raise_ids,
              takeover_loaded: true,
              takeover_ms: tk.loaded_ms,
            }
          : k,
      ),
    );
  }, []);

  const handleClaimKid = async (kidId: string) => {
    const mentorId = activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.id : 'mentor-zhou';
    const mentorName = activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.name : '周老师';

    if (isPbAuthenticated()) {
      const kid = mentorKidsRef.current.find((k) => k.kid_id === kidId);
      if (!kid) return;
      const tk = await fetchMentorTakeover(kid.project_id, kid.track);
      const claimRes = await claimKidOnPb(mentorId, {
        latestSubmissionId: tk.latest_submission?.id,
        latestSubmissionStatus: tk.latest_submission?.status,
        openHandRaiseIds: tk.open_hand_raise_ids,
      });
      setMentorKids((prev) =>
        prev.map((k) =>
          k.kid_id === kidId
            ? {
                ...k,
                latest_submission: tk.latest_submission
                  ? {
                      ...tk.latest_submission,
                      claimed_by: claimRes.claimedSubmission ? mentorId : tk.latest_submission.claimed_by,
                      claimed_by_name: claimRes.claimedSubmission ? mentorName : tk.latest_submission.claimed_by_name,
                    }
                  : k.latest_submission,
                ai_conversation: tk.ai_conversation,
                mentor_messages: tk.mentor_messages,
                open_hand_raise_ids: [],
                claimed_hand_raise_ids: [
                  ...(tk.claimed_hand_raise_ids || []),
                  ...claimRes.claimedHandRaiseIds,
                ],
                claimed_by: mentorId,
                claimed_by_name: mentorName,
                takeover_loaded: true,
                takeover_ms: tk.loaded_ms,
              }
            : k,
        ),
      );
      return;
    }

    setMentorKids((prev) =>
      prev.map((k) =>
        k.kid_id === kidId
          ? { ...k, claimed_by: mentorId, claimed_by_name: mentorName }
          : k,
      ),
    );
  };

  const handleReleaseKid = async (kidId: string) => {
    if (isPbAuthenticated()) {
      const kid = mentorKidsRef.current.find((k) => k.kid_id === kidId);
      if (kid) {
        await releaseKidOnPb({
          latestSubmissionId: kid.latest_submission.id,
          latestSubmissionStatus: kid.latest_submission.status,
          claimedHandRaiseIds: kid.claimed_hand_raise_ids,
        });
      }
    }
    setMentorKids((prev) =>
      prev.map((k) =>
        k.kid_id === kidId
          ? {
              ...k,
              claimed_by: null,
              claimed_by_name: null,
              open_hand_raise_ids: [
                ...(k.open_hand_raise_ids || []),
                ...(k.claimed_hand_raise_ids || []),
              ],
              claimed_hand_raise_ids: [],
            }
          : k,
      ),
    );
  };

  const handleChangeTrack = async (kidId: string, nextTrack: Track) => {
    if (isPbAuthenticated() && (activeUser.role === 'mentor' || activeUser.role === 'admin')) {
      await updateKidTrackOnPb(kidId, nextTrack);
    }
    setAccounts((prev) =>
      prev.map((a) => (a.id === kidId ? { ...a, track: nextTrack } : a)),
    );
    setMentorKids((prev) =>
      prev.map((k) => (k.kid_id === kidId ? { ...k, track: nextTrack } : k)),
    );
  };

  const handleGradeSubmission = async (
    kidId: string,
    decision: 'pass' | 'return',
    feedbackText: string,
    dimensions: PreviewDimensionScore[],
    total: number,
  ) => {
    const mentorId = activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.id : 'mentor-zhou';
    const mentorName = activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.name : '周老师';
    const kid = mentorKidsRef.current.find((k) => k.kid_id === kidId);
    if (isPbAuthenticated() && kid?.latest_submission.id) {
      await gradeSubmissionOnPb({
        submissionId: kid.latest_submission.id,
        submissionStatus: kid.latest_submission.status,
        mentorId,
        rubricId: `rubric-s${kid.current_station}-${kid.track}`,
        decision,
        feedbackText,
        dimensions,
        total,
      });
    }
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
            scorer_name: mentorName,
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
              author_name: mentorName,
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
  };

  const handleSendMentorMessage = async (kidId: string, body: string, meetingUrl?: string) => {
    const mentorId = activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.id : 'mentor-zhou';
    const mentorName = activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.name : '周老师';
    const kid = mentorKidsRef.current.find((k) => k.kid_id === kidId);
    if (isPbAuthenticated() && kid) {
      await sendMentorMessageOnPb({
        owner: kidId,
        project: kid.project_id,
        sender: mentorId,
        body,
        meeting_url: meetingUrl,
      });
    }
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
                  sender_name: mentorName,
                  sender_role: 'mentor',
                  body,
                  meeting_url: meetingUrl,
                  created_at: '刚刚',
                },
              ],
            }
          : k,
      ),
    );
  };

  const handleUpdateContentStatus = async (
    id: string,
    status: ContentStatus,
    reviewNote?: string,
  ) => {
    const target = contentItemsRef.current.find((item) => item.id === id);
    if (isPbAuthenticated() && target?.pb_id) {
      await updateContentItemStatusOnPb(target.pb_id, status, reviewNote);
    }
    const reviewer = activeUser.name || '周老师';
    setContentItems((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, status, review_note: reviewNote, reviewed_by: reviewer }
          : item,
      ),
    );
  };

  const handleCreateNewProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectTitle.trim()) return;
    let projId = `proj-${Date.now()}`;
    if (isPbAuthenticated() && kidProfileForWorkspace.role === 'kid') {
      const created = await createProjectOnPb(
        kidProfileForWorkspace.id,
        newProjectTitle.trim(),
        kidProfileForWorkspace.track,
      );
      projId = String(created.proj.id);
      const ws = await loadKidWorkspaceFromPb(kidProfileForWorkspace);
      setProjectsByOwner((prev) => ({ ...prev, [kidProfileForWorkspace.id]: ws.project }));
      setProgressByProject((prev) => ({ ...prev, [ws.project.id]: ws.progressList }));
      setSubmissions(ws.submissions);
    } else {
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
    }
    setNewProjectTitle('');
    setNewProjectVision('');
    setNewProjectModalOpen(false);
    setActiveView('workbench');
  };

  const effectiveMentorId =
    activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.id : 'mentor-zhou';
  const effectiveMentorName =
    activeUser.role === 'mentor' || activeUser.role === 'admin' ? activeUser.name : '周老师';

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {saveError && (
        <div className="chip chip-caution" role="alert" data-testid="autosave-error">
          {saveError}
        </div>
      )}
      {/* 全局顶部导航栏 */}
      <header className="topbar">
        <div className="topbar-brand">
          <IconBrandMark size={22} />
          <span>源点少年</span>
          <span className="chip" data-testid="pb-status-chip">
            {pbLoggedIn ? `PocketBase 已登录 · ${activeUser.name}` : pbOnline ? 'PocketBase 在线' : '离线演示模式'}
          </span>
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
              const isDemo = DEMO_ACCOUNTS.some((d) => d.id === id);
              if (isDemo) {
                logoutPocketBase();
                setPbLoggedIn(false);
              }
              setActiveAccountId(id);
              const acc = accounts.find((a) => a.id === id);
              if (acc?.role === 'mentor' || acc?.role === 'admin') setActiveView('mentor');
              else if (activeView === 'mentor') setActiveView('workbench');
            }}
            aria-label="切换演示账号"
            data-testid="account-switcher"
          >
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}（
                {acc.role === 'mentor' || acc.role === 'admin' ? '真人导师' : getTrackConfig(acc.track).label}）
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
          explainSessionId={explainSessionByKey[versionKey]}
          hintLevel={hintLevelByProject[currentProject.id] ?? 0}
          handRaised={handRaises.some(
            (h) => h.owner === kidProfileForWorkspace.id && h.status !== 'resolved',
          )}
          onSelectStation={handleSelectStation}
          onSelectVersion={(subId) =>
            setActiveSubmissionByKey((prev) => ({ ...prev, [versionKey]: subId }))
          }
          onUpdateContent={handleUpdateContent}
          onAddEvidence={handleAddEvidence}
          onCreateNewVersion={handleCreateNewVersion}
          onSubmitVersion={handleSubmitVersion}
          onSavePreview={(subId, preview: PreviewResponse) =>
            setSubmissions((prev) =>
              prev.map((s) => (s.id === subId ? { ...s, preview_result: preview } : s)),
            )
          }
          onExplainSessionId={(sid) =>
            setExplainSessionByKey((prev) => ({ ...prev, [versionKey]: sid }))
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
          mentorId={effectiveMentorId}
          mentorName={effectiveMentorName}
          kids={mentorKids}
          handRaises={handRaises}
          contentItems={contentItems}
          onSelectKid={handleSelectMentorKid}
          onClaimKid={handleClaimKid}
          onReleaseKid={handleReleaseKid}
          onGradeSubmission={handleGradeSubmission}
          onSendMentorMessage={handleSendMentorMessage}
          onChangeKidTrack={handleChangeTrack}
          onUpdateContentStatus={handleUpdateContentStatus}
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
          pbOnline={pbOnline}
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={hydrateAfterPbAuth}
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
