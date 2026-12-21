import React, { Suspense, lazy, useEffect, useState } from 'react';
import { computeStuckScore, type PreviewResponse, type StationNumber } from '@contracts/tutor-api';
import { getStationConfig, type TrackConfig } from '@/config/tracks';
import { useI18n } from '@/i18n';
import { getTemplateById } from '@/data/contentRegistry';
import { TUTOR_API_URL } from '@/services/pb';
import { WarmPaperSkeleton } from '@/components/WarmPaperSkeleton';

const WorkbenchToolsDrawer = lazy(() =>
  import('@/components/WorkbenchToolsDrawer').then((m) => ({ default: m.WorkbenchToolsDrawer })),
);
const SyllabusNavigatorDrawer = lazy(() =>
  import('@/components/SyllabusNavigatorDrawer').then((m) => ({ default: m.SyllabusNavigatorDrawer })),
);
const TrackTransitionCard = lazy(() =>
  import('@/components/TrackTransitionCard').then((m) => ({ default: m.TrackTransitionCard })),
);
const CollabWhiteboardPanel = lazy(() =>
  import('@/components/CollabWhiteboardPanel').then((m) => ({ default: m.CollabWhiteboardPanel })),
);
const CollabRoomDrawer = lazy(() =>
  import('@/components/CollabRoomDrawer').then((m) => ({ default: m.CollabRoomDrawer })),
);
import type {
  BuildBenchZone,
  EvidenceItem,
  EvidenceReceiptRecord,
  ExplainMessage,
  ExplainRetrievedAnchor,
  KnowledgeCardData,
  PanelRunRecord,
  PredictionRecord,
  ProjectRecord,
  RealPersonTwin,
  StationProgress,
  SubmissionRecord,
} from '@/types/domain';
import { IconChat, IconClose, IconCpu, IconDoc, IconMap, IconShieldCheck, IconTool } from '@/components/Icons';
import { MentorPanel, type MentorTab } from '@/components/MentorPanel';
import { MetroMap } from '@/components/MetroMap';
import { WorkCanvas, type WorkSaveStatus } from '@/components/WorkCanvas';
import { isAiCoreCard, STATION_DUAL_CORE_MILESTONES } from '@/utils/dualCore';

export interface WorkbenchPageProps {
  ownerId: string;
  kidName: string;
  userRole?: 'mentor' | 'student' | 'adult';
  initialCollabRoomId?: string | null;
  initialCollabCode?: string | null;
  onSendWhiteboardSketchToBuildBench?: (payload: {
    base64: string;
    dataUrl: string;
    fileName: string;
    roomId: string;
  }) => void;
  project: ProjectRecord;
  trackConfig: TrackConfig;
  progressList: StationProgress[];
  currentStation: StationNumber;
  submissions: SubmissionRecord[];
  allProjectSubmissions: SubmissionRecord[];
  activeSubmissionId: string;
  cards: KnowledgeCardData[];
  verifiedCardIds: Set<string>;
  explainMessages: ExplainMessage[];
  explainSessionId?: string;
  hintLevel: 0 | 1 | 2 | 3;
  handRaised: boolean;
  twins: RealPersonTwin[];
  predictions: PredictionRecord[];
  panelRuns: PanelRunRecord[];
  saveStatus?: WorkSaveStatus;
  saveError?: string | null;
  onRetrySave?: () => void;
  onSelectStation: (station: StationNumber) => void;
  onSelectVersion: (submissionId: string) => void;
  onUpdateContent: (submissionId: string, content: Record<string, unknown>) => void;
  onAddEvidence: (submissionId: string, ev: EvidenceItem) => void | Promise<void>;
  onAttachReceipt: (submissionId: string, evidenceId: string, receipt: EvidenceReceiptRecord) => void;
  onOpenPublicReceipt: (token: string) => void;
  onTwinCreated: (twin: RealPersonTwin) => void;
  onTwinUpdated: (twin: RealPersonTwin) => void;
  onPredictionSaved: (pred: PredictionRecord) => void;
  onPanelRunSaved: (run: PanelRunRecord) => void;
  onOpenBuildBench: (zone: BuildBenchZone, card?: KnowledgeCardData) => void;
  onOpenAiCore?: (
    hall?: 'labs' | 'frontier' | 'curriculum',
    lab?: 'tokenizer' | 'attention' | 'embedding' | 'reasoning',
  ) => void;
  loadedVisionCards?: KnowledgeCardData[];
  onCreateNewVersion: () => void | Promise<void>;
  onSubmitVersion: (submissionId: string) => void | string | undefined | Promise<void | string | undefined>;
  onSavePreview: (submissionId: string, preview: PreviewResponse) => void;
  onExplainSessionId?: (sessionId: string) => void;
  onAppendExplain: (msg: ExplainMessage) => void;
  onUpdateExplainText: (
    msgId: string,
    text: string,
    cardIds?: string[],
    retrievedAnchors?: ExplainRetrievedAnchor[],
  ) => void;
  onHintLevelChange: (lvl: 0 | 1 | 2 | 3) => void;
  onToggleVerifyCard: (card: KnowledgeCardData) => void;
  onRaiseHand: (note: string) => void;
  requestedCardId?: string | null;
  onRequestedCardConsumed?: () => void;
  onUpgradeTrack: () => void;
  onTriggerLoopback?: (station: StationNumber, reason: string) => void;
}

export const WorkbenchPage: React.FC<WorkbenchPageProps> = ({
  ownerId,
  kidName,
  userRole = 'student',
  initialCollabRoomId = null,
  initialCollabCode = null,
  onSendWhiteboardSketchToBuildBench,
  project,
  trackConfig,
  progressList,
  currentStation,
  submissions,
  allProjectSubmissions,
  activeSubmissionId,
  cards,
  verifiedCardIds,
  explainMessages,
  explainSessionId,
  hintLevel,
  handRaised,
  twins,
  predictions,
  panelRuns,
  saveStatus,
  saveError,
  onRetrySave,
  onSelectStation,
  onSelectVersion,
  onUpdateContent,
  onAddEvidence,
  onAttachReceipt,
  onOpenPublicReceipt,
  onTwinCreated,
  onTwinUpdated,
  onPredictionSaved,
  onPanelRunSaved,
  onOpenBuildBench,
  onOpenAiCore,
  loadedVisionCards = [],
  onCreateNewVersion,
  onSubmitVersion,
  onSavePreview,
  onExplainSessionId,
  onAppendExplain,
  onUpdateExplainText,
  onHintLevelChange,
  onToggleVerifyCard,
  onRaiseHand,
  requestedCardId = null,
  onRequestedCardConsumed,
  onUpgradeTrack,
  onTriggerLoopback,
}) => {
  const { tr, isEn } = useI18n();
  const [mobileTab, setMobileTab] = useState<'map' | 'canvas' | 'mentor'>('canvas');
  const [mentorTab, setMentorTab] = useState<MentorTab>('explain');
  const [fullMapOpen, setFullMapOpen] = useState(false);
  const [highlightedSectionId, setHighlightedSectionId] = useState<string | null>(null);
  const [metroViewMode, setMetroViewMode] = useState<'kid' | 'parent'>('kid');
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const [prefillQuestion, setPrefillQuestion] = useState<string | null>(null);
  const [activeCollabRoomId, setActiveCollabRoomId] = useState<string>(() => initialCollabRoomId || project.id);
  const [activeCollabTitle, setActiveCollabTitle] = useState<string>(project.title);
  const [whiteboardOpen, setWhiteboardOpen] = useState(false);
  const [roomDrawerOpen, setRoomDrawerOpen] = useState<boolean>(() => Boolean(initialCollabRoomId || initialCollabCode));
  const [collabOnlineCount, setCollabOnlineCount] = useState<number>(0);

  useEffect(() => {
    if (!initialCollabRoomId) {
      setActiveCollabRoomId(project.id);
      setActiveCollabTitle(project.title);
    }
  }, [project.id, project.title, initialCollabRoomId]);

  useEffect(() => {
    if (!initialCollabCode) return;
    let cancelled = false;
    fetch(`${TUTOR_API_URL}/api/tutor/collab/rooms/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: initialCollabCode.trim().toUpperCase(),
        user_id: ownerId,
        nickname: kidName,
        role: userRole,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { room_id?: string; project_title?: string; online_count?: number } | null) => {
        if (cancelled || !data?.room_id) return;
        setActiveCollabRoomId(data.room_id);
        if (data.project_title) setActiveCollabTitle(data.project_title);
        if (typeof data.online_count === 'number') setCollabOnlineCount(data.online_count);
        setRoomDrawerOpen(true);
      })
      .catch(() => {
        // ignore network hiccup on auto-join
      });
    return () => {
      cancelled = true;
    };
  }, [initialCollabCode, ownerId, kidName, userRole]);

  useEffect(() => {
    let cancelled = false;
    fetch(`${TUTOR_API_URL}/api/tutor/collab/rooms/${encodeURIComponent(activeCollabRoomId)}/state`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { online_count?: number; project_title?: string } | null) => {
        if (cancelled || !data) return;
        if (typeof data.online_count === 'number') setCollabOnlineCount(data.online_count);
        if (data.project_title && activeCollabRoomId !== project.id) {
          setActiveCollabTitle(data.project_title);
        }
      })
      .catch(() => {
        // ignore when tutor offline
      });
    return () => {
      cancelled = true;
    };
  }, [activeCollabRoomId, project.id]);

  const stationCfg = getStationConfig(trackConfig, currentStation);
  const template = getTemplateById(stationCfg.template_id);
  if (!template) {
    return (
      <div className="paper-sheet" style={{ margin: '24px auto', maxWidth: 680 }}>
        正在加载站点模板…
      </div>
    );
  }
  const stationProgress = progressList.find((p) => p.station === currentStation);
  const aiStationCards = cards.filter((c) => isAiCoreCard(c));
  const bizStationCards = cards.filter((c) => !isAiCoreCard(c));
  const aiVerifiedCount = aiStationCards.filter((c) => verifiedCardIds.has(c.id)).length;
  const bizVerifiedCount = bizStationCards.filter((c) => verifiedCardIds.has(c.id)).length;
  const stationMilestones = STATION_DUAL_CORE_MILESTONES[currentStation];

  const collabEntryBarEl = (
    <section
      className="collab-entry-bar"
      aria-label={tr('多人实时协同入口', 'Live Collaboration Controls')}
      data-testid="collab-entry-bar"
    >
      <div className="collab-entry-meta">
        <span className="collab-green-dot" aria-hidden="true" />
        <strong className="small">{tr('小队实时协作', 'Live Team Collaboration')}</strong>
        <span className="xs muted">
          {tr(
            `房间 ${activeCollabRoomId} · 支持多人白板、2–4 人共编与真人语音连麦`,
            `Room ${activeCollabRoomId} · Multi-user whiteboard, 2–4 person team & live voice`,
          )}
        </span>
      </div>
      <div className="collab-entry-actions">
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => setWhiteboardOpen(true)}
          data-testid="open-collab-whiteboard-btn"
        >
          <IconTool size={14} />
          {tr('协同白板', 'Whiteboard')}
        </button>
        <button
          type="button"
          className="btn btn-ink btn-sm"
          onClick={() => setRoomDrawerOpen(true)}
          data-testid="open-collab-room-btn"
        >
          <IconChat size={14} />
          {tr('小队会议', 'Team Room')}
          <span className="collab-online-badge num" data-testid="collab-online-badge">
            <span className="collab-green-dot is-inline" aria-hidden="true" />
            {collabOnlineCount}
          </span>
        </button>
      </div>
    </section>
  );

  const collabModalsEl = (
    <>
      {whiteboardOpen && (
        <Suspense
          fallback={
            <div className="collab-whiteboard-overlay">
              <WarmPaperSkeleton label={tr('正在加载多人实时协同白板…', 'Loading Live Collaborative Whiteboard…')} />
            </div>
          }
        >
          <CollabWhiteboardPanel
            roomId={activeCollabRoomId}
            projectTitle={activeCollabTitle}
            userId={ownerId}
            userName={kidName}
            userRole={userRole}
            onClose={() => setWhiteboardOpen(false)}
            onOnlineCountChange={setCollabOnlineCount}
            onSendSketchToBuildBench={
              onSendWhiteboardSketchToBuildBench
                ? (payload) => {
                    setWhiteboardOpen(false);
                    onSendWhiteboardSketchToBuildBench(payload);
                  }
                : undefined
            }
          />
        </Suspense>
      )}
      {roomDrawerOpen && (
        <Suspense
          fallback={
            <div className="collab-drawer-backdrop">
              <aside className="collab-drawer">
                <WarmPaperSkeleton compact label={tr('正在连接小队讨论室…', 'Connecting Team Room…')} />
              </aside>
            </div>
          }
        >
          <CollabRoomDrawer
            roomId={activeCollabRoomId}
            projectTitle={activeCollabTitle}
            userId={ownerId}
            userName={kidName}
            userRole={userRole}
            initialInviteCode={initialCollabCode}
            onSwitchRoom={(newRoomId, newTitle) => {
              setActiveCollabRoomId(newRoomId);
              if (newTitle) setActiveCollabTitle(newTitle);
            }}
            onOnlineCountChange={setCollabOnlineCount}
            onOpenWhiteboard={() => {
              setRoomDrawerOpen(false);
              setWhiteboardOpen(true);
            }}
            onClose={() => setRoomDrawerOpen(false)}
          />
        </Suspense>
      )}
    </>
  );

  const dualCoreBannerEl = (
    <section
      className="dual-core-station-banner"
      aria-label="本站双核必修并轨看板"
      data-testid="dual-core-station-banner"
    >
      <div className="dual-core-pillar is-ai" data-testid="dual-core-banner-ai">
        <div className="dual-core-pillar-head">
          <span className="chip chip-ai-core">
            <IconCpu size={13} /> {trackConfig.aiCore.bannerAiTitle}
          </span>
          <span className="xs num dual-core-progress-pill" data-testid="dual-core-ai-progress">
            {tr(
              `AI 核心卡已验 ${aiVerifiedCount} / ${aiStationCards.length} 张`,
              `AI Cards ${aiVerifiedCount} / ${aiStationCards.length}`,
            )}
          </span>
        </div>
        <p className="xs muted">{isEn ? stationMilestones.aiActionEn : stationMilestones.aiAction}</p>
        <div className="dual-core-pillar-actions">
          {onOpenAiCore && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onOpenAiCore('labs', currentStation === 1 ? 'tokenizer' : currentStation === 2 ? 'embedding' : currentStation === 5 ? 'reasoning' : 'attention')}
              data-testid="banner-open-ai-labs-btn"
            >
              <IconCpu size={14} />
              {tr('打开 AI 原理实验台', 'Open AI Principles Labs')}
            </button>
          )}
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => onOpenBuildBench(currentStation === 4 ? 'exam' : 'prototype')}
            data-testid="banner-open-vibe-bench-btn"
          >
            <IconTool size={14} />
            {tr('Vibe 造物实操', 'Open Build Bench')}
          </button>
        </div>
      </div>

      <div className="dual-core-pillar is-biz" data-testid="dual-core-banner-biz">
        <div className="dual-core-pillar-head">
          <span className="chip chip-biz-core">
            <IconShieldCheck size={13} /> {trackConfig.aiCore.bannerBizTitle}
          </span>
          <span className="xs num dual-core-progress-pill" data-testid="dual-core-biz-progress">
            {tr(
              `商业核心卡已验 ${bizVerifiedCount} / ${bizStationCards.length} 张`,
              `Biz Cards ${bizVerifiedCount} / ${bizStationCards.length}`,
            )}
          </span>
        </div>
        <p className="xs muted">{isEn ? stationMilestones.bizActionEn : stationMilestones.bizAction}</p>
        <div className="dual-core-pillar-actions">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => {
              setMentorTab('cards');
              setMobileTab('mentor');
            }}
            data-testid="banner-open-biz-cards-btn"
          >
            {tr('查看本站商业核心卡', 'Station Business Cards')}
          </button>
          {currentStation === 1 && onOpenAiCore && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => onOpenAiCore('frontier')}
              data-testid="banner-open-frontier-btn"
            >
              {tr('20 大前沿灵感馆 →', '20 Frontier Domains →')}
            </button>
          )}
        </div>
      </div>
    </section>
  );
  const stuck = computeStuckScore(
    stationProgress?.elapsed_minutes ?? 30,
    stationCfg.expected_minutes,
    hintLevel,
    stationProgress?.return_count ?? 0,
  );
  const showProactiveHint = stuck.level !== 'green';
  const loopActive = progressList.some((p) => p.loopback_active);

  const handleGoDoIt = (targetSectionId: string | undefined, card: KnowledgeCardData) => {
    const fallbackSec = template.sections[0]?.id ?? null;
    const resolved =
      targetSectionId && template.sections.some((s) => s.id === targetSectionId)
        ? targetSectionId
        : card.do_it?.produces.includes('question')
          ? template.sections.find((s) => s.id.includes('question'))?.id ?? fallbackSec
          : fallbackSec;
    setHighlightedSectionId(resolved);
    setMobileTab('canvas');
  };

  const handleOpenConsumerSandbox = () => {
    setSandboxOpen(true);
    setMobileTab('canvas');
    setTimeout(() => {
      document.getElementById('consumer-sandbox-section')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 60);
  };

  const canvasEl = (
    <WorkCanvas
      ownerId={ownerId}
      projectId={project.id}
      projectTitle={project.title}
      projectVision={project.vision}
      kidName={kidName}
      trackConfig={trackConfig}
      template={template}
      submissions={submissions}
      projectSubmissions={allProjectSubmissions}
      activeSubmissionId={activeSubmissionId}
      highlightedSectionId={highlightedSectionId}
      twins={twins}
      panelRuns={panelRuns}
      sandboxOpen={sandboxOpen}
      onToggleSandbox={setSandboxOpen}
      onPanelRunSaved={onPanelRunSaved}
      saveStatus={saveStatus}
      saveError={saveError}
      onRetrySave={onRetrySave}
      onSelectVersion={onSelectVersion}
      onUpdateContent={onUpdateContent}
      onAddEvidence={onAddEvidence}
      onAttachReceipt={onAttachReceipt}
      onOpenPublicReceipt={onOpenPublicReceipt}
      onCreateNewVersion={onCreateNewVersion}
      onSubmitVersion={onSubmitVersion}
      onSavePreview={onSavePreview}
      onUpgradeTrack={onUpgradeTrack}
      onTriggerLoopback={onTriggerLoopback}
      onSelectStation={onSelectStation}
      onOpenAiCore={onOpenAiCore}
      onOpenBuildBench={(zone) => onOpenBuildBench(zone)}
      loadedVisionCards={loadedVisionCards}
    />
  );

  const d12ToolbarsEl = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}>
      <Suspense fallback={<WarmPaperSkeleton compact label={tr('加载微工具条…', 'Loading tools…')} />}>
        <WorkbenchToolsDrawer
          projectId={project.id}
          currentStation={currentStation}
          onSendQuestionsToMentor={(compiled) => {
            setPrefillQuestion(compiled);
            setMentorTab('explain');
            setMobileTab('mentor');
          }}
        />
      </Suspense>
      <Suspense fallback={<WarmPaperSkeleton compact label={tr('加载课程大纲与班期…', 'Loading syllabus…')} />}>
        <SyllabusNavigatorDrawer
          projectId={project.id}
          onJumpStation={(st) => {
            onSelectStation(st);
            setMobileTab('canvas');
          }}
          onOpenAiCore={onOpenAiCore}
          onOpenBuildBench={(zone) => onOpenBuildBench(zone)}
        />
      </Suspense>
      {trackConfig.review_display.show_upgrade_hint && (
        <Suspense fallback={null}>
          <TrackTransitionCard
            projectId={project.id}
            autoCompletedProject={progressList.some((p) => p.station === 6 && p.status === 'passed')}
            onUpgradeToTrackB={onUpgradeTrack}
          />
        </Suspense>
      )}
    </div>
  );

  const mentorEl = (
    <MentorPanel
      projectId={project.id}
      station={currentStation}
      submissionId={activeSubmissionId}
      explainSessionId={explainSessionId}
      trackConfig={trackConfig}
      cards={cards}
      verifiedCardIds={verifiedCardIds}
      messages={explainMessages}
      hintLevel={hintLevel}
      showProactiveHint={showProactiveHint}
      handRaised={handRaised}
      activeTab={mentorTab}
      projectSubmissions={allProjectSubmissions}
      twins={twins}
      predictions={predictions}
      onTwinCreated={onTwinCreated}
      onTwinUpdated={onTwinUpdated}
      onPredictionSaved={onPredictionSaved}
      onChangeTab={setMentorTab}
      onExplainSessionId={onExplainSessionId}
      onAppendMessage={onAppendExplain}
      onUpdateMessageText={onUpdateExplainText}
      onHintLevelChange={onHintLevelChange}
      onGoDoIt={handleGoDoIt}
      onOpenBuildBench={(zone, card) => onOpenBuildBench(zone, card)}
      onOpenConsumerSandbox={handleOpenConsumerSandbox}
      onToggleVerifyCard={onToggleVerifyCard}
      onRaiseHand={onRaiseHand}
      prefillQuestion={prefillQuestion}
      onPrefillConsumed={() => setPrefillQuestion(null)}
      externalFocusCardId={requestedCardId}
      onExternalFocusCardConsumed={onRequestedCardConsumed}
    />
  );

  // 单栏聚焦布局（由 trackConfig.layout.mode 驱动）
  if (trackConfig.layout.mode === 'single_column') {
    return (
      <div className="shell-single-col" data-testid="workbench-single-column">
        <MetroMap
          view="kid"
          orientation="horizontal"
          trackStations={trackConfig.stations}
          progressList={progressList}
          currentStation={currentStation}
          loopActive={loopActive}
          allowFreeJump={trackConfig.navigation.allow_free_jump}
          showInsufficientBadge={trackConfig.navigation.show_insufficient_evidence_badge}
          onOpenFullMap={() => setFullMapOpen(true)}
        />

        <main className="single-col-main">
          {collabEntryBarEl}
          {dualCoreBannerEl}
          {d12ToolbarsEl}
          {canvasEl}
        </main>

        {mentorEl}
        {collabModalsEl}

        {fullMapOpen && (
          <div className="modal-backdrop" onClick={() => setFullMapOpen(false)}>
            <div className="modal-card" onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 className="h2">{project.title}</h2>
                  <p className="xs muted">
                    {trackConfig.navigation.allow_free_jump
                      ? '可自由切换站点'
                      : '按顺序完成每一站，④ 站验证遇到问题时导师会带你绕回 ②③'}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setFullMapOpen(false)}
                  aria-label="关闭地铁线路图"
                >
                  <IconClose size={18} />
                </button>
              </div>
              <MetroMap
                view="kid"
                orientation="vertical"
                trackStations={trackConfig.stations}
                progressList={progressList}
                currentStation={currentStation}
                loopActive={loopActive}
                allowFreeJump={trackConfig.navigation.allow_free_jump}
                showInsufficientBadge={trackConfig.navigation.show_insufficient_evidence_badge}
                onSelectStation={(st) => {
                  onSelectStation(st);
                  setFullMapOpen(false);
                }}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  // 三栏工作室布局（桌面三栏 / 手机底部三页签）
  return (
    <div
      className="shell-three-col"
      data-mobile-tab={mobileTab}
      data-testid="workbench-three-column"
    >
      <aside className="rail-left" aria-label="六站地铁线路图">
        <div>
          <div className="xs weak">{tr('当前项目', 'Current Project')}</div>
          <div className="h3" style={{ marginTop: 2 }}>
            {project.title}
          </div>
          {!trackConfig.isAdultStudio && (
            <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
              <button
                type="button"
                className={`btn btn-sm ${metroViewMode === 'kid' ? 'btn-ink' : 'btn-outline'}`}
                onClick={() => setMetroViewMode('kid')}
              >
                {tr('学员视角', 'Builder View')}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${metroViewMode === 'parent' ? 'btn-ink' : 'btn-outline'}`}
                onClick={() => setMetroViewMode('parent')}
              >
                {tr('家长只读', 'Parent Read-Only')}
              </button>
            </div>
          )}
        </div>

        <MetroMap
          view={metroViewMode}
          orientation="vertical"
          trackStations={trackConfig.stations}
          progressList={progressList}
          currentStation={currentStation}
          loopActive={loopActive}
          allowFreeJump={trackConfig.navigation.allow_free_jump}
          showInsufficientBadge={trackConfig.navigation.show_insufficient_evidence_badge}
          onSelectStation={(st) => {
            onSelectStation(st);
            setMobileTab('canvas');
          }}
        />
      </aside>

      <main className="canvas-center">
        <div className="canvas-inner">
          {collabEntryBarEl}
          {dualCoreBannerEl}
          {d12ToolbarsEl}
          {canvasEl}
        </div>
      </main>

      {mentorEl}
      {collabModalsEl}

      <nav className="mobile-tabbar" aria-label={tr('手机端视图切换', 'Mobile view switcher')}>
        <button
          type="button"
          className={mobileTab === 'map' ? 'is-active' : undefined}
          onClick={() => setMobileTab('map')}
        >
          <IconMap size={18} />
          <span>{tr('旅程', 'Path')}</span>
        </button>
        <button
          type="button"
          className={mobileTab === 'canvas' ? 'is-active' : undefined}
          onClick={() => setMobileTab('canvas')}
        >
          <IconDoc size={18} />
          <span>{tr('作品', 'Canvas')}</span>
        </button>
        <button
          type="button"
          className={mobileTab === 'mentor' ? 'is-active' : undefined}
          onClick={() => setMobileTab('mentor')}
        >
          <IconChat size={18} />
          <span>{tr('导师', 'Mentor')}</span>
        </button>
      </nav>
    </div>
  );
};
