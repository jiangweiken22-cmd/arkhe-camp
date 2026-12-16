import React, { useState } from 'react';
import { computeStuckScore, type PreviewResponse, type StationNumber } from '@contracts/tutor-api';
import { getStationConfig, type TrackConfig } from '@/config/tracks';
import { getTemplateById } from '@/data/contentRegistry';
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
import { IconChat, IconClose, IconDoc, IconMap } from '@/components/Icons';
import { MentorPanel, type MentorTab } from '@/components/MentorPanel';
import { MetroMap } from '@/components/MetroMap';
import { WorkCanvas, type WorkSaveStatus } from '@/components/WorkCanvas';

export interface WorkbenchPageProps {
  ownerId: string;
  kidName: string;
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
  onUpgradeTrack: () => void;
}

export const WorkbenchPage: React.FC<WorkbenchPageProps> = ({
  ownerId,
  kidName,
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
  onCreateNewVersion,
  onSubmitVersion,
  onSavePreview,
  onExplainSessionId,
  onAppendExplain,
  onUpdateExplainText,
  onHintLevelChange,
  onToggleVerifyCard,
  onRaiseHand,
  onUpgradeTrack,
}) => {
  const [mobileTab, setMobileTab] = useState<'map' | 'canvas' | 'mentor'>('canvas');
  const [mentorTab, setMentorTab] = useState<MentorTab>('explain');
  const [fullMapOpen, setFullMapOpen] = useState(false);
  const [highlightedSectionId, setHighlightedSectionId] = useState<string | null>(null);
  const [metroViewMode, setMetroViewMode] = useState<'kid' | 'parent'>('kid');
  const [sandboxOpen, setSandboxOpen] = useState(false);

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
    />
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

        <main className="single-col-main">{canvasEl}</main>

        {mentorEl}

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
          <div className="xs weak">当前项目</div>
          <div className="h3" style={{ marginTop: 2 }}>
            {project.title}
          </div>
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <button
              type="button"
              className={`btn btn-sm ${metroViewMode === 'kid' ? 'btn-ink' : 'btn-outline'}`}
              onClick={() => setMetroViewMode('kid')}
            >
              孩子视角
            </button>
            <button
              type="button"
              className={`btn btn-sm ${metroViewMode === 'parent' ? 'btn-ink' : 'btn-outline'}`}
              onClick={() => setMetroViewMode('parent')}
            >
              家长只读
            </button>
          </div>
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
        <div className="canvas-inner">{canvasEl}</div>
      </main>

      {mentorEl}

      <nav className="mobile-tabbar" aria-label="手机端视图切换">
        <button
          type="button"
          className={mobileTab === 'map' ? 'is-active' : undefined}
          onClick={() => setMobileTab('map')}
        >
          <IconMap size={18} />
          <span>旅程</span>
        </button>
        <button
          type="button"
          className={mobileTab === 'canvas' ? 'is-active' : undefined}
          onClick={() => setMobileTab('canvas')}
        >
          <IconDoc size={18} />
          <span>作品</span>
        </button>
        <button
          type="button"
          className={mobileTab === 'mentor' ? 'is-active' : undefined}
          onClick={() => setMobileTab('mentor')}
        >
          <IconChat size={18} />
          <span>导师</span>
        </button>
      </nav>
    </div>
  );
};
