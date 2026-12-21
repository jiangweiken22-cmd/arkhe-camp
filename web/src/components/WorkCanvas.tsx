import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import {
  FORBIDDEN_EVIDENCE,
  type PreviewResponse,
  type StationNumber,
  type ValidEvidenceType,
} from '@contracts/tutor-api';
import type { TrackConfig } from '@/config/tracks';
import { useI18n } from '@/i18n';
import { getLocalizedTemplateSection, getLocalizedTemplateView, getRubricById } from '@/data/contentRegistry';
import { assertEvidenceTypeAllowed } from '@/services/pb';
import { runReviewPreview, transcribeAudioFile } from '@/services/tutorApi';
import { redactPiiObject, scanPiiObject } from '@/utils/piiScanner';
import { PiiGuardBanner } from '@/components/PiiGuardBanner';
import type {
  BuildBenchZone,
  EvidenceItem,
  EvidenceReceiptRecord,
  KnowledgeCardData,
  PanelRunRecord,
  RealPersonTwin,
  SubmissionRecord,
  TemplateData,
  TemplateFieldDef,
} from '@/types/domain';
import {
  IconCamera,
  IconCheck,
  IconClip,
  IconDiff,
  IconExternal,
  IconMic,
  IconPlus,
  IconQr,
  IconShieldCheck,
  IconSpark,
} from '@/components/Icons';
import { EvidenceReceiptBadge, ReceiptInviteModal } from '@/components/EvidenceReceiptBadge';
import { WarmPaperSkeleton } from '@/components/WarmPaperSkeleton';
import { createReceiptInvite } from '@/services/d6Api';

const ConsumerSandboxPanel = lazy(() =>
  import('@/components/ConsumerSandboxPanel').then((m) => ({ default: m.ConsumerSandboxPanel })),
);

const BusinessCanvasStudio = lazy(() =>
  import('@/components/BusinessCanvasStudio').then((m) => ({ default: m.BusinessCanvasStudio })),
);

const AiFrontierGallery = lazy(() =>
  import('@/components/AiFrontierGallery').then((m) => ({ default: m.AiFrontierGallery })),
);

const CashflowSandbox = lazy(() =>
  import('@/components/CashflowSandbox').then((m) => ({ default: m.CashflowSandbox })),
);

const Station4ValidationTool = lazy(() =>
  import('@/components/Station4ValidationTool').then((m) => ({ default: m.Station4ValidationTool })),
);

export type WorkSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface WorkCanvasProps {
  ownerId?: string;
  projectId?: string;
  projectTitle: string;
  projectVision?: string;
  kidName?: string;
  trackConfig: TrackConfig;
  template: TemplateData;
  submissions: SubmissionRecord[];
  projectSubmissions?: SubmissionRecord[];
  activeSubmissionId: string;
  highlightedSectionId: string | null;
  twins?: RealPersonTwin[];
  panelRuns?: PanelRunRecord[];
  sandboxOpen?: boolean;
  onToggleSandbox?: (open: boolean) => void;
  onPanelRunSaved?: (run: PanelRunRecord) => void;
  saveStatus?: WorkSaveStatus;
  saveError?: string | null;
  onRetrySave?: () => void;
  onSelectVersion: (submissionId: string) => void;
  onUpdateContent: (submissionId: string, nextContent: Record<string, unknown>) => void;
  onAddEvidence: (submissionId: string, evidence: EvidenceItem) => void | Promise<void>;
  onAttachReceipt?: (submissionId: string, evidenceId: string, receipt: EvidenceReceiptRecord) => void;
  onOpenPublicReceipt?: (token: string) => void;
  onCreateNewVersion: () => void | Promise<void>;
  onSubmitVersion: (submissionId: string) => void | string | undefined | Promise<void | string | undefined>;
  onSavePreview: (submissionId: string, preview: PreviewResponse) => void;
  onUpgradeTrack?: () => void;
  onTriggerLoopback?: (station: StationNumber, reason: string) => void;
  onSelectStation?: (station: StationNumber) => void;
  onOpenAiCore?: (
    hall?: 'labs' | 'frontier' | 'curriculum',
    lab?: 'tokenizer' | 'attention' | 'embedding' | 'reasoning',
  ) => void;
  onOpenBuildBench?: (zone: BuildBenchZone) => void;
  loadedVisionCards?: KnowledgeCardData[];
}

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const EVIDENCE_TYPE_LABELS: Record<ValidEvidenceType, string> = {
  quote: '真人原话',
  audio: '访谈录音',
  photo: '现场照片',
  video: '视频记录',
  file: '文档附件',
  link: '外部链接',
  decision_summary: '源策决策摘要',
};

function formatDiffValue(val: unknown): string {
  if (val == null) return '（未填写）';
  if (typeof val === 'string') return val || '（空）';
  if (Array.isArray(val)) {
    if (val.length === 0) return '（空列表）';
    return val
      .map((item, idx) => {
        if (typeof item === 'string') return `${idx + 1}. ${item}`;
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          const who = String(obj.label || obj.who || `受访者 ${idx + 1}`);
          const qCount = Array.isArray(obj.quotes) ? obj.quotes.filter(Boolean).length : 0;
          return `${who}（${qCount} 句原话）`;
        }
        return String(item);
      })
      .join('\n');
  }
  return JSON.stringify(val);
}

export const WorkCanvas: React.FC<WorkCanvasProps> = ({
  ownerId = 'guest',
  projectId = 'proj-local',
  projectTitle,
  projectVision = '用真实访谈和动手验证，做出真正帮到人的作品。',
  kidName = '同学',
  trackConfig,
  template,
  submissions,
  projectSubmissions = [],
  activeSubmissionId,
  highlightedSectionId,
  twins = [],
  panelRuns = [],
  sandboxOpen = false,
  onToggleSandbox,
  onPanelRunSaved,
  saveStatus = 'idle',
  saveError = null,
  onRetrySave,
  onSelectVersion,
  onUpdateContent,
  onAddEvidence,
  onAttachReceipt,
  onOpenPublicReceipt,
  onCreateNewVersion,
  onSubmitVersion,
  onSavePreview,
  onUpgradeTrack,
  onTriggerLoopback,
  onSelectStation,
  onOpenAiCore,
  onOpenBuildBench,
  loadedVisionCards = [],
}) => {
  const { tr, locale, isEn } = useI18n();
  const tplView = useMemo(() => getLocalizedTemplateView(template, isEn), [template, isEn]);
  const activeSub =
    submissions.find((s) => s.id === activeSubmissionId) ?? submissions[submissions.length - 1];

  const [showDiff, setShowDiff] = useState(false);
  const [compareVersionId, setCompareVersionId] = useState<string>(() =>
    submissions.length > 1 ? submissions[0].id : '',
  );
  const [showSample, setShowSample] = useState(false);
  const [taskStepIndex, setTaskStepIndex] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stationWarning, setStationWarning] = useState<string | null>(null);
  const [submitGateIssues, setSubmitGateIssues] = useState<string[]>([]);
  const [loopbackPrompt, setLoopbackPrompt] = useState<string | null>(null);
  const [recordingField, setRecordingField] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [evidenceGuardMsg, setEvidenceGuardMsg] = useState<string | null>(null);
  const [showAddEvidenceFor, setShowAddEvidenceFor] = useState<string | null>(null);
  const [newEvType, setNewEvType] = useState<string>('quote');
  const [newEvSpeaker, setNewEvSpeaker] = useState('');
  const [newEvText, setNewEvText] = useState('');
  const [receiptModalState, setReceiptModalState] = useState<{
    receipt: EvidenceReceiptRecord;
    speakerLabel: string;
    originalQuote: string;
  } | null>(null);
  const [creatingReceiptFor, setCreatingReceiptFor] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingUploadSection, setPendingUploadSection] = useState<string>('interviews');

  useEffect(() => {
    setTaskStepIndex(0);
  }, [template.id]);

  useEffect(() => {
    if (!highlightedSectionId) return;
    const idx = template.sections.findIndex((s) => s.id === highlightedSectionId);
    if (idx >= 0) setTaskStepIndex(idx);
    const el = document.getElementById(`section-${highlightedSectionId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedSectionId, template.sections]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const sandboxEnabledHere = trackConfig.consumerSandbox.enabledStations.includes(template.station);
  const bmcEnabledHere = trackConfig.businessCanvas.enabledStations.includes(template.station);
  const station1GalleryHere = template.station === 1;
  const [bmcOpen, setBmcOpen] = useState(true);
  const [station1GalleryOpen, setStation1GalleryOpen] = useState(true);
  const [station1SparkNote, setStation1SparkNote] = useState<string | null>(null);
  const latestPanelRun =
    panelRuns.find((r) => r.station === template.station) ?? panelRuns[0] ?? null;

  // U4 隐私脱敏前置扫描（必须位于所有条件 return 之前以遵守 React Hooks 规则）
  const piiFindings = useMemo(
    () => scanPiiObject({ content: activeSub?.content ?? {}, newEvSpeaker, newEvText }),
    [activeSub?.content, newEvSpeaker, newEvText],
  );

  // 收集当前站点所有版本的证据（避免新开 v2/v3 丢弃同站已核验回执）
  const stationAllEvidence = useMemo(() => {
    const map = new Map<string, EvidenceItem>();
    for (const s of submissions) {
      for (const ev of s.evidence) map.set(ev.id, ev);
    }
    for (const ev of activeSub?.evidence ?? []) map.set(ev.id, ev);
    return Array.from(map.values());
  }, [submissions, activeSub?.evidence]);

  const hasConfirmedOrExemptReceipt = useMemo(
    () =>
      stationAllEvidence.some(
        (ev) =>
          ev.receipt?.status === 'confirmed' ||
          Boolean(ev.receipt_exempt) ||
          Boolean(ev.receipt?.exempt_reason),
      ),
    [stationAllEvidence],
  );

  const renderStation1GallerySection = () => {
    if (!station1GalleryHere) return null;
    return (
      <section
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}
        data-testid="station1-gallery-wrapper"
      >
        <div className="station1-gallery-bar">
          <span className="xs muted">
            {tr(
              '第 ① 站 AI 前沿灵感点火画廊（20 个前沿领域 + 5 阶段 AI 造物路线图，按需懒加载）：',
              'Station 1 Frontier AI Spark Gallery (20 Frontier Domains + 5-Stage Engineering Roadmap):',
            )}
          </span>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setStation1GalleryOpen((v) => !v)}
            data-testid="station1-gallery-toggle"
          >
            {station1GalleryOpen
              ? tr('收起前沿灵感画廊', 'Collapse Frontier Gallery')
              : tr('展开 20 大前沿领域与 5 阶路线图', 'Expand 20 Frontier Domains & Roadmap')}
          </button>
        </div>
        {station1SparkNote && (
          <div className="chip chip-ai-core" role="status" style={{ whiteSpace: 'normal' }} data-testid="station1-spark-note">
            已收藏观察灵感：{station1SparkNote}
          </div>
        )}
        {station1GalleryOpen && (
          <Suspense fallback={<WarmPaperSkeleton compact label="正在加载 20 大前沿 AI 领域画廊…" />}>
            <AiFrontierGallery
              trackConfig={trackConfig}
              variant="station1"
              loadedVisionCards={loadedVisionCards}
              onOpenLab={(lab) => onOpenAiCore?.('labs', lab)}
              onOpenBuildBench={(zone) => onOpenBuildBench?.(zone)}
              onAdoptInspiration={(domain) => {
                setStation1SparkNote(`「${domain.title}」— ${domain.campusSpark}`);
                setToast(`已收藏「${domain.title}」观察提示，去身边找真实痛点吧！`);
              }}
            />
          </Suspense>
        )}
      </section>
    );
  };

  const renderConsumerSandboxSection = () => {
    if (!sandboxEnabledHere) return null;
    const cfg = trackConfig.consumerSandbox;
    return (
      <section
        id="consumer-sandbox-section"
        style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }}
        data-testid="consumer-sandbox-entry"
      >
        <div className="sandbox-entry-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <span className="chip chip-caution">
                  <IconShieldCheck size={13} />{' '}
                  {tr('AI 试卖预测 · 不可充当量规证据', 'AI Trial Forecast · Never Counts as Real Evidence')}
                </span>
                {latestPanelRun?.calibration?.reality_breaker_unlocked && (
                  <span className="chip chip-evidence">
                    {tr('已完成真人实测校准', 'Real-World Calibration Complete')}
                  </span>
                )}
              </div>
              <h2 className="h2" style={{ marginTop: 6 }}>
                {cfg.panelTitle}
              </h2>
              <p className="xs muted" style={{ marginTop: 2 }}>
                {cfg.entrySubtitle}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ink btn-sm"
              onClick={() => onToggleSandbox?.(!sandboxOpen)}
              data-testid="open-consumer-sandbox-btn"
            >
              <IconSpark size={16} />
              {sandboxOpen
                ? tr('收起试卖沙盘', 'Collapse Market Sandbox')
                : tr('打开试卖沙盘', 'Open Market Sandbox')}
            </button>
          </div>
        </div>

        {sandboxOpen && (
          <Suspense fallback={<WarmPaperSkeleton label="正在布置多消费者试卖沙盘…" />}>
            <ConsumerSandboxPanel
              ownerId={ownerId}
              projectId={projectId}
              station={template.station}
              trackConfig={trackConfig}
              twins={twins}
              projectSubmissions={projectSubmissions.length > 0 ? projectSubmissions : submissions}
              latestRun={latestPanelRun}
              onPanelRunSaved={(run) => onPanelRunSaved?.(run)}
            />
          </Suspense>
        )}
      </section>
    );
  };

  if (!activeSub) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
        <div className="paper-sheet" data-testid="station-template-preview">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <span className="chip">
                {tr(`第 0${template.station} 站`, `Station 0${template.station}`)} · {trackConfig.label}
              </span>
              <h2 className="h2" style={{ marginTop: 6 }}>{tplView.title}</h2>
              <p className="small muted">{tplView.intro}</p>
              {tplView.bodyEn && <p className="xs muted" style={{ marginTop: 4 }}>{tplView.bodyEn}</p>}
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={onCreateNewVersion}
              data-testid="create-v1-btn"
            >
              {tr('新建 v1 作品', 'Start Draft v1')}
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
            {template.sections.map((sec) => {
              const secView = getLocalizedTemplateSection(sec.id, sec.label, sec.help, isEn);
              return (
                <div key={sec.id} className="section-card">
                  <strong className="small">{secView.label}</strong>
                  {secView.help && <p className="xs muted">{secView.help}</p>}
                </div>
              );
            })}
          </div>
        </div>
        {renderStation1GallerySection()}
        {renderConsumerSandboxSection()}
      </div>
    );
  }

  const showNotice = (msg: string) => setToast(msg);

  // 语音转文字（Web Speech API + 音频文件 ASR 回退；严禁任何朗读/TTS）
  const startVoiceDictation = (fieldKey: string, onTranscript: (text: string) => void) => {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (Ctor) {
      try {
        const rec = new Ctor();
        rec.lang = 'zh-CN';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        setRecordingField(fieldKey);
        rec.onresult = (ev) => {
          const text = ev.results?.[0]?.[0]?.transcript?.trim();
          if (text) {
            onTranscript(text);
            showNotice('语音已转为文字并写入画布');
          }
        };
        rec.onerror = () => {
          setRecordingField(null);
          showNotice('浏览器麦克风不可用，已为你打开录音文件转文字入口');
          setPendingUploadSection(fieldKey);
          audioInputRef.current?.click();
        };
        rec.onend = () => setRecordingField(null);
        rec.start();
        return;
      } catch {
        setRecordingField(null);
      }
    }
    // 无 SpeechRecognition 环境：严禁伪造假原话，友好提示手动输入或上传真实录音
    showNotice(
      tr(
        '当前浏览器暂不支持实时麦克风听写，请直接手动输入原话或点击「录音转文字」上传真实音频文件。',
        'Live speech dictation is unavailable in this browser. Please type the quote manually or upload an audio recording.',
      ),
    );
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    onAddEvidence(activeSub.id, {
      id: `ev-photo-${Date.now()}`,
      submission_id: activeSub.id,
      type: 'photo',
      section: pendingUploadSection,
      text: `现场照片：${file.name}`,
      file_name: file.name,
      url,
      created_at: new Date().toISOString().slice(0, 10),
    });
    showNotice(`已挂载现场照片证据：${file.name}`);
    e.target.value = '';
  };

  const handleAudioAsrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const result = await transcribeAudioFile(file);
    onAddEvidence(activeSub.id, {
      id: `ev-audio-${Date.now()}`,
      submission_id: activeSub.id,
      type: 'audio',
      section: pendingUploadSection,
      text: result.text,
      file_name: file.name,
      created_at: new Date().toISOString().slice(0, 10),
    });
    showNotice(`语音转文字完成（${result.duration_sec}s），已保存为录音证据`);
    e.target.value = '';
  };

  const handleAttachEvidenceSubmit = (sectionId: string) => {
    setEvidenceGuardMsg(null);
    try {
      // 前端与 API 层双重拦截 practice_transcript
      assertEvidenceTypeAllowed(newEvType);
      const cleanType = newEvType as ValidEvidenceType;
      onAddEvidence(activeSub.id, {
        id: `ev-${Date.now()}`,
        submission_id: activeSub.id,
        type: cleanType,
        section: sectionId,
        speaker: newEvSpeaker.trim() || '受访真人',
        text: newEvText.trim() || `${EVIDENCE_TYPE_LABELS[cleanType]}记录`,
        created_at: new Date().toISOString().slice(0, 10),
      });
      setNewEvSpeaker('');
      setNewEvText('');
      setShowAddEvidenceFor(null);
      showNotice(`已添加真人证据（${EVIDENCE_TYPE_LABELS[cleanType]}）`);
    } catch (err) {
      setEvidenceGuardMsg((err as Error).message);
    }
  };

  const handlePreview = async () => {
    if (activeSub.preview_result || previewLoading) return;
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await runReviewPreview(activeSub, trackConfig.track);
      onSavePreview(activeSub.id, res);
    } catch (err) {
      setPreviewError(err instanceof Error ? err.message : '评审预演失败');
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCopyToArkhe = async () => {
    const summary = [
      `【来自源点少年工作台 · 第 ${template.station} 站「${template.title}」】`,
      `项目：${projectTitle}（v${activeSub.version}）`,
      `核心问题：${String(activeSub.content.problem || activeSub.content.my_trouble || projectTitle)}`,
      `已有真人证据：${activeSub.evidence.length} 条`,
      `请帮我用多角色推演比较不同方案的利弊，输出一份决策摘要带回工作台。`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(summary);
    } catch {
      // 某些无头环境无 clipboard 权限
    }
    showNotice(trackConfig.arkhe_integration.copied_hint);
  };

  const handleInviteReceiptForEvidence = async (ev: EvidenceItem) => {
    setCreatingReceiptFor(ev.id);
    try {
      const receipt =
        ev.receipt && ev.receipt.status === 'pending' && ev.receipt.token
          ? ev.receipt
          : await createReceiptInvite({
              evidenceId: ev.id,
              submissionId: activeSub.id,
              projectId,
              kidName,
              projectTitle,
              projectVision,
              originalQuote: ev.text || '受访者现场反馈记录',
              speakerLabel: ev.speaker || '受访真人',
            });
      onAttachReceipt?.(activeSub.id, ev.id, receipt);
      setReceiptModalState({
        receipt,
        speakerLabel: ev.speaker || '受访真人',
        originalQuote: ev.text || '受访者现场反馈记录',
      });
    } catch (err) {
      showNotice(err instanceof Error ? err.message : '生成回执二维码失败');
    } finally {
      setCreatingReceiptFor(null);
    }
  };

  const updateField = (sectionId: string, value: unknown) => {
    onUpdateContent(activeSub.id, { ...activeSub.content, [sectionId]: value });
  };

  const renderSectionEditor = (sec: TemplateFieldDef) => {
    const val = activeSub.content[sec.id];
    const sectionEvidence = activeSub.evidence.filter((ev) => ev.section === sec.id);
    const secLoc = getLocalizedTemplateSection(sec.id, sec.label, sec.help, isEn);

    const renderProminentMediaBar = (onVoiceText: (t: string) => void) =>
      trackConfig.input.prominent_media_controls ? (
        <div className="media-primary-grid" data-testid={`media-primary-${sec.id}`}>
          <button
            type="button"
            className={`media-big-btn ${recordingField === sec.id ? 'is-recording' : ''}`}
            onClick={() => startVoiceDictation(sec.id, onVoiceText)}
          >
            <IconMic size={24} />
            <span>
              {recordingField === sec.id
                ? tr('正在听写…', 'Listening…')
                : tr('语音转文字', 'Voice to Text')}
            </span>
          </button>
          <button
            type="button"
            className="media-big-btn"
            onClick={() => {
              setPendingUploadSection(sec.id);
              fileInputRef.current?.click();
            }}
          >
            <IconCamera size={24} />
            <span>{tr('拍照上传证据', 'Upload Photo Proof')}</span>
          </button>
        </div>
      ) : null;

    return (
      <section
        key={sec.id}
        id={`section-${sec.id}`}
        className={`section-card ${highlightedSectionId === sec.id ? 'is-highlighted' : ''}`}
        data-testid={`section-${sec.id}`}
      >
        <div className="section-head">
          <div>
            <h3 className="h3">
              {secLoc.label}
              {sec.required && <span className="xs muted"> · {tr('必填', 'Required')}</span>}
            </h3>
            {secLoc.help && <p className="xs muted">{secLoc.help}</p>}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {sectionEvidence.length > 0 ? (
              <span className="chip chip-evidence">
                <IconCheck size={14} />
                {tr(`真人证据 ${sectionEvidence.length} 条`, `Real Proof (${sectionEvidence.length})`)}
              </span>
            ) : sec.evidence_slot ? (
              <span className="chip chip-caution">{tr('待补真人证据', 'Needs Real Proof')}</span>
            ) : null}
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setShowAddEvidenceFor(showAddEvidenceFor === sec.id ? null : sec.id)}
            >
              <IconClip size={15} />
              {tr('挂证据', 'Attach Proof')}
            </button>
          </div>
        </div>

        {/* 证据列表（含 Module B 真人回执核验印章 + 扫码回执邀请入口） */}
        {sectionEvidence.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {sectionEvidence.map((ev) => (
              <div
                key={ev.id}
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  padding: '6px 10px',
                  borderRadius: 'var(--r-sm)',
                  background: 'var(--paper)',
                  border: '1px solid var(--rule)',
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className="chip chip-evidence">
                    <IconCheck size={13} />
                    {EVIDENCE_TYPE_LABELS[ev.type]}
                    {ev.speaker ? ` · ${ev.speaker}` : ''}
                    {ev.file_name ? ` (${ev.file_name})` : ''}
                  </span>
                  <EvidenceReceiptBadge evidence={ev} showUnverifiedHint />
                </div>

                {ev.receipt?.status !== 'confirmed' && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={creatingReceiptFor === ev.id}
                    onClick={() => handleInviteReceiptForEvidence(ev)}
                    data-testid={`invite-receipt-btn-${ev.id}`}
                  >
                    <IconQr size={14} />
                    {creatingReceiptFor === ev.id ? '生成中…' : '邀请受访者扫码回执'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}

        {/* 挂载证据面板（含 FORBIDDEN_EVIDENCE 防线） */}
        {showAddEvidenceFor === sec.id && (
          <div
            style={{
              padding: 12,
              borderRadius: 'var(--r-sm)',
              background: 'var(--paper)',
              border: '1px solid var(--rule)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <select
                className="select-compact"
                value={newEvType}
                onChange={(e) => {
                  setNewEvType(e.target.value);
                  setEvidenceGuardMsg(null);
                }}
                aria-label="选择证据类型"
              >
                <option value="quote">真人原话 (quote)</option>
                <option value="audio">访谈录音 (audio)</option>
                <option value="photo">现场照片 (photo)</option>
                <option value="decision_summary">源策决策摘要 (decision_summary)</option>
                <option value="file">文档附件 (file)</option>
                <option value={FORBIDDEN_EVIDENCE[0]}>练习场记录（将被系统拦截）</option>
              </select>
              <input
                type="text"
                className="field-input"
                style={{ flex: '1 1 160px' }}
                value={newEvSpeaker}
                onChange={(e) => setNewEvSpeaker(e.target.value)}
                placeholder="来源 / 说话人代号（如 U3）"
              />
            </div>
            <input
              type="text"
              className="field-input"
              value={newEvText}
              onChange={(e) => setNewEvText(e.target.value)}
              placeholder="证据说明或原话内容"
            />
            {evidenceGuardMsg && (
              <div className="chip chip-practice-ban" role="alert" data-testid="evidence-guard-alert">
                {evidenceGuardMsg}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-ink btn-sm"
                onClick={() => handleAttachEvidenceSubmit(sec.id)}
              >
                确认挂载
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setPendingUploadSection(sec.id);
                  fileInputRef.current?.click();
                }}
              >
                <IconCamera size={15} />
                选照片
              </button>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setPendingUploadSection(sec.id);
                  audioInputRef.current?.click();
                }}
              >
                <IconMic size={15} />
                录音转文字
              </button>
            </div>
          </div>
        )}

        {/* 按字段类型渲染 */}
        {sec.field_type === 'text' && (
          <>
            {renderProminentMediaBar((t) => updateField(sec.id, t))}
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="field-input"
                value={String(val ?? '')}
                onChange={(e) => updateField(sec.id, e.target.value)}
                placeholder={sec.placeholder || '请输入……'}
              />
              {!trackConfig.input.prominent_media_controls && trackConfig.input.voice_input && (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => startVoiceDictation(sec.id, (t) => updateField(sec.id, t))}
                  aria-label="语音转文字输入"
                  title="语音转文字"
                >
                  <IconMic size={18} />
                </button>
              )}
            </div>
          </>
        )}

        {sec.field_type === 'longtext' && (
          <>
            {renderProminentMediaBar((t) =>
              updateField(sec.id, `${String(val ?? '')}${val ? '\n' : ''}${t}`),
            )}
            <textarea
              className="field-textarea"
              value={String(val ?? '')}
              onChange={(e) => updateField(sec.id, e.target.value)}
              placeholder={sec.placeholder || '写下你的思考与发现……'}
            />
          </>
        )}

        {(sec.field_type === 'list' || sec.field_type === 'quote_list') && (
          <>
            {renderProminentMediaBar((t) => {
              const arr = Array.isArray(val) ? [...(val as string[])] : [];
              updateField(sec.id, [...arr, t]);
            })}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {(Array.isArray(val) ? (val as string[]) : ['']).map((item, idx) => (
                <div
                  key={idx}
                  className={sec.field_type === 'quote_list' ? 'quote-block' : undefined}
                  style={{ display: 'flex', gap: 8, alignItems: 'center' }}
                >
                  <input
                    type="text"
                    className={`field-input ${sec.field_type === 'quote_list' ? 'quote-text' : ''}`}
                    value={item}
                    onChange={(e) => {
                      const next = Array.isArray(val) ? [...(val as string[])] : [''];
                      next[idx] = e.target.value;
                      updateField(sec.id, next);
                    }}
                    placeholder={sec.placeholder || `第 ${idx + 1} 条`}
                  />
                </div>
              ))}
              <div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => {
                    const next = Array.isArray(val) ? [...(val as string[]), ''] : [''];
                    updateField(sec.id, next);
                  }}
                >
                  <IconPlus size={16} />
                  {tr('添加一条', 'Add Item')}
                </button>
              </div>
            </div>
          </>
        )}

        {sec.field_type === 'repeat_group' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {renderProminentMediaBar((t) => {
              const groups = Array.isArray(val)
                ? [...(val as Array<Record<string, unknown>>)]
                : [];
              if (groups.length === 0) {
                groups.push({ who: '受访同学', label: 'U1', quotes: [t] });
              } else {
                const last = { ...groups[groups.length - 1] };
                const prevQuotes = Array.isArray(last.quotes) ? (last.quotes as string[]) : [];
                last.quotes = [...prevQuotes, t];
                groups[groups.length - 1] = last;
              }
              updateField(sec.id, groups);
            })}

            {(Array.isArray(val) ? (val as Array<Record<string, unknown>>) : []).map((row, rIdx) => {
              const updateRow = (fid: string, nextVal: unknown) => {
                const groups = [...(val as Array<Record<string, unknown>>)];
                groups[rIdx] = { ...groups[rIdx], [fid]: nextVal };
                updateField(sec.id, groups);
              };

              return (
                <div key={rIdx} className="interview-item">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong className="num">
                      受访记录 #{rIdx + 1}{' '}
                      {String(row.label || row.who || '')}
                    </strong>
                    <span className="chip chip-evidence">
                      <IconCheck size={13} />
                      真人访谈
                    </span>
                  </div>

                  <div className="interview-grid">
                    {(sec.fields ?? [])
                      .filter((f) => f.field_type === 'text' || f.field_type === 'choice')
                      .map((subField) => (
                        <label key={subField.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <span className="xs muted">{subField.label}</span>
                          {subField.field_type === 'choice' ? (
                            <select
                              className="field-input"
                              value={String(row[subField.id] ?? subField.options?.[0] ?? '')}
                              onChange={(e) => updateRow(subField.id, e.target.value)}
                            >
                              {(subField.options ?? []).map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              type="text"
                              className="field-input"
                              value={String(row[subField.id] ?? '')}
                              onChange={(e) => updateRow(subField.id, e.target.value)}
                              placeholder={subField.placeholder}
                            />
                          )}
                        </label>
                      ))}
                  </div>

                  {/* 原话列表（全产品唯一使用宋体 --font-quote） */}
                  {(sec.fields ?? [])
                    .filter((f) => f.field_type === 'quote_list' || f.field_type === 'list')
                    .map((subField) => {
                      const items = Array.isArray(row[subField.id])
                        ? (row[subField.id] as string[])
                        : [''];
                      const isQuote = subField.field_type === 'quote_list';
                      return (
                        <div key={subField.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span className="xs muted">{subField.label}</span>
                            {isQuote && trackConfig.input.voice_input && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() =>
                                  startVoiceDictation(`${sec.id}-${rIdx}-q`, (t) =>
                                    updateRow(subField.id, [...items.filter(Boolean), t]),
                                  )
                                }
                              >
                                <IconMic size={15} />
                                语音记原话
                              </button>
                            )}
                          </div>
                          {items.map((txt, qIdx) => (
                            <div key={qIdx} className={isQuote ? 'quote-block' : undefined}>
                              {isQuote && (
                                <span className="xs weak">
                                  {String(row.label || row.who || `受访者 ${rIdx + 1}`)} · 原话 {qIdx + 1}
                                </span>
                              )}
                              <input
                                type="text"
                                className={`field-input ${isQuote ? 'quote-text' : ''}`}
                                value={txt}
                                onChange={(e) => {
                                  const next = [...items];
                                  next[qIdx] = e.target.value;
                                  updateRow(subField.id, next);
                                }}
                                placeholder={isQuote ? '一字不改记下对方说的话……' : '记下实际发生的行为……'}
                              />
                            </div>
                          ))}
                          <div>
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => updateRow(subField.id, [...items, ''])}
                            >
                              <IconPlus size={14} />
                              再记一条
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              );
            })}

            <div>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  const prev = Array.isArray(val)
                    ? [...(val as Array<Record<string, unknown>>)]
                    : [];
                  prev.push({
                    label: `U${prev.length + 1}`,
                    who: `受访人 ${prev.length + 1}`,
                    profile: '',
                    relation: '认识但不熟',
                    method: '当面',
                    date: new Date().toISOString().slice(0, 10),
                    quotes: ['', '', ''],
                    facts: [''],
                  });
                  updateField(sec.id, prev);
                }}
              >
                <IconPlus size={18} />
                {trackConfig.copy.interview_add_label}
              </button>
            </div>
          </div>
        )}
      </section>
    );
  };

  // 版本差异对比视图
  const compareTarget =
    submissions.find((s) => s.id === compareVersionId && s.id !== activeSub.id) ??
    submissions.find((s) => s.id !== activeSub.id);

  // 评审预演卡片（完全由 trackConfig.review_display 与服务端 display_mode 驱动）
  const renderPreviewCard = () => {
    const pv = activeSub.preview_result;
    if (!pv) return null;

    if (pv.display_mode === 'missing_evidence_only') {
      return (
        <div className="preview-card-caution" data-testid="review-preview-result">
          <h3 className="h3">还缺的证据清单</h3>
          <ul style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {pv.missing_evidence_list.map((item, idx) => (
              <li key={idx} className="small">
                • {item}
              </li>
            ))}
          </ul>
          <p className="small muted">{pv.encouragement}</p>
          {pv.upgrade_hint && trackConfig.review_display.show_upgrade_hint && trackConfig.copy.upgrade_banner && (
            <div className="upgrade-banner" data-testid="upgrade-banner">
              <strong>{trackConfig.copy.upgrade_banner}</strong>
              {onUpgradeTrack && (
                <button type="button" className="btn btn-ink btn-sm" onClick={onUpgradeTrack}>
                  试试工作室模式
                </button>
              )}
            </div>
          )}
        </div>
      );
    }

    const rubric = getRubricById(pv.rubric_id);
    return (
      <div className="preview-card-estimate" data-testid="review-preview-result">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <h3 className="h3">AI 预估参考分</h3>
            <p className="xs muted">{pv.disclaimer}</p>
          </div>
          <div className="h1 num">
            {pv.estimated_total} <span className="small muted">/ 100</span>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
          {pv.dimensions.map((d) => {
            const def = rubric?.dimensions.find((x) => x.id === d.id);
            return (
              <div
                key={d.id}
                style={{
                  background: 'var(--surface)',
                  border: '1px solid var(--rule)',
                  borderRadius: 'var(--r-sm)',
                  padding: 10,
                }}
              >
                <div className="small" style={{ fontWeight: 700 }}>
                  {def?.name ?? d.id}
                </div>
                <div className="xs muted num">
                  质量 {d.quality}/3 · 证据 {d.evidence}/2
                </div>
                <div className="xs" style={{ marginTop: 4 }}>
                  {d.reason}
                </div>
              </div>
            );
          })}
        </div>
        <p className="small muted">{pv.encouragement}</p>
      </div>
    );
  };

  const isSingleCardMode = trackConfig.layout.task_presentation === 'one_task_per_card';
  const currentStepSection = template.sections[Math.min(taskStepIndex, template.sections.length - 1)];

  const isSectionFilled = (secId: string): boolean => {
    const v = activeSub.content[secId];
    if (typeof v === 'string') return v.trim().length > 0;
    if (Array.isArray(v)) {
      return v.some((item) => {
        if (typeof item === 'string') return item.trim().length > 0;
        if (item && typeof item === 'object') {
          return Object.values(item as Record<string, unknown>).some((fv) =>
            typeof fv === 'string'
              ? fv.trim().length > 0
              : Array.isArray(fv) && fv.some((q) => typeof q === 'string' && q.trim().length > 0),
          );
        }
        return false;
      });
    }
    return Boolean(v);
  };

  const evaluateSubmitGate = (): string[] => {
    const issues: string[] = [];
    if (piiFindings.length > 0) {
      issues.push(
        tr(
          `检测到 ${piiFindings.length} 处未脱敏的个人敏感信息（U4 隐私红线），请先点击「一键脱敏」再提交。`,
          `${piiFindings.length} unredacted PII item(s) detected (U4 privacy gate). Click One-Click Redact before submitting.`,
        ),
      );
    }
    const reqIds = Array.from(
      new Set([
        ...(template.submit_rule.required_section_ids || []),
        ...template.sections.filter((s) => s.required).map((s) => s.id),
      ]),
    );
    const missingSecs = reqIds.filter((id) => !isSectionFilled(id));
    if (missingSecs.length > 0) {
      const labels = missingSecs
        .map((id) => template.sections.find((s) => s.id === id)?.label || id)
        .join('、');
      issues.push(
        tr(`以下必填段尚未填写：${labels}`, `Required section(s) incomplete: ${labels}`),
      );
    }
    const minEv = template.submit_rule.min_evidence_count || 0;
    if (stationAllEvidence.length < minEv) {
      issues.push(
        tr(
          `真人证据不足：当前 ${stationAllEvidence.length} 条，本站最低要求 ${minEv} 条。`,
          `Insufficient real evidence: ${stationAllEvidence.length} attached, minimum required is ${minEv}.`,
        ),
      );
    }
    if (minEv > 0 && stationAllEvidence.length > 0 && !hasConfirmedOrExemptReceipt && template.station === 4) {
      issues.push(
        tr(
          '第 ④ 站验证需至少 1 条已确认 72h 受访者扫码回执，或由真人导师记录豁免。',
          'Station 4 validation requires at least 1 confirmed 72h QR receipt or a mentor exemption.',
        ),
      );
    }
    return issues;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
      {/* 隐藏文件上传控件（照片与录音 ASR） */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handlePhotoUpload}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        style={{ display: 'none' }}
        onChange={handleAudioAsrUpload}
      />

      {toast && (
        <div className="chip chip-evidence" role="status" style={{ alignSelf: 'flex-start' }}>
          <IconCheck size={14} />
          {toast}
        </div>
      )}

      {stationWarning && (
        <div
          className="chip chip-caution"
          role="alert"
          data-testid="station-status-warning"
          style={{ alignSelf: 'flex-start', whiteSpace: 'normal' }}
        >
          {stationWarning}
        </div>
      )}

      <div className="paper-sheet">
        {/* 画布顶部：站名 + 版本切换 + 操作按钮 */}
        <header className="sheet-header">
          <div>
            <div className="xs muted num">
              {tr(
                `第 ${String(template.station).padStart(2, '0')} 站`,
                `Station ${String(template.station).padStart(2, '0')}`,
              )}{' '}
              · {trackConfig.copy.mode_name}
            </div>
            <h1 className="h1" style={{ marginTop: 4 }} data-testid="canvas-template-title">
              {tplView.title}
            </h1>
            <p className="small muted" style={{ marginTop: 4 }} data-testid="canvas-template-intro">
              {tplView.intro}
            </p>
            {tplView.bodyEn && (
              <p className="xs muted" style={{ marginTop: 4 }} data-testid="canvas-template-body-en">
                {tplView.bodyEn}
              </p>
            )}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            {/* 保存状态指示：保存中 / 已保存 / 保存失败（重试） */}
            {saveStatus === 'saving' && (
              <span className="chip" role="status" data-testid="save-status" data-save-status="saving">
                保存中…
              </span>
            )}
            {saveStatus === 'saved' && (
              <span className="chip chip-evidence" role="status" data-testid="save-status" data-save-status="saved">
                <IconCheck size={13} />
                已保存
              </span>
            )}
            {saveStatus === 'error' && (
              <span
                className="chip chip-caution"
                role="alert"
                data-testid="save-status"
                data-save-status="error"
                style={{ whiteSpace: 'normal', flexWrap: 'wrap' }}
              >
                <span>保存失败{saveError ? `：${saveError}` : ''}</span>
                {onRetrySave && (
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    style={{ minHeight: 28, padding: '0 8px' }}
                    onClick={onRetrySave}
                    data-testid="save-retry-btn"
                  >
                    重试
                  </button>
                )}
              </span>
            )}

            {/* VersionSwitcher */}
            <div style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap' }}>
              {submissions.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  className={`btn btn-sm num ${sub.id === activeSub.id ? 'btn-ink' : 'btn-outline'}`}
                  onClick={() => onSelectVersion(sub.id)}
                  data-testid={`version-btn-v${sub.version}`}
                >
                  v{sub.version}
                </button>
              ))}
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={onCreateNewVersion}
                data-testid="new-version-btn"
              >
                <IconPlus size={15} />
                {trackConfig.copy.new_version_button}
              </button>
            </div>

            {submissions.length > 1 && (
              <button
                type="button"
                className={`btn btn-sm ${showDiff ? 'btn-ink' : 'btn-outline'}`}
                onClick={() => setShowDiff((v) => !v)}
                data-testid="toggle-diff-btn"
              >
                <IconDiff size={16} />
                {trackConfig.copy.diff_toggle_label}
              </button>
            )}

            {trackConfig.arkhe_integration.route_button_enabled && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={handleCopyToArkhe}
                data-testid="arkhe-route-btn"
              >
                <IconExternal size={15} />
                {trackConfig.arkhe_integration.button_label}
              </button>
            )}
          </div>
        </header>

        {/* 真人导师最新批注横幅 */}
        {activeSub.feedbacks.length > 0 && (
          <div
            style={{
              padding: 'var(--sp-3)',
              borderRadius: 'var(--r-card)',
              border: '2px solid var(--ink)',
              background: 'var(--paper)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            {activeSub.feedbacks.map((fb) => (
              <div key={fb.id}>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span className="chip">真人导师 · {fb.author_name}</span>
                  <span className="xs muted num">{fb.created_at}</span>
                  <span className="chip">
                    {fb.decision === 'pass'
                      ? '已通过'
                      : fb.decision === 'return'
                        ? '建议修改后再交'
                        : '批注'}
                  </span>
                </div>
                <p className="small" style={{ marginTop: 6 }}>
                  {fb.body}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* 版本差异对比视图 */}
        {showDiff && compareTarget && (
          <div className="diff-panel" data-testid="version-diff-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong>
                版本差异对照：v{compareTarget.version} → v{activeSub.version}
              </strong>
              <select
                className="select-compact"
                value={compareTarget.id}
                onChange={(e) => setCompareVersionId(e.target.value)}
                aria-label="选择对照版本"
              >
                {submissions
                  .filter((s) => s.id !== activeSub.id)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      对比 v{s.version}
                    </option>
                  ))}
              </select>
            </div>
            {template.sections.map((sec) => {
              const oldStr = formatDiffValue(compareTarget.content[sec.id]);
              const newStr = formatDiffValue(activeSub.content[sec.id]);
              const changed = oldStr !== newStr;
              return (
                <div key={sec.id} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <div className="xs muted">
                    {sec.label} {changed ? '（有改动）' : '（未变化）'}
                  </div>
                  <div className="diff-grid">
                    <div className="diff-old small" style={{ whiteSpace: 'pre-line' }}>
                      {oldStr}
                    </div>
                    <div className="diff-new small" style={{ whiteSpace: 'pre-line' }}>
                      {newStr}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* D11：第 ① 站 AI 前沿灵感画廊（20 个前沿领域 + 5 阶段 Vibe Coding 路线图，React.lazy 按需分包） */}
        {renderStation1GallerySection()}

        {/* D12：U4 隐私脱敏前置扫描横幅 */}
        <PiiGuardBanner
          findings={piiFindings}
          testIdPrefix="pii-canvas"
          onRedact={() => {
            const redacted = redactPiiObject(activeSub.content, locale);
            onUpdateContent(activeSub.id, redacted);
            setNewEvSpeaker((prev) => redactPiiObject(prev, locale));
            setNewEvText((prev) => redactPiiObject(prev, locale));
            setSubmitGateIssues([]);
            showNotice(tr('已一键脱敏全部敏感信息！', 'All detected PII has been redacted!'));
          }}
        />

        {/* D12：第 ④ 站分轨商业验证载体（A 轨集市收款对账卡 / B 轨与成人轨 4 周留存曲线） */}
        {template.station === 4 && (
          <Suspense fallback={<WarmPaperSkeleton compact label={tr('正在加载第 ④ 站商业验证工具…', 'Loading Station 4 validation tool…')} />}>
            <Station4ValidationTool
              projectId={projectId}
              trackConfig={trackConfig}
              activeSubmission={activeSub}
              onSyncToDraft={(nextContent) => onUpdateContent(activeSub.id, nextContent)}
            />
          </Suspense>
        )}

        {/* D9/D12：第 ⑤ 站交互式商业模式画布 + 12 个月三情景多币种现金流与 ArkheOS 压测 */}
        {bmcEnabledHere && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-3)' }} data-testid="bmc-studio-wrapper">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span className="xs muted">
                {tr(
                  '交互式商业模式画布与 12 个月现金流沙盘已就绪：先拆解假设、推演三情景现金流并设定止损线，再同步进草稿。',
                  'Business canvas & 12-month 3-scenario cashflow sandbox ready: map hypotheses, test scenarios, lock stop-loss, and sync to draft.',
                )}
              </span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setBmcOpen((v) => !v)}
                data-testid="bmc-toggle-btn"
              >
                {bmcOpen ? tr('收起商业模式画布', 'Collapse Canvas') : tr('展开商业模式画布', 'Expand Canvas')}
              </button>
            </div>
            {bmcOpen && (
              <Suspense fallback={<WarmPaperSkeleton compact label={tr('正在加载商业模式假设画布…', 'Loading Business Canvas…')} />}>
                <BusinessCanvasStudio
                  projectId={projectId}
                  trackConfig={trackConfig}
                  activeSubmission={activeSub}
                  projectSubmissions={projectSubmissions.length > 0 ? projectSubmissions : submissions}
                  onSyncToDraft={(nextContent) => {
                    onUpdateContent(activeSub.id, nextContent);
                    showNotice(trackConfig.businessCanvas.syncSuccessText);
                  }}
                />
              </Suspense>
            )}
            <Suspense fallback={<WarmPaperSkeleton compact label={tr('正在加载 12 个月三情景现金流沙盘…', 'Loading 12-month cashflow sandbox…')} />}>
              <CashflowSandbox
                projectId={projectId}
                projectTitle={projectTitle}
                activeSubmission={activeSub}
                onSyncToDraft={(nextContent) => onUpdateContent(activeSub.id, nextContent)}
                onAddDecisionEvidence={(ev) => onAddEvidence(activeSub.id, ev)}
              />
            </Suspense>
          </div>
        )}

        {/* 作品内容区：由 trackConfig.layout.task_presentation 决定单卡聚焦或全区块 */}
        {isSingleCardMode ? (
          <div className="task-card" key={currentStepSection.id} data-testid="junior-task-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span className="chip num">
                第 {taskStepIndex + 1} 步 / 共 {template.sections.length} 步
              </span>
              {trackConfig.layout.show_sample_button && template.sample && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setShowSample(true)}
                  data-testid="sample-btn"
                >
                  {trackConfig.copy.sample_button}
                </button>
              )}
            </div>

            {renderSectionEditor(currentStepSection)}

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
              <button
                type="button"
                className="btn btn-outline"
                disabled={taskStepIndex === 0}
                onClick={() => setTaskStepIndex((i) => Math.max(0, i - 1))}
              >
                上一步
              </button>
              {taskStepIndex < template.sections.length - 1 ? (
                <button
                  type="button"
                  className="btn btn-ink"
                  onClick={() => setTaskStepIndex((i) => Math.min(template.sections.length - 1, i + 1))}
                >
                  下一步
                </button>
              ) : (
                <span className="chip chip-evidence">所有步骤已完成</span>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--sp-4)' }}>
            {trackConfig.layout.show_sample_button && template.sample && (
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setShowSample(true)}
                >
                  {trackConfig.copy.sample_button}
                </button>
              </div>
            )}
            {template.sections.map((sec) => renderSectionEditor(sec))}
          </div>
        )}

        {/* 评审预演结果区 */}
        {previewError && (
          <div className="chip chip-caution" role="alert" data-testid="preview-error">
            {previewError}
          </div>
        )}
        {renderPreviewCard()}

        {/* 真提交门禁缺项提示 & 环线绕回指引 */}
        {submitGateIssues.length > 0 && (
          <div
            className="section-card"
            role="alert"
            style={{ background: 'var(--caution-wash)', borderColor: 'var(--caution-edge)' }}
            data-testid="submit-gate-alert"
          >
            <strong className="small" style={{ color: 'var(--caution-ink)' }}>
              {tr('提交前门禁校验未通过，请补齐以下项目：', 'Submission Gate Incomplete — Please resolve:')}
            </strong>
            <ul style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {submitGateIssues.map((issue, idx) => (
                <li key={idx} className="xs" style={{ color: 'var(--caution-ink)' }}>
                  • {issue}
                </li>
              ))}
            </ul>
            {loopbackPrompt && (
              <div
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingTop: 6, borderTop: '1px dashed var(--caution-edge)' }}
                data-testid="loopback-guide-banner"
              >
                <span className="xs" style={{ fontWeight: 700, color: 'var(--ink)' }}>
                  {loopbackPrompt}
                </span>
                {onSelectStation && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => onSelectStation(2)}
                    >
                      {tr('绕回第 02 站补访谈', 'Loop Back to Station 02')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => onSelectStation(3)}
                    >
                      {tr('绕回第 03 站改原型', 'Loop Back to Station 03')}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 底部提交门禁条（唯一主按钮使用 --signal） */}
        <footer
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            paddingTop: 'var(--sp-4)',
            borderTop: '1px solid var(--rule)',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="xs muted num">
              {tr(
                `当前版本 v${activeSub.version} · 本站真人证据 ${stationAllEvidence.length} / 最低要求 ${template.submit_rule.min_evidence_count} 条${hasConfirmedOrExemptReceipt ? ' · 72h 回执/豁免已满足' : ''}`,
                `Version v${activeSub.version} · Real evidence ${stationAllEvidence.length} / min ${template.submit_rule.min_evidence_count}${hasConfirmedOrExemptReceipt ? ' · Receipt/Exemption Ready' : ''}`,
              )}
            </span>
            {activeSub.preview_result && (
              <span className="xs muted">{trackConfig.copy.preview_locked_hint}</span>
            )}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-outline"
              disabled={Boolean(activeSub.preview_result) || previewLoading}
              onClick={handlePreview}
              data-testid="review-preview-btn"
            >
              <IconSpark size={18} />
              {activeSub.preview_result
                ? tr('本版已预演（改版解锁）', 'Previewed (Create New Version to Re-run)')
                : previewLoading
                  ? tr('预演中…', 'Previewing…')
                  : trackConfig.copy.preview_button}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting}
              onClick={async () => {
                const issues = evaluateSubmitGate();
                if (issues.length > 0) {
                  setSubmitGateIssues(issues);
                  if (template.station === 4 || stationAllEvidence.length < (template.submit_rule.min_evidence_count || 0)) {
                    const lbMsg = tr(
                      '已点亮地铁图「④ → ②/③ 环线绕回」：真实证据或验证未达标不是失败，先绕回第 ② 站补深访或第 ③ 站迭代原型！',
                      'Loopback activated on Metro Map (Station 4 → 2/3): insufficient evidence triggers a structured iteration loop!',
                    );
                    setLoopbackPrompt(lbMsg);
                    onTriggerLoopback?.(template.station, lbMsg);
                  }
                  return;
                }
                setSubmitGateIssues([]);
                setLoopbackPrompt(null);
                setSubmitting(true);
                setPreviewError(null);
                setStationWarning(null);
                try {
                  const warn = await onSubmitVersion(activeSub.id);
                  if (typeof warn === 'string' && warn) {
                    setStationWarning(warn);
                  }
                  showNotice(
                    tr(
                      `已提交 v${activeSub.version}，已进入真人导师共享批注队列`,
                      `Submitted v${activeSub.version} for mentor review`,
                    ),
                  );
                } catch (err) {
                  setPreviewError(err instanceof Error ? err.message : tr('提交作品失败', 'Submission failed'));
                } finally {
                  setSubmitting(false);
                }
              }}
              data-testid="submit-work-btn"
            >
              {submitting ? tr('提交中…', 'Submitting…') : trackConfig.copy.submit_button}
            </button>
          </div>
        </footer>
      </div>

      {/* Module C.5：第 ③④⑤ 站多消费者试卖沙盘（懒加载 + 配置驱动） */}
      {renderConsumerSandboxSection()}

      {/* Module B：受访者 72h 一次性扫码回执弹窗 */}
      {receiptModalState && (
        <ReceiptInviteModal
          receipt={receiptModalState.receipt}
          speakerLabel={receiptModalState.speakerLabel}
          originalQuote={receiptModalState.originalQuote}
          onClose={() => setReceiptModalState(null)}
          onOpenPublicPreview={
            onOpenPublicReceipt
              ? (token) => {
                  setReceiptModalState(null);
                  onOpenPublicReceipt(token);
                }
              : undefined
          }
        />
      )}

      {/* 示例弹窗（看看别人怎么做） */}
      {showSample && template.sample && (
        <div className="modal-backdrop" onClick={() => setShowSample(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 className="h2">{trackConfig.copy.sample_button}</h3>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowSample(false)}>
                关闭
              </button>
            </div>
            <p className="xs muted">示例用别的话题展示格式，写自己的项目时请填你真实访谈到的内容。</p>
            {Object.entries(template.sample).map(([k, v]) => (
              <div key={k} className="section-card">
                <div className="xs muted">{k}</div>
                <div className="small" style={{ whiteSpace: 'pre-line' }}>
                  {formatDiffValue(v)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
