import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  computeRubricTotal,
  type ContentStatus,
  type PreviewDimensionScore,
  type Track,
} from '@contracts/tutor-api';
import { getLocalizedTrackConfig, getStationConfig, TRACK_CONFIGS } from '@/config/tracks';
import { inferAudienceModeFromAccount, useI18n } from '@/i18n';
import { getLocalizedRubricDimName, getRubricById } from '@/data/contentRegistry';
import { isPbAuthenticated } from '@/services/pb';
import type {
  ContentItemWrapper,
  HandRaiseRecord,
  MentorKidRow,
  RsiHarvestProposal,
} from '@/types/domain';
import { IconCheck, IconHand, IconRadar, IconSend } from '@/components/Icons';
import { EvidenceReceiptBadge } from '@/components/EvidenceReceiptBadge';
import { GrowthMirrorCard, type ObservableDimensionScore } from '@/components/GrowthMirrorCard';
import { MetroMap } from '@/components/MetroMap';
import { WarmPaperSkeleton } from '@/components/WarmPaperSkeleton';

const ContentReviewPane = lazy(() =>
  import('@/components/ContentReviewPane').then((m) => ({ default: m.ContentReviewPane })),
);

const RsiIterationPane = lazy(() =>
  import('@/components/RsiIterationPane').then((m) => ({ default: m.RsiIterationPane })),
);

const CatalogBrowserPanel = lazy(() =>
  import('@/components/CatalogBrowserPanel').then((m) => ({ default: m.CatalogBrowserPanel })),
);

const CourseUploadStudioPage = lazy(() =>
  import('@/pages/CourseUploadStudioPage').then((m) => ({ default: m.CourseUploadStudioPage })),
);

export interface MentorDeskPageProps {
  mentorId: string;
  mentorName: string;
  kids: MentorKidRow[];
  handRaises: HandRaiseRecord[];
  contentItems: ContentItemWrapper[];
  onSelectKid?: (kidId: string) => void | Promise<void>;
  onClaimKid: (kidId: string) => void | Promise<void>;
  onReleaseKid: (kidId: string) => void | Promise<void>;
  onGradeSubmission: (
    kidId: string,
    decision: 'pass' | 'return',
    feedbackText: string,
    dimensions: PreviewDimensionScore[],
    total: number,
  ) => void | Promise<void>;
  onSendMentorMessage: (kidId: string, body: string, meetingUrl?: string) => void | Promise<void>;
  onChangeKidTrack: (kidId: string, nextTrack: Track) => void | Promise<void>;
  onExemptReceipt?: (kidId: string, reason: string) => void | Promise<void>;
  onUpdateContentStatus: (id: string, status: ContentStatus, reviewNote?: string) => void | Promise<void>;
  onAdoptRsiProposal?: (proposal: RsiHarvestProposal) => Promise<ContentItemWrapper>;
  onLaunchClassroom?: (sourceType: string, sourceId: string, customTopic?: string) => void;
  onOpenLab?: (labId: string) => void;
  onOpenDeepTutor?: (topic: string) => void;
}

const ALL_TRACKS = Object.values(TRACK_CONFIGS);

export const MentorDeskPage: React.FC<MentorDeskPageProps> = ({
  mentorId,
  mentorName,
  kids,
  handRaises,
  contentItems,
  onSelectKid,
  onClaimKid,
  onReleaseKid,
  onGradeSubmission,
  onSendMentorMessage,
  onChangeKidTrack,
  onExemptReceipt,
  onUpdateContentStatus,
  onAdoptRsiProposal,
  onLaunchClassroom,
  onOpenLab,
  onOpenDeepTutor,
}) => {
  const { tr, locale } = useI18n();
  const [deskTab, setDeskTab] = useState<'queue' | 'hands' | 'content' | 'rsi' | 'assign' | 'upload-review'>('queue');
  const studioLang: 'zh' | 'en' = locale === 'en-US' ? 'en' : 'zh';
  const studioMentorUserId = isPbAuthenticated() ? mentorId : undefined;
  const [focusContentId, setFocusContentId] = useState<string | null>(null);
  const sortedKids = useMemo(
    () => [...kids].sort((a, b) => b.stuck_score - a.stuck_score),
    [kids],
  );
  const [selectedKidId, setSelectedKidId] = useState<string>(() => sortedKids[0]?.kid_id ?? '');

  const selectedKid =
    sortedKids.find((k) => k.kid_id === selectedKidId) ?? sortedKids[0] ?? null;

  const selectedTrackCfg = selectedKid ? TRACK_CONFIGS[selectedKid.track] : TRACK_CONFIGS.senior;
  const selectedStationCfg = selectedKid
    ? getStationConfig(selectedTrackCfg, selectedKid.current_station)
    : TRACK_CONFIGS.senior.stations[1];
  const rubric = getRubricById(selectedStationCfg.rubric_id);
  const rubricDimensions = rubric?.dimensions ?? [];

  // 逐维打分表单状态
  const [dimScores, setDimScores] = useState<Record<string, { quality: 0 | 1 | 2 | 3; evidence: 0 | 1 | 2 }>>({});
  const [feedbackText, setFeedbackText] = useState('');
  const [exemptReason, setExemptReason] = useState('');
  const [exemptedKids, setExemptedKids] = useState<Record<string, string>>({});
  const [exemptBusy, setExemptBusy] = useState(false);
  const [mentorGrowthLevels, setMentorGrowthLevels] = useState<Record<string, Record<string, 1 | 2 | 3 | 4 | 5>>>({});
  const [msgBody, setMsgBody] = useState('');
  const [meetingUrl, setMeetingUrl] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);

  useEffect(() => {
    if (selectedKid && !selectedKid.takeover_loaded && onSelectKid) {
      void onSelectKid(selectedKid.kid_id);
    }
  }, [selectedKid?.kid_id, selectedKid?.takeover_loaded, onSelectKid]);

  const currentDimList: PreviewDimensionScore[] = rubricDimensions.map((d) => {
    const val = dimScores[d.id] ?? { quality: 2 as const, evidence: 2 as const };
    return {
      id: d.id,
      quality: val.quality,
      evidence: val.evidence,
      reason: '',
      missing: [],
    };
  });
  const computedHumanTotal =
    rubricDimensions.length > 0 ? computeRubricTotal(rubricDimensions, currentDimList) : 0;
  const aiEstimateTotal =
    selectedKid?.latest_submission.preview_result?.display_mode === 'ai_estimate'
      ? selectedKid.latest_submission.preview_result.estimated_total
      : 78;
  const scoreDelta = computedHumanTotal - aiEstimateTotal;

  const redCount = sortedKids.filter((k) => k.stuck_level === 'red').length;
  const orangeCount = sortedKids.filter((k) => k.stuck_level === 'orange').length;
  const pendingCount = sortedKids.reduce((sum, k) => sum + k.pending_submissions, 0);

  const isClaimedByOther = Boolean(
    selectedKid?.claimed_by && selectedKid.claimed_by !== mentorId,
  );
  const isClaimedByMe = Boolean(selectedKid?.claimed_by === mentorId);

  return (
    <div className="mentor-page" data-view="mentor" data-testid="mentor-desk-page">
      {/* 顶部标题与三页签 */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div className="xs muted">
            {tr(
              `6–8 人共享队列（无排班 · 防撞单） · 当前导师：${mentorName}`,
              `Shared Mentor Queue (No Collision) · Mentor: ${mentorName}`,
            )}
          </div>
          <h1 className="h1" style={{ marginTop: 2 }}>
            {tr('真人导师台', 'Human Mentor Desk')}
          </h1>
        </div>

        <div style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${deskTab === 'queue' ? 'btn-ink' : 'btn-outline'}`}
            onClick={() => setDeskTab('queue')}
            data-testid="mentor-desk-tab-queue"
          >
            {tr(`总览队列 (${sortedKids.length})`, `Queue (${sortedKids.length})`)}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${deskTab === 'hands' ? 'btn-ink' : 'btn-outline'}`}
            onClick={() => setDeskTab('hands')}
            data-testid="mentor-desk-tab-hands"
          >
            {tr(
              `举手接力 (${handRaises.filter((h) => h.status !== 'resolved').length})`,
              `Hand Raises (${handRaises.filter((h) => h.status !== 'resolved').length})`,
            )}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${deskTab === 'content' ? 'btn-ink' : 'btn-outline'}`}
            onClick={() => setDeskTab('content')}
            data-testid="mentor-desk-tab-content"
          >
            {tr(`内容审定 (${contentItems.length})`, `Content Review (${contentItems.length})`)}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${deskTab === 'rsi' ? 'btn-ink' : 'btn-outline'}`}
            onClick={() => setDeskTab('rsi')}
            data-testid="mentor-desk-tab-rsi"
          >
            <IconRadar size={15} />
            {tr('RSI 自迭代雷达', 'RSI Radar')}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${deskTab === 'assign' ? 'btn-ink' : 'btn-outline'}`}
            onClick={() => setDeskTab('assign')}
            data-testid="mentor-desk-tab-assign"
          >
            {tr('课程指派台', 'Assign Courses')}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${deskTab === 'upload-review' ? 'btn-ink' : 'btn-outline'}`}
            onClick={() => setDeskTab('upload-review')}
            data-testid="mentor-desk-tab-upload-review"
          >
            {tr('上传课件审校', 'Upload Review')}
          </button>
        </div>
      </header>

      {/* 顶部统计指标 */}
      <section className="mentor-stats" aria-label={tr('导师台核心指标', 'Mentor Desk Metrics')}>
        <div className="stat-tile">
          <div className="xs muted">{tr('在营孩子总数', 'Active Learners')}</div>
          <div className="h1 num">{sortedKids.length}</div>
        </div>
        <div className="stat-tile">
          <div className="xs muted">{tr('红灯预警（≥1.2）', 'High Priority (≥1.2)')}</div>
          <div className="h1 num" style={{ color: 'var(--mentor-alert-ink)' }}>
            {redCount}
          </div>
        </div>
        <div className="stat-tile">
          <div className="xs muted">{tr('橙灯提醒（≥0.8）', 'Watch List (≥0.8)')}</div>
          <div className="h1 num" style={{ color: 'var(--mentor-warn-ink)' }}>
            {orangeCount}
          </div>
        </div>
        <div className="stat-tile">
          <div className="xs muted">{tr('待批注作品数', 'Pending Reviews')}</div>
          <div className="h1 num">{pendingCount}</div>
        </div>
      </section>

      {notice && (
        <div className="chip chip-evidence" role="status" style={{ alignSelf: 'flex-start' }}>
          <IconCheck size={14} />
          {notice}
        </div>
      )}

      {errorBanner && (
        <div className="chip chip-caution" role="alert" data-testid="mentor-desk-error" style={{ alignSelf: 'flex-start' }}>
          {errorBanner}
        </div>
      )}

      {/* 页签 1：共享队列 + 多孩子地铁图 + 接手批注工作区 */}
      {deskTab === 'queue' && (
        <div className="mentor-layout">
          {/* 左列：多孩子地铁总览 + 按卡住分降序共享队列 */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--rule)',
                borderRadius: 'var(--r-card)',
                padding: 14,
              }}
            >
              <div className="h3" style={{ marginBottom: 8 }}>
                {tr('地铁图多孩子总览（同站 >6 人自动折叠）', 'Station Progress Map (Auto-folds >6 per station)')}
              </div>
              <MetroMap
                view="mentor"
                orientation="vertical"
                trackStations={getLocalizedTrackConfig(TRACK_CONFIGS.senior.track, 'builder', locale).stations}
                progressList={TRACK_CONFIGS.senior.stations.map((s) => ({
                  station: s.station,
                  status: 'available',
                  elapsed_minutes: 0,
                  return_count: 0,
                  hint_level_max: 0,
                }))}
                currentStation={2}
                loopActive={sortedKids.some((k) => k.loopback_active)}
                markers={sortedKids}
                onSelectKid={(kidId) => setSelectedKidId(kidId)}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} data-testid="mentor-queue-list">
              <div className="xs muted">
                {tr('按卡住分降序（红灯 ≥1.2、橙灯 ≥0.8 自动置顶）', 'Sorted by stuck score (≥1.2 high priority, ≥0.8 watch)')}
              </div>
              {sortedKids.map((kid, idx) => {
                const pillCls =
                  kid.stuck_level === 'red'
                    ? 'stuck-pill-red'
                    : kid.stuck_level === 'orange'
                      ? 'stuck-pill-orange'
                      : 'stuck-pill-green';
                const kidTrackLabel = getLocalizedTrackConfig(
                  kid.track,
                  kid.age >= 18 ? 'adult' : inferAudienceModeFromAccount(kid.track),
                  locale,
                ).label;
                return (
                  <button
                    key={kid.kid_id}
                    type="button"
                    className={`queue-row ${selectedKid?.kid_id === kid.kid_id ? 'is-selected' : ''}`}
                    onClick={() => setSelectedKidId(kid.kid_id)}
                    data-testid={`queue-kid-${idx}`}
                    data-kid-name={kid.kid_name}
                    data-stuck-level={kid.stuck_level}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <span className="num xs weak">#{idx + 1}</span>
                        <strong>{kid.kid_name}</strong>
                        <span className="chip">{kidTrackLabel}</span>
                      </div>
                      <span className={`chip num ${pillCls}`}>
                        {tr(`卡住分 ${kid.stuck_score.toFixed(2)}`, `Stuck ${kid.stuck_score.toFixed(2)}`)}
                      </span>
                    </div>
                    <div className="xs muted">
                      {tr(`第 0${kid.current_station} 站`, `Station 0${kid.current_station}`)} · {kid.project_title}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {kid.hand_raised && (
                        <span className="chip stuck-pill-orange">
                          <IconHand size={12} />
                          {tr('已举手', 'Hand Raised')}
                        </span>
                      )}
                      {kid.claimed_by_name && (
                        <span className="chip">
                          {tr(`${kid.claimed_by_name}处理中`, `Claimed by ${kid.claimed_by_name}`)}
                        </span>
                      )}
                      {kid.pending_submissions > 0 && (
                        <span className="chip">
                          {tr(`待批注 ${kid.pending_submissions}`, `Pending ${kid.pending_submissions}`)}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 右列：防撞单接手 + 对话/作品并排 + 量规逐维打分 + 消息/腾讯会议 + 档位切换 */}
          {selectedKid && (
            <div
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--rule)',
                borderRadius: 'var(--r-card)',
                padding: 18,
                display: 'flex',
                flexDirection: 'column',
                gap: 16,
              }}
              data-testid="mentor-kid-detail"
            >
              <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, paddingBottom: 12, borderBottom: '1px solid var(--rule)' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <h2 className="h2">{selectedKid.kid_name}</h2>
                    <span className="xs muted num">{tr(`${selectedKid.age} 岁`, `Age ${selectedKid.age}`)}</span>
                    <span
                      className={`chip num ${
                        selectedKid.stuck_level === 'red'
                          ? 'stuck-pill-red'
                          : selectedKid.stuck_level === 'orange'
                            ? 'stuck-pill-orange'
                            : 'stuck-pill-green'
                      }`}
                    >
                      {tr(`卡住分 ${selectedKid.stuck_score.toFixed(2)}`, `Stuck ${selectedKid.stuck_score.toFixed(2)}`)}
                    </span>
                    {selectedKid.claimed_by_name && (
                      <span className="chip" data-testid="claimed-badge">
                        {tr(`${selectedKid.claimed_by_name}处理中`, `Claimed by ${selectedKid.claimed_by_name}`)}
                      </span>
                    )}
                  </div>
                  <div className="small muted" style={{ marginTop: 4 }}>
                    {tr(
                      `项目：${selectedKid.project_title} · 第 0${selectedKid.current_station} 站（已用时 ${selectedKid.elapsed_minutes}m / 预期 ${selectedKid.expected_minutes}m · 提示 L${selectedKid.hint_level_max} · 退回 ${selectedKid.return_count} 次）`,
                      `Project: ${selectedKid.project_title} · Station 0${selectedKid.current_station} (${selectedKid.elapsed_minutes}m / est. ${selectedKid.expected_minutes}m · Hint L${selectedKid.hint_level_max} · ${selectedKid.return_count} returns)`,
                    )}
                  </div>
                </div>

                {/* 防撞单接手 + 手动调档 */}
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span className="xs muted">{tr('档位：', 'Track:')}</span>
                    {ALL_TRACKS.map((cfg) => {
                      const locLabel = getLocalizedTrackConfig(
                        cfg.track,
                        inferAudienceModeFromAccount(cfg.track),
                        locale,
                      ).label;
                      return (
                        <button
                          key={cfg.track}
                          type="button"
                          className={`btn btn-sm ${selectedKid.track === cfg.track ? 'btn-ink' : 'btn-outline'}`}
                          onClick={() => {
                            onChangeKidTrack(selectedKid.kid_id, cfg.track);
                            setNotice(
                              tr(
                                `已将 ${selectedKid.kid_name} 调整为「${cfg.label}」`,
                                `Switched ${selectedKid.kid_name} to ${locLabel}`,
                              ),
                            );
                          }}
                        >
                          {locLabel}
                        </button>
                      );
                    })}
                  </div>

                  {isClaimedByMe ? (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={claiming}
                      onClick={async () => {
                        setClaiming(true);
                        setErrorBanner(null);
                        try {
                          await onReleaseKid(selectedKid.kid_id);
                          setNotice(
                            tr(
                              `已释放 ${selectedKid.kid_name} 回到共享队列`,
                              `Released ${selectedKid.kid_name} back to shared queue`,
                            ),
                          );
                        } catch (err) {
                          setErrorBanner(err instanceof Error ? err.message : tr('释放接手失败', 'Failed to release learner'));
                        } finally {
                          setClaiming(false);
                        }
                      }}
                    >
                      {tr('释放接手', 'Release Claim')}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={isClaimedByOther || claiming}
                      onClick={async () => {
                        setClaiming(true);
                        setErrorBanner(null);
                        try {
                          await onClaimKid(selectedKid.kid_id);
                          setNotice(
                            tr(
                              `已接手 ${selectedKid.kid_name}（状态已锁定为“${mentorName}处理中”）`,
                              `Claimed ${selectedKid.kid_name} (locked to ${mentorName})`,
                            ),
                          );
                        } catch (err) {
                          setErrorBanner(err instanceof Error ? err.message : tr('接手失败', 'Failed to claim learner'));
                        } finally {
                          setClaiming(false);
                        }
                      }}
                      data-testid="claim-kid-btn"
                    >
                      {claiming
                        ? tr('接手中…', 'Claiming…')
                        : isClaimedByOther
                          ? tr(`${selectedKid.claimed_by_name}处理中`, `Claimed by ${selectedKid.claimed_by_name}`)
                          : tr('立即接手', 'Claim Learner')}
                    </button>
                  )}
                </div>
              </header>

              <div className="mentor-detail-grid">
                {/* 左侧：完整 AI 对话 + 当前作品版本 */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <section className="section-card" data-testid="mentor-latest-submission">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <h3 className="h3">
                        {tr(
                          `当前作品版本（v${selectedKid.latest_submission.version}）`,
                          `Latest Submission (v${selectedKid.latest_submission.version})`,
                        )}
                      </h3>
                      {typeof selectedKid.takeover_ms === 'number' && (
                        <span className="chip num" data-testid="takeover-latency">
                          {tr(`接手加载 ${selectedKid.takeover_ms}ms`, `Loaded in ${selectedKid.takeover_ms}ms`)}
                        </span>
                      )}
                    </div>
                    <div className="xs muted" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                      <span>
                        {tr(
                          `已挂真人证据 ${selectedKid.latest_submission.evidence.length} 条 · 已获真人回执 `,
                          `Linked evidence: ${selectedKid.latest_submission.evidence.length} · Verified receipts: `,
                        )}
                        <strong className="num">
                          {selectedKid.latest_submission.evidence.filter((e) => e.receipt?.status === 'confirmed').length}
                        </strong>
                        {tr(' 条', '')}
                      </span>
                      {selectedKid.latest_submission.evidence.every((e) => e.receipt?.status !== 'confirmed') && (
                        <span className="chip chip-caution">
                          {tr('无回执证据分上限 1 分（可豁免留痕）', 'Max 1 pt without receipt (exemption available)')}
                        </span>
                      )}
                    </div>
                    {selectedKid.latest_submission.evidence.map((ev) => (
                      <div key={ev.id} className="quote-block">
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="xs muted">
                            {ev.speaker || ev.type}
                          </span>
                          <EvidenceReceiptBadge evidence={ev} showUnverifiedHint isMentorView />
                        </div>
                        <span className="quote-text">{ev.text}</span>
                        {ev.receipt?.respondent_quote && (
                          <span className="xs" style={{ color: 'var(--evidence-ink)' }}>
                            回执补充原话：“{ev.receipt.respondent_quote}”
                          </span>
                        )}
                      </div>
                    ))}
                    {(() => {
                      const persistedExempt = selectedKid.latest_submission.evidence.find(
                        (e) => e.receipt_exempt || e.receipt_exempt_reason,
                      );
                      const activeExemptText =
                        exemptedKids[selectedKid.kid_id] || persistedExempt?.receipt_exempt_reason || '';
                      return activeExemptText ? (
                        <div className="chip chip-evidence" data-testid="mentor-exempt-persisted-badge">
                          {tr(
                            `已豁免回执要求（已落库留痕）：${activeExemptText}`,
                            `Receipt Exemption Saved: ${activeExemptText}`,
                          )}
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <input
                            type="text"
                            className="field-input xs"
                            style={{ flex: '1 1 180px', minHeight: 36 }}
                            value={exemptReason}
                            onChange={(e) => setExemptReason(e.target.value)}
                            placeholder={tr(
                              '受访者无手机等特殊情况可写豁免理由留痕……',
                              'Exemption reason (e.g. respondent has no phone)…',
                            )}
                            data-testid="mentor-exempt-reason-input"
                          />
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={exemptBusy || !exemptReason.trim()}
                            onClick={async () => {
                              const reason = exemptReason.trim();
                              if (!reason) return;
                              setExemptBusy(true);
                              setErrorBanner(null);
                              try {
                                await onExemptReceipt?.(selectedKid.kid_id, reason);
                                setExemptedKids((prev) => ({ ...prev, [selectedKid.kid_id]: reason }));
                                setNotice(
                                  tr(
                                    `已为 ${selectedKid.kid_name} 写入回执豁免并持久化至数据库`,
                                    `Persisted receipt exemption for ${selectedKid.kid_name}`,
                                  ),
                                );
                                setExemptReason('');
                              } catch (err) {
                                setErrorBanner(
                                  err instanceof Error ? err.message : tr('豁免落库失败', 'Failed to save exemption'),
                                );
                              } finally {
                                setExemptBusy(false);
                              }
                            }}
                            data-testid="mentor-exempt-receipt-btn"
                          >
                            {exemptBusy ? tr('写入中…', 'Saving…') : tr('豁免回执留痕', 'Exempt Receipt')}
                          </button>
                        </div>
                      );
                    })()}
                  </section>

                  <section className="section-card" data-testid="mentor-ai-conversation">
                    <h3 className="h3">{tr('孩子与 AI 导师完整对话', 'Learner & Socratic AI Transcript')}</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {selectedKid.ai_conversation.map((m) => (
                        <div
                          key={m.id}
                          className={
                            m.role === 'kid'
                              ? 'bubble bubble-kid'
                              : m.role === 'human_mentor'
                                ? 'bubble bubble-human'
                                : 'bubble bubble-ai'
                          }
                        >
                          <div className="xs muted">
                            {m.role === 'kid'
                              ? selectedKid.kid_name
                              : m.role === 'human_mentor'
                                ? tr(`${m.author_name}（真人）`, `${m.author_name} (Human Mentor)`)
                                : tr('AI 导师', 'Socratic AI')}
                          </div>
                          <div>{m.text}</div>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>

                {/* 右侧：量规逐维打分（含 AI 分差值校准）+ 批注 + 站内消息/腾讯会议 */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <section className="section-card">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
                      <h3 className="h3">{tr('量规逐维打分', 'Rubric Assessment')}</h3>
                      <div className="num">
                        <strong>{computedHumanTotal}</strong> {tr('分', 'pts')}{' '}
                        <span className="xs muted">
                          {tr(
                            `（较 AI 预估 ${aiEstimateTotal} 分差值 ${scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta}）`,
                            `(vs. AI est. ${aiEstimateTotal}, delta ${scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta})`,
                          )}
                        </span>
                      </div>
                    </div>

                    {rubricDimensions.map((d) => {
                      const val = dimScores[d.id] ?? { quality: 2 as const, evidence: 2 as const };
                      const dimTitle =
                        locale === 'en-US'
                          ? String(
                              (d as unknown as { name_en?: string }).name_en ||
                                getLocalizedRubricDimName(d.id, d.name, true),
                            )
                          : d.name;
                      return (
                        <div
                          key={d.id}
                          style={{
                            padding: 10,
                            borderRadius: 'var(--r-sm)',
                            background: 'var(--paper)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 6,
                          }}
                        >
                          <div className="small" style={{ fontWeight: 700 }}>
                            {dimTitle}
                            {tr(`（权重 ${Math.round(d.weight * 100)}%）`, ` (Weight ${Math.round(d.weight * 100)}%)`)}
                          </div>
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                            <label className="xs">
                              {tr('质量(0-3)：', 'Quality (0–3): ')}
                              <select
                                className="select-compact"
                                value={val.quality}
                                onChange={(e) =>
                                  setDimScores((prev) => ({
                                    ...prev,
                                    [d.id]: {
                                      ...val,
                                      quality: Number(e.target.value) as 0 | 1 | 2 | 3,
                                    },
                                  }))
                                }
                              >
                                {[0, 1, 2, 3].map((n) => (
                                  <option key={n} value={n}>
                                    {n}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="xs">
                              {tr('证据(0-2)：', 'Evidence (0–2): ')}
                              <select
                                className="select-compact"
                                value={val.evidence}
                                onChange={(e) =>
                                  setDimScores((prev) => ({
                                    ...prev,
                                    [d.id]: {
                                      ...val,
                                      evidence: Number(e.target.value) as 0 | 1 | 2,
                                    },
                                  }))
                                }
                              >
                                {[0, 1, 2].map((n) => (
                                  <option key={n} value={n}>
                                    {n}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                        </div>
                      );
                    })}

                    <textarea
                      className="field-textarea"
                      value={feedbackText}
                      onChange={(e) => setFeedbackText(e.target.value)}
                      placeholder={tr('写给孩子的批注与下一步建议……', 'Write rubric feedback & concrete next steps…')}
                      data-testid="mentor-feedback-textarea"
                    />
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn btn-outline btn-sm"
                        data-testid="mentor-grade-return-btn"
                        onClick={() => {
                          onGradeSubmission(
                            selectedKid.kid_id,
                            'return',
                            feedbackText.trim() ||
                              tr(
                                '请按量规补齐真人原话与现场证据后再次提交。',
                                'Please attach verbatim real-user quotes and field evidence per the rubric, then resubmit.',
                              ),
                            currentDimList,
                            computedHumanTotal,
                          );
                          setFeedbackText('');
                          setNotice(
                            tr(
                              `已退回 ${selectedKid.kid_name} 的作品并记录量规差值`,
                              `Returned ${selectedKid.kid_name}'s submission with rubric feedback`,
                            ),
                          );
                        }}
                      >
                        {tr('批注退回修改', 'Return for Revision')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ink btn-sm"
                        data-testid="mentor-grade-pass-btn"
                        onClick={() => {
                          onGradeSubmission(
                            selectedKid.kid_id,
                            'pass',
                            feedbackText.trim() ||
                              tr(
                                '证据扎实，通过本站！可以进入下一站。',
                                'Solid field evidence—Station passed! You may proceed to the next station.',
                              ),
                            currentDimList,
                            computedHumanTotal,
                          );
                          setFeedbackText('');
                          setNotice(
                            tr(
                              `已通过 ${selectedKid.kid_name} 的本站作品（${computedHumanTotal} 分）`,
                              `Approved ${selectedKid.kid_name}'s submission (${computedHumanTotal} pts)`,
                            ),
                          );
                        }}
                      >
                        {tr('通过本站', 'Approve Station')}
                      </button>
                    </div>
                  </section>

                  {/* D12: 5 级可观察能力成长镜子（导师可校准 L1–L5） */}
                  <GrowthMirrorCard
                    title={tr(`${selectedKid.kid_name} · 5 级可观察成长镜子`, `${selectedKid.kid_name} · 5-Level Growth Mirror`)}
                    editable
                    dimensions={([
                      {
                        id: 'discovery',
                        labelZh: '访谈实证',
                        labelEn: 'Discovery',
                        level: mentorGrowthLevels[selectedKid.kid_id]?.discovery ?? (selectedKid.latest_submission.evidence.length >= 3 ? 3 : 2),
                        evidenceNoteZh: `当前证据 ${selectedKid.latest_submission.evidence.length} 条`,
                        evidenceNoteEn: `${selectedKid.latest_submission.evidence.length} evidence item(s)`,
                      },
                      {
                        id: 'ai_principles',
                        labelZh: 'AI 破黑盒',
                        labelEn: 'AI X-Ray',
                        level: mentorGrowthLevels[selectedKid.kid_id]?.ai_principles ?? (selectedKid.hint_level_max <= 1 ? 3 : 2),
                        evidenceNoteZh: `最高提示阶梯 L${selectedKid.hint_level_max}`,
                        evidenceNoteEn: `Max hint tier L${selectedKid.hint_level_max}`,
                      },
                      {
                        id: 'iteration',
                        labelZh: '自主迭代',
                        labelEn: 'Iteration',
                        level: mentorGrowthLevels[selectedKid.kid_id]?.iteration ?? (selectedKid.latest_submission.version >= 2 ? 3 : 2),
                        evidenceNoteZh: `当前作品版本 v${selectedKid.latest_submission.version}`,
                        evidenceNoteEn: `Current version v${selectedKid.latest_submission.version}`,
                      },
                      {
                        id: 'biz_discipline',
                        labelZh: '商业止损',
                        labelEn: 'Stop-Loss',
                        level: mentorGrowthLevels[selectedKid.kid_id]?.biz_discipline ?? (selectedKid.current_station >= 5 ? 3 : 2),
                        evidenceNoteZh: `当前进度第 0${selectedKid.current_station} 站`,
                        evidenceNoteEn: `Station 0${selectedKid.current_station}`,
                      },
                      {
                        id: 'communication',
                        labelZh: '清晰表达',
                        labelEn: 'Walkthrough',
                        level: mentorGrowthLevels[selectedKid.kid_id]?.communication ?? 3,
                        evidenceNoteZh: `退回修订 ${selectedKid.return_count} 次`,
                        evidenceNoteEn: `${selectedKid.return_count} revision cycle(s)`,
                      },
                    ] as ObservableDimensionScore[])}
                    onChangeLevel={(dimId, nextLevel) =>
                      setMentorGrowthLevels((prev) => ({
                        ...prev,
                        [selectedKid.kid_id]: {
                          ...(prev[selectedKid.kid_id] || {}),
                          [dimId]: nextLevel,
                        },
                      }))
                    }
                  />

                  <section className="section-card">
                    <h3 className="h3">{tr('站内文字消息 & 远程会议链接', 'In-App Message & Meeting Link')}</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {selectedKid.mentor_messages.map((mm) => (
                        <div key={mm.id} className="bubble bubble-human">
                          <div className="xs muted">
                            {mm.sender_name} · {mm.created_at}
                          </div>
                          <div>{mm.body}</div>
                          {mm.meeting_url && (
                            <a href={mm.meeting_url} target="_blank" rel="noreferrer" className="xs">
                              腾讯会议链接：{mm.meeting_url}
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                    <input
                      type="text"
                      className="field-input"
                      value={msgBody}
                      onChange={(e) => setMsgBody(e.target.value)}
                      placeholder={tr('给孩子发一条站内文字消息……', 'Send a targeted in-app mentor message…')}
                      data-testid="mentor-message-input"
                    />
                    <input
                      type="url"
                      className="field-input"
                      value={meetingUrl}
                      onChange={(e) => setMeetingUrl(e.target.value)}
                      placeholder={tr(
                        '可选：粘贴腾讯会议链接（https://meeting.tencent.com/...）',
                        'Optional: Paste video meeting link (https://...)',
                      )}
                    />
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button
                        type="button"
                        className="btn btn-ink btn-sm"
                        data-testid="mentor-send-message-btn"
                        onClick={() => {
                          if (!msgBody.trim() && !meetingUrl.trim()) return;
                          onSendMentorMessage(
                            selectedKid.kid_id,
                            msgBody.trim() ||
                              tr(
                                '点击下方链接进入腾讯会议，我们语音聊 5 分钟。',
                                'Join the meeting link below for a quick 5-minute mentor check-in.',
                              ),
                            meetingUrl.trim() || undefined,
                          );
                          setMsgBody('');
                          setMeetingUrl('');
                          setNotice(
                            tr(
                              `已向 ${selectedKid.kid_name} 发送站内消息`,
                              `Sent in-app mentor message to ${selectedKid.kid_name}`,
                            ),
                          );
                        }}
                      >
                        <IconSend size={15} />
                        {tr('发送消息', 'Send Message')}
                      </button>
                    </div>
                  </section>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 页签 2：举手接力列表 */}
      {deskTab === 'hands' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 12 }}>
          {handRaises.map((hr) => (
            <div key={hr.id} className="section-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>
                  {hr.kid_name} · 第 0{hr.station} 站
                </strong>
                <span className="chip stuck-pill-orange">{hr.created_at}</span>
              </div>
              <div className="small">{hr.reason}</div>
              <p className="xs muted">{hr.note}</p>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                <span className="xs muted">
                  {hr.claimed_by_name ? `${hr.claimed_by_name}处理中` : '尚未接手'}
                </span>
                <button
                  type="button"
                  className="btn btn-ink btn-sm"
                  onClick={() => {
                    setSelectedKidId(hr.owner);
                    setDeskTab('queue');
                  }}
                >
                  去队列接手
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 页签 3：内容审定页签（独立分包懒加载，可看 draft / reviewed / published） */}
      {deskTab === 'content' && (
        <Suspense fallback={<WarmPaperSkeleton label="正在加载内容审定页…" />}>
          <ContentReviewPane
            items={contentItems}
            mentorName={mentorName}
            initialSelectedId={focusContentId}
            onUpdateStatus={async (id, status, reviewNote) => {
              setErrorBanner(null);
              try {
                await onUpdateContentStatus(id, status, reviewNote);
                setNotice(`已更新内容 ${id} 状态为 ${status}`);
              } catch (err) {
                setErrorBanner(err instanceof Error ? err.message : '更新内容状态失败');
              }
            }}
          />
        </Suspense>
      )}

      {/* 页签 4：RSI 自迭代教研雷达（独立分包懒加载，Human-in-the-Loop 闭环） */}
      {deskTab === 'rsi' && (
        <Suspense fallback={<WarmPaperSkeleton label="正在加载 RSI 自迭代教研雷达…" />}>
          <RsiIterationPane
            mentorName={mentorName}
            contentItems={contentItems}
            onAdoptProposal={async (proposal) => {
              if (!onAdoptRsiProposal) {
                throw new Error('当前页面未接入待审内容写入通道');
              }
              const created = await onAdoptRsiProposal(proposal);
              setNotice(`已采纳 RSI 提案「${created.title}」并写入待审库`);
              return created;
            }}
            onOpenContentReview={(contentId) => {
              setFocusContentId(contentId);
              setDeskTab('content');
            }}
          />
        </Suspense>
      )}

      {/* 页签 5：课程指派台（千课检索 + 导师批量指派必修/知识/拓展/实验课） */}
      {deskTab === 'assign' && (
        <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载千课指派台…', 'Loading Course Assignment Desk…')} />}>
          <div data-testid="mentor-assign-courses-pane">
            <CatalogBrowserPanel
              lang={studioLang}
              role="mentor"
              userId={studioMentorUserId}
              onLaunchClassroom={onLaunchClassroom}
              onOpenLab={onOpenLab}
              onOpenDeepTutor={onOpenDeepTutor}
            />
          </div>
        </Suspense>
      )}

      {/* 页签 6：上传课件审校（视频/改造分数/DCO-SPDX 合规审校 + 一键上架千课库） */}
      {deskTab === 'upload-review' && (
        <Suspense fallback={<WarmPaperSkeleton label={tr('正在加载上传课件审校台…', 'Loading Upload Review Queue…')} />}>
          <div data-testid="mentor-upload-review-pane">
            <CourseUploadStudioPage
              lang={studioLang}
              role="mentor"
              userId={studioMentorUserId}
              initialTab="review"
              onLaunchClassroom={onLaunchClassroom}
            />
          </div>
        </Suspense>
      )}
    </div>
  );
};
