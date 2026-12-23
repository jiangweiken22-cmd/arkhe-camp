import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { pb, TUTOR_API_URL } from '@/services/pb';
import {
  IconBook,
  IconCheck,
  IconClose,
  IconDoc,
  IconExternal,
  IconPlus,
  IconRefresh,
  IconSend,
  IconShieldCheck,
  IconSpark,
  IconStage,
  IconTarget,
} from '@/components/Icons';

// ==================== Props & Types ====================

export interface CourseUploadStudioPageProps {
  lang: 'zh' | 'en';
  role?: 'student' | 'mentor';
  userId?: string;
  initialTab?: 'upload' | 'mine' | 'review';
  onLaunchClassroom?: (sourceType: string, sourceId: string, customTopic?: string) => void;
}

type StudioTab = 'upload' | 'mine' | 'review';

type PillarId =
  | 'core_required'
  | 'elective'
  | 'knowledge_frontier'
  | 'cross_disciplinary'
  | 'case_seminar'
  | 'structured_debate'
  | 'lab_practicum';

type TrackId = 'track_a' | 'track_b' | 'track_c' | 'adult';

type GreenLicense = 'Original' | 'CC-BY-4.0' | 'MIT' | 'Apache-2.0' | 'BSD-3-Clause' | 'CC0-1.0';

interface QuizQuestionDraft {
  id: string;
  prompt_zh: string;
  prompt_en: string;
  options: [string, string, string, string];
  correct_index: number;
  explanation_zh: string;
  explanation_en: string;
}

interface ExternalReadingDraft {
  title: string;
  url: string;
  summary: string;
}

interface MissingGuideItem {
  code: string;
  severity: 'blocker' | 'recommended';
  label_zh: string;
  label_en: string;
  fix_tip_zh: string;
  fix_tip_en: string;
}

interface StructuredActItem {
  act?: number | string;
  title_zh?: string;
  title_en?: string;
  title?: string;
  focus_zh?: string;
  focus_en?: string;
  summary?: string;
  duration_minutes?: number;
}

interface TransformGuideResponse {
  readiness_score: number;
  passed_gate: boolean;
  missing_items: MissingGuideItem[];
  license_verdict: 'GREEN' | 'RED';
  transformed_blueprint?: {
    suggested_code?: string;
    structured_acts?: StructuredActItem[];
    suggested_hands_on_zh?: string;
    suggested_hands_on_en?: string;
    suggested_check_zh?: string;
    suggested_check_en?: string;
    suggested_quiz?: Array<{
      prompt_zh?: string;
      prompt_en?: string;
      question?: string;
      options?: string[];
      correct_index?: number;
      answer_index?: number;
      explanation_zh?: string;
      explanation_en?: string;
      explanation?: string;
    }>;
    classroom_ready?: boolean;
  };
}

interface UploadedVideoMeta {
  video_id: string;
  filename: string;
  video_url: string;
  size_bytes: number;
  mime_type: string;
}

interface StudioCourseRecord {
  id: string;
  code?: string;
  status: 'draft' | 'submitted' | 'published' | 'rejected';
  title_zh: string;
  title_en?: string;
  pillar_type: PillarId | string;
  department_id: string;
  age_tracks?: string[];
  difficulty?: number;
  duration_minutes?: number;
  prerequisites?: string[];
  raw_outline?: string;
  summary_zh?: string;
  summary_en?: string;
  hands_on_task_zh?: string;
  hands_on_task_en?: string;
  verification_check_zh?: string;
  verification_check_en?: string;
  quiz_questions?: QuizQuestionDraft[];
  video_url?: string | null;
  video_id?: string | null;
  license?: string;
  dco_signed?: boolean;
  readiness_score?: number;
  author_id?: string;
  author_name?: string;
  author_role?: string;
  review_note?: string | null;
  reviewed_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

// ==================== Constants ====================

const MAX_VIDEO_BYTES = 120 * 1024 * 1024;

const PILLARS: Array<{ id: PillarId; code: string; zh: string; en: string }> = [
  { id: 'core_required', code: 'REQ', zh: '必修课', en: 'Core Required' },
  { id: 'elective', code: 'ELV', zh: '自选课', en: 'Elective' },
  { id: 'knowledge_frontier', code: 'KNW', zh: '知识课：AI 前沿与硬核技术', en: 'Knowledge Frontier' },
  { id: 'cross_disciplinary', code: 'EXT', zh: '拓展课：跨学科视野', en: 'Cross-Disciplinary' },
  { id: 'case_seminar', code: 'SEM', zh: '讨论课：案例与论文研讨', en: 'Case & Paper Seminar' },
  { id: 'structured_debate', code: 'DEB', zh: '辩论课：逻辑与红蓝对抗', en: 'Structured Debate' },
  { id: 'lab_practicum', code: 'LAB', zh: '实验课：算法与实训靶场', en: 'Lab Practicum' },
];

const DEPARTMENTS: Array<{ id: string; zh: string; en: string }> = [
  { id: 'DEPT-01', zh: 'AI 算法原理与数学基座', en: 'AI Math & Core Foundations' },
  { id: 'DEPT-02', zh: '现代大模型、推理与后训练', en: 'LLMs, Reasoning & Post-Training' },
  { id: 'DEPT-03', zh: 'Agent 工程、MCP、RAG 与评测', en: 'Agent Harness, MCP, RAG & Evals' },
  { id: 'DEPT-04', zh: 'AI 系统、端侧推理、具身与多模态', en: 'AI Systems, Edge, Multimodal & Robotics' },
  { id: 'DEPT-05', zh: '精益创业、客户发现与 MVP 验证', en: 'Lean Venture, Mom Test & MVP' },
  { id: 'DEPT-06', zh: 'MBA 核心商学：经济、财务与定价', en: 'MBA Core: Economics, Finance & Pricing' },
  { id: 'DEPT-07', zh: '竞争战略、护城河与增长营销', en: 'Strategy, Moats & GTM Marketing' },
  { id: 'DEPT-08', zh: 'OPC 一人公司、独立产品与跨境出海', en: 'OPC, Indie Products & Cross-Border' },
  { id: 'DEPT-09', zh: '复杂系统、博弈论与科学计算', en: 'Complex Systems, Game Theory & AI4Science' },
  { id: 'DEPT-10', zh: '认知科学、科技史与设计叙事', en: 'Cognitive Science, Tech History & Design' },
  { id: 'DEPT-11', zh: '商法、知识产权、开源合规与治理', en: 'Law, IP, OSS Licensing & AI Governance' },
  { id: 'DEPT-12', zh: '批判性思维、案例研讨与对抗辩论', en: 'Critical Thinking, Case Study & Debate' },
];

const TRACKS: Array<{ id: TrackId; zh: string; en: string }> = [
  { id: 'track_a', zh: '9-11 岁启蒙', en: '9-11 Explorer' },
  { id: 'track_b', zh: '12-15 岁造物', en: '12-15 Builder' },
  { id: 'track_c', zh: '16-18 岁创始人', en: '16-18 Founder' },
  { id: 'adult', zh: '18+ 成人 / OPC', en: '18+ Adult / OPC' },
];

const GREEN_LICENSE_OPTIONS: Array<{ id: GreenLicense; labelZh: string; labelEn: string }> = [
  { id: 'Original', labelZh: 'Original (作者原创授权 ArkheCamp 教学使用)', labelEn: 'Original (Creator original work)' },
  { id: 'CC-BY-4.0', labelZh: 'CC-BY-4.0 (署名 4.0 国际许可，推荐讲义文本)', labelEn: 'CC-BY-4.0 (Recommended for text/slides)' },
  { id: 'MIT', labelZh: 'MIT (宽松代码许可，推荐实验与脚本)', labelEn: 'MIT (Recommended for code & labs)' },
  { id: 'Apache-2.0', labelZh: 'Apache-2.0 (含专利授权的宽松开源许可)', labelEn: 'Apache-2.0 (Permissive with patent grant)' },
  { id: 'BSD-3-Clause', labelZh: 'BSD-3-Clause (三条款宽松许可)', labelEn: 'BSD-3-Clause (Permissive)' },
  { id: 'CC0-1.0', labelZh: 'CC0-1.0 (公共领域奉献)', labelEn: 'CC0-1.0 (Public Domain Dedication)' },
];

const LINKED_LAB_OPTIONS: Array<{ id: string; zh: string; en: string }> = [
  { id: '', zh: '暂不绑定实验室', en: 'No linked lab' },
  { id: 'tokenizer', zh: 'tokenizer · 分词器实验室', en: 'tokenizer · Tokenizer Lab' },
  { id: 'attention', zh: 'attention · 注意力矩阵实验室', en: 'attention · Attention Lab' },
  { id: 'embedding', zh: 'embedding · 向量嵌入实验室', en: 'embedding · Embedding Lab' },
  { id: 'reasoning', zh: 'reasoning · 推理链实验室', en: 'reasoning · Reasoning Lab' },
  { id: 'micrograd', zh: 'micrograd · 自动微分实验室', en: 'micrograd · Micrograd Lab' },
  { id: 'rlvr', zh: 'rlvr · RLVR 强化学习沙盒', en: 'rlvr · RLVR Sandbox' },
  { id: 'kv_roofline', zh: 'kv_roofline · KV Cache 屋顶线', en: 'kv_roofline · KV Roofline' },
  { id: 'ai_margin', zh: 'ai_margin · AI 商业毛利台', en: 'ai_margin · AI Margin Lab' },
  { id: 'agent_eval', zh: 'agent_eval · Agent 评测靶场', en: 'agent_eval · Agent Eval Lab' },
  { id: 'arkhesim', zh: 'arkhesim · 复杂系统仿真', en: 'arkhesim · ArkheSim' },
  { id: 'build_bench', zh: 'build_bench · AI 造物台', en: 'build_bench · Build Bench' },
  { id: 'debate_arena', zh: 'debate_arena · 辩论对抗场', en: 'debate_arena · Debate Arena' },
  { id: 'seminar_studio', zh: 'seminar_studio · 案例论文研讨室', en: 'seminar_studio · Seminar Studio' },
];

// ==================== Helpers ====================

function createEmptyQuiz(idx: number): QuizQuestionDraft {
  return {
    id: `q_${idx + 1}_${Date.now()}`,
    prompt_zh: '',
    prompt_en: '',
    options: ['', '', '', ''],
    correct_index: 0,
    explanation_zh: '',
    explanation_en: '',
  };
}

function buildHeaders(
  lang: 'zh' | 'en',
  activeRole: 'student' | 'mentor',
  includeJson = true,
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Arkhe-Locale': lang === 'en' ? 'en-US' : 'zh-CN',
  };
  if (includeJson) {
    headers['Content-Type'] = 'application/json';
  }
  if (pb.authStore.token) {
    headers.Authorization = `Bearer ${pb.authStore.token}`;
  } else {
    headers['x-demo-role'] = activeRole;
  }
  return headers;
}

function resolveMediaUrl(url: string): string {
  if (!url) return '';
  if (/^(https?:|blob:|data:)/i.test(url)) return url;
  const base = TUTOR_API_URL.replace(/\/$/, '');
  return `${base}${url.startsWith('/') ? url : `/${url}`}`;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function extractApiError(res: Response, lang: 'zh' | 'en'): Promise<string> {
  try {
    const data = (await res.json()) as {
      error?: string | { code?: string; message?: string };
      message?: string;
    };
    if (typeof data.error === 'string') return data.error;
    if (data.error?.message) {
      return data.error.code ? `${data.error.code}: ${data.error.message}` : data.error.message;
    }
    if (data.message) return data.message;
  } catch {
    // ignore parse failure
  }
  return lang === 'en' ? `Request failed (HTTP ${res.status})` : `请求失败 (HTTP ${res.status})`;
}

// ==================== Component ====================

export const CourseUploadStudioPage: React.FC<CourseUploadStudioPageProps> = ({
  lang,
  role = 'student',
  userId,
  initialTab = 'upload',
  onLaunchClassroom,
}) => {
  const isEn = lang === 'en';
  const t = useCallback((zh: string, en: string) => (isEn ? en : zh), [isEn]);

  const isDemoMode = !pb.authStore.token;
  const [activeRole, setActiveRole] = useState<'student' | 'mentor'>(role);
  useEffect(() => {
    setActiveRole(role);
  }, [role]);

  const effectiveUserId = useMemo(() => {
    if (userId && userId.trim()) return userId.trim();
    const rec = pb.authStore.record as Record<string, unknown> | null;
    if (rec?.id) return String(rec.id);
    return activeRole === 'mentor' ? 'demo_mentor' : 'demo_student';
  }, [userId, activeRole]);

  const [activeTab, setActiveTab] = useState<StudioTab>(initialTab);

  // Form State (Tab 1)
  const [editingCourseId, setEditingCourseId] = useState<string | null>(null);
  const [titleZh, setTitleZh] = useState<string>('');
  const [titleEn, setTitleEn] = useState<string>('');
  const [pillarType, setPillarType] = useState<PillarId>('knowledge_frontier');
  const [departmentId, setDepartmentId] = useState<string>('DEPT-02');
  const [ageTracks, setAgeTracks] = useState<TrackId[]>(['track_b', 'track_c']);
  const [difficulty, setDifficulty] = useState<number>(3);
  const [durationMinutes, setDurationMinutes] = useState<number>(45);
  const [linkedLabId, setLinkedLabId] = useState<string>('');
  const [prerequisitesText, setPrerequisitesText] = useState<string>('');
  const [tagsText, setTagsText] = useState<string>('');
  const [rawOutline, setRawOutline] = useState<string>('');
  const [outcomesZhText, setOutcomesZhText] = useState<string>('');
  const [outcomesEnText, setOutcomesEnText] = useState<string>('');
  const [handsOnZh, setHandsOnZh] = useState<string>('');
  const [handsOnEn, setHandsOnEn] = useState<string>('');
  const [checkZh, setCheckZh] = useState<string>('');
  const [checkEn, setCheckEn] = useState<string>('');
  const [quizList, setQuizList] = useState<QuizQuestionDraft[]>(() => [
    createEmptyQuiz(0),
    createEmptyQuiz(1),
    createEmptyQuiz(2),
  ]);
  const [externalLinks, setExternalLinks] = useState<ExternalReadingDraft[]>([]);

  // Copyright & DCO
  const [license, setLicense] = useState<GreenLicense>('CC-BY-4.0');
  const [dcoSigned, setDcoSigned] = useState<boolean>(false);

  // Video Uploader State
  const [uploadedVideo, setUploadedVideo] = useState<UploadedVideoMeta | null>(null);
  const [uploadingVideo, setUploadingVideo] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Transformation Guide State
  const [runningGuide, setRunningGuide] = useState<boolean>(false);
  const [guideResult, setGuideResult] = useState<TransformGuideResponse | null>(null);
  const [appliedBlueprintTick, setAppliedBlueprintTick] = useState<boolean>(false);

  // Save / Submit state
  const [savingStatus, setSavingStatus] = useState<'draft' | 'submitted' | null>(null);
  const [lastSavedCourseId, setLastSavedCourseId] = useState<string | null>(null);

  // Tab 2: My Submissions
  const [myCourses, setMyCourses] = useState<StudioCourseRecord[]>([]);
  const [loadingMine, setLoadingMine] = useState<boolean>(false);
  const [mineStatusFilter, setMineStatusFilter] = useState<'all' | 'draft' | 'submitted' | 'published' | 'rejected'>('all');

  // Tab 3: Mentor Review Queue
  const [reviewQueue, setReviewQueue] = useState<StudioCourseRecord[]>([]);
  const [loadingReview, setLoadingReview] = useState<boolean>(false);
  const [reviewStatusFilter, setReviewStatusFilter] = useState<'submitted' | 'published' | 'rejected' | 'all'>('submitted');
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  // Feedback banner / toast
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const toastTimer = useRef<number | null>(null);
  const showToast = useCallback((kind: 'ok' | 'err', text: string) => {
    setToast({ kind, text });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 4600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  // Toggle age track
  const toggleTrack = (track: TrackId) => {
    setAgeTracks((prev) =>
      prev.includes(track) ? (prev.length > 1 ? prev.filter((x) => x !== track) : prev) : [...prev, track],
    );
  };

  // Quiz helpers
  const updateQuizField = (idx: number, patch: Partial<QuizQuestionDraft>) => {
    setQuizList((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const updateQuizOption = (qIdx: number, optIdx: number, val: string) => {
    setQuizList((prev) =>
      prev.map((q, i) => {
        if (i !== qIdx) return q;
        const nextOpts: [string, string, string, string] = [...q.options] as [string, string, string, string];
        nextOpts[optIdx] = val;
        return { ...q, options: nextOpts };
      }),
    );
  };

  // Real MP4/WebM Video Upload with XHR Progress
  const handleVideoFile = useCallback(
    (file: File | null) => {
      if (!file) return;
      setVideoError(null);

      const lowerName = file.name.toLowerCase();
      const validExt = lowerName.endsWith('.mp4') || lowerName.endsWith('.webm');
      const validMime =
        file.type === 'video/mp4' ||
        file.type === 'video/webm' ||
        (file.type === '' && validExt);

      if (!validExt || !validMime) {
        setVideoError(
          t(
            '仅支持 MP4 或 WebM 格式视频文件（自动校验文件魔数，拒绝脚本或可执行文件）。',
            'Only MP4 or WebM video files are accepted (magic bytes verified server-side).',
          ),
        );
        return;
      }

      if (file.size > MAX_VIDEO_BYTES) {
        setVideoError(
          t(
            `视频体积 ${formatBytes(file.size)} 超出 120 MB 上限，请先压缩后再上传。`,
            `Video size (${formatBytes(file.size)}) exceeds the 120 MB limit.`,
          ),
        );
        return;
      }

      setUploadingVideo(true);
      setUploadProgress(0);

      const formData = new FormData();
      formData.append('file', file, file.name);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${TUTOR_API_URL.replace(/\/$/, '')}/api/tutor/studio/upload-video`, true);

      const hdrs = buildHeaders(lang, activeRole, false);
      Object.entries(hdrs).forEach(([k, v]) => xhr.setRequestHeader(k, v));

      xhr.upload.onprogress = (evt) => {
        if (evt.lengthComputable && evt.total > 0) {
          setUploadProgress(Math.min(99, Math.round((evt.loaded / evt.total) * 100)));
        }
      };

      xhr.onload = () => {
        setUploadingVideo(false);
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const parsed = JSON.parse(xhr.responseText) as UploadedVideoMeta;
            setUploadProgress(100);
            setUploadedVideo(parsed);
            showToast(
              'ok',
              t(
                `视频上传成功（${formatBytes(parsed.size_bytes || file.size)}），已启用 Range 206 流式预览。`,
                `Video uploaded (${formatBytes(parsed.size_bytes || file.size)}). Range 206 streaming preview is ready.`,
              ),
            );
          } catch {
            setVideoError(t('上传返回格式解析失败', 'Failed to parse upload response'));
          }
        } else {
          let errText = t(`视频上传失败 (HTTP ${xhr.status})`, `Video upload failed (HTTP ${xhr.status})`);
          try {
            const parsed = JSON.parse(xhr.responseText) as {
              error?: string | { message?: string };
              message?: string;
            };
            if (typeof parsed.error === 'string') errText = parsed.error;
            else if (parsed.error?.message) errText = parsed.error.message;
            else if (parsed.message) errText = parsed.message;
          } catch {
            // keep default error
          }
          setVideoError(errText);
        }
      };

      xhr.onerror = () => {
        setUploadingVideo(false);
        setVideoError(
          t(
            '网络连接中断，无法上传到 Tutor 服务。请检查本地服务状态。',
            'Network error while uploading to the Tutor server.',
          ),
        );
      };

      xhr.send(formData);
    },
    [lang, activeRole, showToast, t],
  );

  // Interactive Transformation Guide
  const handleRunTransformGuide = async () => {
    if (!titleZh.trim() && !titleEn.trim()) {
      showToast('err', t('请先填写课程标题后再运行改造检测。', 'Enter a course title before running the transformation guide.'));
      return;
    }
    setRunningGuide(true);
    setAppliedBlueprintTick(false);
    try {
      const filledQuiz = quizList.filter((q) => q.prompt_zh.trim() || q.prompt_en.trim());
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/studio/transform-guide`, {
        method: 'POST',
        headers: buildHeaders(lang, activeRole, true),
        body: JSON.stringify({
          title_zh: titleZh.trim() || titleEn.trim(),
          title_en: titleEn.trim() || undefined,
          pillar_type: pillarType,
          department_id: departmentId,
          age_tracks: ageTracks,
          raw_outline: rawOutline.trim(),
          video_url: uploadedVideo?.video_url || undefined,
          license,
          dco_signed: dcoSigned,
          hands_on_task_zh: handsOnZh.trim() || undefined,
          verification_check_zh: checkZh.trim() || undefined,
          quiz_questions: filledQuiz,
        }),
      });
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      const data = (await res.json()) as TransformGuideResponse;
      setGuideResult(data);
      showToast(
        'ok',
        t(
          `课件检测完成：就绪度 ${data.readiness_score}/100`,
          `Transformation check completed: Readiness ${data.readiness_score}/100`,
        ),
      );
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('改造检测请求失败', 'Transformation guide failed'));
    } finally {
      setRunningGuide(false);
    }
  };

  // 1-Click Apply Blueprint Suggestions into Form
  const handleApplyBlueprint = () => {
    const bp = guideResult?.transformed_blueprint;
    if (!bp) return;

    if (bp.suggested_hands_on_zh && !handsOnZh.trim()) {
      setHandsOnZh(bp.suggested_hands_on_zh);
    } else if (bp.suggested_hands_on_zh) {
      setHandsOnZh(bp.suggested_hands_on_zh);
    }
    if (bp.suggested_hands_on_en) {
      setHandsOnEn(bp.suggested_hands_on_en);
    }
    if (bp.suggested_check_zh) {
      setCheckZh(bp.suggested_check_zh);
    }
    if (bp.suggested_check_en) {
      setCheckEn(bp.suggested_check_en);
    }
    if (Array.isArray(bp.structured_acts) && bp.structured_acts.length > 0 && rawOutline.trim().length < 40) {
      const formattedActs = bp.structured_acts
        .map((a, idx) => {
          const actTitle = (isEn ? a.title_en || a.title : a.title_zh || a.title) || `Act ${idx + 1}`;
          const actFocus = (isEn ? a.focus_en || a.summary : a.focus_zh || a.summary) || '';
          return `${idx + 1}. ${actTitle}${actFocus ? `: ${actFocus}` : ''}`;
        })
        .join('\n');
      setRawOutline(formattedActs);
    }
    if (Array.isArray(bp.suggested_quiz) && bp.suggested_quiz.length > 0) {
      const nextQuiz: QuizQuestionDraft[] = bp.suggested_quiz.slice(0, 5).map((q, idx) => {
        const opts = Array.isArray(q.options) ? q.options : [];
        return {
          id: `q_bp_${idx + 1}_${Date.now()}`,
          prompt_zh: q.prompt_zh || q.question || '',
          prompt_en: q.prompt_en || q.question || '',
          options: [opts[0] || '', opts[1] || '', opts[2] || '', opts[3] || ''],
          correct_index: typeof q.correct_index === 'number' ? q.correct_index : q.answer_index ?? 0,
          explanation_zh: q.explanation_zh || q.explanation || '',
          explanation_en: q.explanation_en || q.explanation || '',
        };
      });
      setQuizList(nextQuiz);
    }

    setAppliedBlueprintTick(true);
    showToast('ok', t('已将智能改造建议采纳至课程表单。', 'Applied transformation blueprint suggestions to the form.'));
  };

  // Save Draft or Submit for Mentor Review
  const handleSaveCourse = async (targetStatus: 'draft' | 'submitted') => {
    if (!titleZh.trim()) {
      showToast('err', t('请填写中文课程标题。', 'Please provide a course title.'));
      return;
    }
    if (targetStatus === 'submitted' && !dcoSigned) {
      showToast(
        'err',
        t(
          '提交审核前必须勾选 DCO 原创与开源合规声明。',
          'You must sign the DCO & Green License declaration before submitting for review.',
        ),
      );
      return;
    }

    setSavingStatus(targetStatus);
    try {
      const prerequisites = prerequisitesText
        .split(/[,，\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const tags = tagsText
        .split(/[,，\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const learningOutcomesZh = outcomesZhText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const learningOutcomesEn = outcomesEnText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      const cleanedQuiz = quizList.filter((q) => q.prompt_zh.trim() || q.prompt_en.trim());
      const cleanedLinks = externalLinks
        .filter((l) => l.title.trim() && l.url.trim())
        .map((l) => ({
          title: l.title.trim(),
          url: l.url.trim(),
          license: 'External-Link-Only',
          summary: l.summary.trim().slice(0, 200),
        }));

      const payload = {
        id: editingCourseId || undefined,
        user_id: effectiveUserId,
        status: targetStatus,
        title_zh: titleZh.trim(),
        title_en: titleEn.trim() || titleZh.trim(),
        pillar_type: pillarType,
        department_id: departmentId,
        age_tracks: ageTracks,
        difficulty,
        duration_minutes: durationMinutes,
        linked_lab_id: linkedLabId || null,
        prerequisites,
        tags,
        raw_outline: rawOutline.trim(),
        summary_zh: rawOutline.trim().slice(0, 220) || titleZh.trim(),
        summary_en: titleEn.trim() || titleZh.trim(),
        learning_outcomes_zh: learningOutcomesZh,
        learning_outcomes_en: learningOutcomesEn,
        hands_on_task_zh: handsOnZh.trim(),
        hands_on_task_en: handsOnEn.trim(),
        verification_check_zh: checkZh.trim(),
        verification_check_en: checkEn.trim(),
        quiz_questions: cleanedQuiz,
        video_id: uploadedVideo?.video_id || null,
        video_url: uploadedVideo?.video_url || null,
        license,
        dco_signed: dcoSigned,
        external_further_reading: cleanedLinks,
        readiness_score: guideResult?.readiness_score,
      };

      const res = await fetch(`${TUTOR_API_URL}/api/tutor/studio/courses`, {
        method: 'POST',
        headers: buildHeaders(lang, activeRole, true),
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      const data = (await res.json()) as { course?: StudioCourseRecord; id?: string };
      const savedId = data.course?.id || data.id || editingCourseId || null;
      setLastSavedCourseId(savedId);
      if (savedId) setEditingCourseId(savedId);

      showToast(
        'ok',
        targetStatus === 'submitted'
          ? t('课程已提交导师审核队列！审核通过后将自动进入千课库。', 'Submitted to the mentor review queue. Once approved, it joins the catalog.')
          : t('草稿已保存至我的上传记录。', 'Draft saved to My Submissions.'),
      );
      void fetchMyCourses();
      if (activeRole === 'mentor') void fetchReviewQueue();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('保存课程失败', 'Failed to save course'));
    } finally {
      setSavingStatus(null);
    }
  };

  // Fetch Tab 2: My Submissions
  const fetchMyCourses = useCallback(async () => {
    setLoadingMine(true);
    try {
      const params = new URLSearchParams({ mine: '1' });
      if (effectiveUserId) params.set('user_id', effectiveUserId);
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/studio/courses?${params.toString()}`, {
        method: 'GET',
        headers: buildHeaders(lang, activeRole, false),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { items?: StudioCourseRecord[]; courses?: StudioCourseRecord[] };
      setMyCourses(Array.isArray(data.items) ? data.items : Array.isArray(data.courses) ? data.courses : []);
    } catch {
      // ignore offline error
    } finally {
      setLoadingMine(false);
    }
  }, [effectiveUserId, lang, activeRole]);

  // Fetch Tab 3: Mentor Review Queue
  const fetchReviewQueue = useCallback(async () => {
    setLoadingReview(true);
    try {
      const params = new URLSearchParams();
      if (reviewStatusFilter !== 'all') params.set('status', reviewStatusFilter);
      const res = await fetch(`${TUTOR_API_URL}/api/tutor/studio/courses?${params.toString()}`, {
        method: 'GET',
        headers: buildHeaders(lang, 'mentor', false),
      });
      if (!res.ok) return;
      const data = (await res.json()) as { items?: StudioCourseRecord[]; courses?: StudioCourseRecord[] };
      setReviewQueue(Array.isArray(data.items) ? data.items : Array.isArray(data.courses) ? data.courses : []);
    } catch {
      // ignore offline error
    } finally {
      setLoadingReview(false);
    }
  }, [reviewStatusFilter, lang]);

  useEffect(() => {
    if (activeTab === 'mine') {
      void fetchMyCourses();
    } else if (activeTab === 'review') {
      void fetchReviewQueue();
    }
  }, [activeTab, fetchMyCourses, fetchReviewQueue]);

  // Load course back into Tab 1 editor
  const loadCourseIntoEditor = (course: StudioCourseRecord) => {
    setEditingCourseId(course.id);
    setLastSavedCourseId(course.id);
    setTitleZh(course.title_zh || '');
    setTitleEn(course.title_en || '');
    setPillarType((course.pillar_type as PillarId) || 'knowledge_frontier');
    setDepartmentId(course.department_id || 'DEPT-02');
    setAgeTracks(
      Array.isArray(course.age_tracks) && course.age_tracks.length > 0
        ? (course.age_tracks as TrackId[])
        : ['track_b', 'track_c'],
    );
    setDifficulty(course.difficulty || 3);
    setDurationMinutes(course.duration_minutes || 45);
    setPrerequisitesText((course.prerequisites || []).join(', '));
    setRawOutline(course.raw_outline || course.summary_zh || '');
    setHandsOnZh(course.hands_on_task_zh || '');
    setHandsOnEn(course.hands_on_task_en || '');
    setCheckZh(course.verification_check_zh || '');
    setCheckEn(course.verification_check_en || '');
    if (course.video_url) {
      setUploadedVideo({
        video_id: course.video_id || course.id,
        filename: course.video_url.split('/').pop() || 'uploaded-video.mp4',
        video_url: course.video_url,
        size_bytes: 0,
        mime_type: course.video_url.endsWith('.webm') ? 'video/webm' : 'video/mp4',
      });
    } else {
      setUploadedVideo(null);
    }
    if (course.license && GREEN_LICENSE_OPTIONS.some((l) => l.id === course.license)) {
      setLicense(course.license as GreenLicense);
    }
    setDcoSigned(Boolean(course.dco_signed));
    setActiveTab('upload');
    showToast('ok', t('已载入草稿到课程编辑器。', 'Loaded submission into the editor.'));
  };

  // Mentor review action
  const handleMentorReview = async (course: StudioCourseRecord, approve: boolean) => {
    setReviewingId(course.id);
    const note = (reviewNotes[course.id] ?? '').trim();
    if (!approve && !note) {
      showToast('err', t('退回修改时请填写具体的修改建议。', 'Provide a revision note when requesting changes.'));
      setReviewingId(null);
      return;
    }
    try {
      const res = await fetch(
        `${TUTOR_API_URL}/api/tutor/studio/courses/${encodeURIComponent(course.id)}/review`,
        {
          method: 'POST',
          headers: buildHeaders(lang, 'mentor', true),
          body: JSON.stringify({
            status: approve ? 'published' : 'rejected',
            review_note:
              note ||
              (approve
                ? t('符合双绿标开源合规与教学闭环要求，已发布至千课总库。', 'Meets green license and pedagogical standards. Published to catalog.')
                : ''),
          }),
        },
      );
      if (!res.ok) throw new Error(await extractApiError(res, lang));
      showToast(
        'ok',
        approve
          ? t(`已审核通过「${course.title_zh}」并发布至千课总库！`, `Approved "${course.title_en || course.title_zh}" and published to the catalog!`)
          : t(`已退回「${course.title_zh}」并附带导师修改意见。`, `Returned "${course.title_en || course.title_zh}" for revision.`),
      );
      await fetchReviewQueue();
      await fetchMyCourses();
    } catch (err) {
      showToast('err', err instanceof Error ? err.message : t('审校提交失败', 'Review action failed'));
    } finally {
      setReviewingId(null);
    }
  };

  const filteredMyCourses = useMemo(() => {
    if (mineStatusFilter === 'all') return myCourses;
    return myCourses.filter((c) => c.status === mineStatusFilter);
  }, [myCourses, mineStatusFilter]);

  const readinessScore = guideResult?.readiness_score ?? 0;
  const gaugeRadius = 42;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeOffset = gaugeCircumference * (1 - Math.max(0, Math.min(100, readinessScore)) / 100);
  const gaugeColor =
    readinessScore >= 80 ? '#1b7f56' : readinessScore >= 55 ? '#d98c16' : '#c84b15';

  const statusBadgeStyle = (st: StudioCourseRecord['status']) => {
    if (st === 'published') {
      return { bg: '#edf7f2', border: '#b7dfc9', ink: '#146343', zh: '已入千课库', en: 'Published' };
    }
    if (st === 'submitted') {
      return { bg: '#fef6e7', border: '#efd097', ink: '#8c5308', zh: '待导师审校', en: 'Submitted' };
    }
    if (st === 'rejected') {
      return { bg: '#fdebeb', border: '#f1b5b7', ink: '#b4232a', zh: '退回待修改', en: 'Revision Needed' };
    }
    return { bg: '#f3efe8', border: '#d6cec0', ink: '#52525b', zh: '草稿', en: 'Draft' };
  };

  return (
    <div className="ac-stu-root">
      <style>{`
        .ac-stu-root {
          color: var(--ink, #18181b);
          font-family: var(--font-sans);
          display: flex;
          flex-direction: column;
          gap: 16px;
        }
        .ac-stu-header {
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 14px;
          padding: 18px 20px;
          box-shadow: var(--shadow);
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .ac-stu-row {
          display: flex;
          flex-wrap: wrap;
          align-items: flex-start;
          justify-content: space-between;
          gap: 12px;
        }
        .ac-stu-eyebrow {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 700;
          padding: 3px 10px;
          border-radius: 999px;
          background: var(--signal-20, #fff4ed);
          border: 1px solid var(--signal-edge, #f3c8b2);
          color: var(--signal-ink, #a63c0e);
          width: fit-content;
        }
        .ac-stu-h1 {
          margin: 4px 0 0;
          font-size: 22px;
          font-weight: 800;
          letter-spacing: -0.015em;
        }
        .ac-stu-sub {
          margin: 4px 0 0;
          font-size: 13.5px;
          color: var(--ink-2, #52525b);
        }
        .ac-stu-tabs {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          border-top: 1px solid var(--rule, #e6e0d5);
          padding-top: 12px;
        }
        .ac-stu-tab {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 8px 14px;
          border-radius: 10px;
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          color: var(--ink-2, #52525b);
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          transition: all 140ms ease;
        }
        .ac-stu-tab.active {
          background: var(--ink, #18181b);
          border-color: var(--ink, #18181b);
          color: #ffffff;
        }
        .ac-stu-layout {
          display: grid;
          grid-template-columns: minmax(0, 1.5fr) minmax(320px, 0.95fr);
          gap: 16px;
          align-items: start;
        }
        @media (max-width: 1020px) {
          .ac-stu-layout {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .ac-stu-panel {
          background: var(--surface, #ffffff);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 14px;
          padding: 18px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .ac-stu-sticky {
          position: sticky;
          top: 14px;
        }
        @media (max-width: 1020px) {
          .ac-stu-sticky {
            position: static;
          }
        }
        .ac-stu-sec-title {
          font-size: 15px;
          font-weight: 800;
          margin: 0;
          display: flex;
          align-items: center;
          gap: 7px;
        }
        .ac-stu-grid-2 {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 12px;
        }
        @media (max-width: 680px) {
          .ac-stu-grid-2 {
            grid-template-columns: minmax(0, 1fr);
          }
        }
        .ac-stu-field {
          display: flex;
          flex-direction: column;
          gap: 5px;
          font-size: 12.5px;
          font-weight: 700;
          color: var(--ink-2, #52525b);
        }
        .ac-stu-input,
        .ac-stu-select,
        .ac-stu-textarea {
          width: 100%;
          padding: 9px 11px;
          border-radius: 9px;
          border: 1px solid var(--rule-2, #cdc5b7);
          background: var(--paper, #faf8f5);
          color: var(--ink, #18181b);
          font-size: 13.5px;
          font-weight: 400;
        }
        .ac-stu-input:focus,
        .ac-stu-select:focus,
        .ac-stu-textarea:focus {
          outline: none;
          border-color: var(--signal, #c84b15);
          background: var(--surface, #ffffff);
          box-shadow: var(--focus-ring);
        }
        .ac-stu-chip-row {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .ac-stu-chip {
          border: 1px solid var(--rule, #e6e0d5);
          background: var(--paper, #faf8f5);
          color: var(--ink-2, #52525b);
          border-radius: 8px;
          padding: 5px 10px;
          font-size: 12.5px;
          font-weight: 600;
          cursor: pointer;
        }
        .ac-stu-chip.active {
          background: var(--ai-core, #0f5c66);
          border-color: var(--ai-core, #0f5c66);
          color: #ffffff;
        }
        .ac-stu-dropzone {
          border: 2px dashed var(--rule-2, #cdc5b7);
          border-radius: 12px;
          background: var(--paper, #faf8f5);
          padding: 20px 16px;
          text-align: center;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 8px;
          cursor: pointer;
          transition: all 140ms ease;
        }
        .ac-stu-dropzone.active {
          border-color: var(--signal, #c84b15);
          background: var(--signal-20, #fff4ed);
        }
        .ac-stu-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 8px 13px;
          border-radius: 9px;
          border: 1px solid var(--rule-2, #cdc5b7);
          background: var(--surface, #ffffff);
          color: var(--ink, #18181b);
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: all 130ms ease;
        }
        .ac-stu-btn:hover:not(:disabled) {
          background: var(--paper, #faf8f5);
        }
        .ac-stu-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .ac-stu-btn-primary {
          background: var(--signal, #c84b15);
          border-color: var(--signal, #c84b15);
          color: #ffffff;
          font-weight: 700;
        }
        .ac-stu-btn-primary:hover:not(:disabled) {
          background: var(--signal-hover, #b03e0e);
          border-color: var(--signal-hover, #b03e0e);
          color: #ffffff;
        }
        .ac-stu-btn-teal {
          background: var(--ai-core, #0f5c66);
          border-color: var(--ai-core, #0f5c66);
          color: #ffffff;
          font-weight: 700;
        }
        .ac-stu-btn-teal:hover:not(:disabled) {
          background: #0b4951;
          color: #ffffff;
        }
        .ac-stu-btn-green {
          background: var(--evidence, #1b7f56);
          border-color: var(--evidence, #1b7f56);
          color: #ffffff;
          font-weight: 700;
        }
        .ac-stu-btn-green:hover:not(:disabled) {
          background: #146343;
          color: #ffffff;
        }
        .ac-stu-btn-danger {
          background: #fdebeb;
          border-color: #f1b5b7;
          color: #b4232a;
          font-weight: 700;
        }
        .ac-stu-quiz-card {
          background: var(--paper, #faf8f5);
          border: 1px solid var(--rule, #e6e0d5);
          border-radius: 10px;
          padding: 12px;
          display: flex;
          flex-direction: column;
          gap: 9px;
        }
        .ac-stu-warning {
          background: #fdebeb;
          border: 1px solid #f1b5b7;
          color: #8f1d22;
          border-radius: 10px;
          padding: 11px 13px;
          font-size: 12.5px;
          line-height: 1.55;
        }
        .ac-stu-badge {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 3px 9px;
          border-radius: 999px;
          font-size: 11.5px;
          font-weight: 700;
          border: 1px solid transparent;
        }
        .ac-stu-toast {
          position: fixed;
          right: 20px;
          bottom: 20px;
          z-index: 120;
          padding: 11px 16px;
          border-radius: 10px;
          font-size: 13px;
          font-weight: 700;
          box-shadow: var(--shadow-md);
          border: 1px solid transparent;
        }
        .ac-stu-toast.ok {
          background: var(--evidence-wash, #edf7f2);
          border-color: var(--evidence-edge, #b7dfc9);
          color: var(--evidence-ink, #146343);
        }
        .ac-stu-toast.err {
          background: #fdebeb;
          border-color: #f1b5b7;
          color: #b4232a;
        }
      `}</style>

      {/* ==================== Header ==================== */}
      <section className="ac-stu-header">
        <div className="ac-stu-row">
          <div>
            <span className="ac-stu-eyebrow">
              <IconSpark size={14} />
              {t('ArkheCamp 课程创作者与智能课件改造台', 'ArkheCamp Course Upload & Transformation Studio')}
            </span>
            <h1 className="ac-stu-h1">
              {t('上传课程视频与讲义，一键改造为可验收互动课件', 'Upload Courses & Video, Transform into Interactive Syllabus Units')}
            </h1>
            <p className="ac-stu-sub">
              {t(
                '支持 MP4/WebM 视频流式上传、SPDX 双绿标与 DCO 版权体检、互动课件改造向导，以及导师审校入千课总库。',
                'Upload MP4/WebM videos up to 120 MB, verify Green SPDX + DCO compliance, run the interactive transformation guide, and publish via mentor review.',
              )}
            </p>
          </div>

          {isDemoMode && (
            <div
              style={{
                display: 'inline-flex',
                background: 'var(--paper-2, #f3efe8)',
                border: '1px solid var(--rule, #e6e0d5)',
                borderRadius: 10,
                padding: 3,
                gap: 3,
              }}
            >
              <button
                type="button"
                className="ac-stu-btn"
                style={{
                  border: 'none',
                  background: activeRole === 'student' ? '#ffffff' : 'transparent',
                  padding: '6px 12px',
                }}
                onClick={() => setActiveRole('student')}
              >
                {t('学员创作者', 'Student Creator')}
              </button>
              <button
                type="button"
                className="ac-stu-btn"
                style={{
                  border: 'none',
                  background: activeRole === 'mentor' ? '#ffffff' : 'transparent',
                  padding: '6px 12px',
                }}
                onClick={() => setActiveRole('mentor')}
              >
                {t('导师审校视角', 'Mentor Reviewer')}
              </button>
            </div>
          )}
        </div>

        <div className="ac-stu-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'upload'}
            className={`ac-stu-tab ${activeTab === 'upload' ? 'active' : ''}`}
            onClick={() => setActiveTab('upload')}
          >
            <IconPlus size={14} />
            {t('1. 上传课程与视频 + 改造向导', '1. Upload & Transform Studio')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'mine'}
            className={`ac-stu-tab ${activeTab === 'mine' ? 'active' : ''}`}
            onClick={() => setActiveTab('mine')}
          >
            <IconDoc size={14} />
            {t('2. 我的上传记录', '2. My Submissions')}
            {myCourses.length > 0 && <span className="num">({myCourses.length})</span>}
          </button>
          {(activeRole === 'mentor' || isDemoMode) && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'review'}
              className={`ac-stu-tab ${activeTab === 'review' ? 'active' : ''}`}
              onClick={() => setActiveTab('review')}
            >
              <IconStage size={14} />
              {t('3. 导师审校发布台', '3. Mentor Review Queue')}
              {reviewQueue.length > 0 && <span className="num">({reviewQueue.length})</span>}
            </button>
          )}
        </div>
      </section>

      {/* ==================== TAB 1: Upload & Transform Studio ==================== */}
      {activeTab === 'upload' && (
        <div className="ac-stu-layout">
          {/* Left Column: Authoring Form + Video + Quiz */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Basic Academic Metadata */}
            <section className="ac-stu-panel">
              <div className="ac-stu-row" style={{ alignItems: 'center' }}>
                <h2 className="ac-stu-sec-title">
                  <IconBook size={16} />
                  {t('课程学术元数据', 'Course Academic Metadata')}
                </h2>
                {editingCourseId && (
                  <span
                    className="ac-stu-badge"
                    style={{ background: '#eaf5f6', borderColor: '#a7d4d9', color: '#0b4951' }}
                  >
                    {t(`正在编辑: ${editingCourseId}`, `Editing: ${editingCourseId}`)}
                    <button
                      type="button"
                      onClick={() => setEditingCourseId(null)}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                      aria-label="New course"
                    >
                      <IconClose size={12} />
                    </button>
                  </span>
                )}
              </div>

              <div className="ac-stu-grid-2">
                <label className="ac-stu-field">
                  <span>{t('课程中文标题 *', 'Course Title (Chinese) *')}</span>
                  <input
                    type="text"
                    className="ac-stu-input"
                    value={titleZh}
                    onChange={(e) => setTitleZh(e.target.value)}
                    placeholder={t('例如：手推缩放点积注意力与 KV Cache 显存测算', 'e.g. Scaled Dot-Product Attention & KV Cache Sizing')}
                  />
                </label>
                <label className="ac-stu-field">
                  <span>{t('课程英文标题', 'Course Title (English)')}</span>
                  <input
                    type="text"
                    className="ac-stu-input"
                    value={titleEn}
                    onChange={(e) => setTitleEn(e.target.value)}
                    placeholder="e.g. Scaled Dot-Product Attention & KV Cache Memory"
                  />
                </label>
              </div>

              <div className="ac-stu-grid-2">
                <label className="ac-stu-field">
                  <span>{t('所属课程柱 (7 大柱) *', 'Academic Pillar (7 Pillars) *')}</span>
                  <select
                    className="ac-stu-select"
                    value={pillarType}
                    onChange={(e) => setPillarType(e.target.value as PillarId)}
                  >
                    {PILLARS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {`${p.code} · ${isEn ? p.en : p.zh}`}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="ac-stu-field">
                  <span>{t('所属学科系 (12 系) *', 'Academic Department (12 Depts) *')}</span>
                  <select
                    className="ac-stu-select"
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                  >
                    {DEPARTMENTS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {`${d.id} · ${isEn ? d.en : d.zh}`}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="ac-stu-field">
                <span>{t('适用学段（可多选）*', 'Target Age Tracks (Multi-select) *')}</span>
                <div className="ac-stu-chip-row">
                  {TRACKS.map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      className={`ac-stu-chip ${ageTracks.includes(tr.id) ? 'active' : ''}`}
                      onClick={() => toggleTrack(tr.id)}
                    >
                      {isEn ? tr.en : tr.zh}
                    </button>
                  ))}
                </div>
              </div>

              <div className="ac-stu-grid-2">
                <div className="ac-stu-field">
                  <span>{t(`难度等级：L${difficulty} / 5`, `Difficulty: L${difficulty} / 5`)}</span>
                  <div className="ac-stu-chip-row">
                    {[1, 2, 3, 4, 5].map((lv) => (
                      <button
                        key={lv}
                        type="button"
                        className={`ac-stu-chip ${difficulty === lv ? 'active' : ''}`}
                        onClick={() => setDifficulty(lv)}
                      >
                        {`L${lv}`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="ac-stu-grid-2">
                  <label className="ac-stu-field">
                    <span>{t('建议时长 (分钟)', 'Duration (min)')}</span>
                    <input
                      type="number"
                      min={10}
                      max={240}
                      className="ac-stu-input"
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(Math.max(10, Number(e.target.value) || 45))}
                    />
                  </label>
                  <label className="ac-stu-field">
                    <span>{t('关联实验室', 'Linked Lab')}</span>
                    <select
                      className="ac-stu-select"
                      value={linkedLabId}
                      onChange={(e) => setLinkedLabId(e.target.value)}
                    >
                      {LINKED_LAB_OPTIONS.map((lab) => (
                        <option key={lab.id || 'none'} value={lab.id}>
                          {isEn ? lab.en : lab.zh}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </div>

              <div className="ac-stu-grid-2">
                <label className="ac-stu-field">
                  <span>{t('先修课程编号（逗号分隔）', 'Prerequisites (comma-separated codes)')}</span>
                  <input
                    type="text"
                    className="ac-stu-input"
                    value={prerequisitesText}
                    onChange={(e) => setPrerequisitesText(e.target.value)}
                    placeholder="KNW-01-004, KNW-01-012"
                  />
                </label>
                <label className="ac-stu-field">
                  <span>{t('主题标签（逗号分隔）', 'Tags (comma-separated)')}</span>
                  <input
                    type="text"
                    className="ac-stu-input"
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    placeholder="attention, kv-cache, pytorch"
                  />
                </label>
              </div>
            </section>

            {/* Real MP4/WebM Video Uploader */}
            <section className="ac-stu-panel">
              <div className="ac-stu-row" style={{ alignItems: 'center' }}>
                <h2 className="ac-stu-sec-title">
                  <IconTarget size={16} />
                  {t('教学视频上传与流式预览 (MP4 / WebM, <= 120 MB)', 'Course Video Upload & Streaming Preview (MP4 / WebM, <= 120 MB)')}
                </h2>
                {uploadedVideo && (
                  <button
                    type="button"
                    className="ac-stu-btn"
                    onClick={() => {
                      setUploadedVideo(null);
                      setUploadProgress(0);
                    }}
                  >
                    <IconClose size={13} />
                    {t('移除视频', 'Remove Video')}
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/webm,.mp4,.webm"
                style={{ display: 'none' }}
                onChange={(e) => {
                  handleVideoFile(e.target.files?.[0] || null);
                  e.target.value = '';
                }}
              />

              <div
                className={`ac-stu-dropzone ${dragActive ? 'active' : ''}`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  handleVideoFile(e.dataTransfer.files?.[0] || null);
                }}
              >
                <strong style={{ fontSize: 14 }}>
                  {uploadingVideo
                    ? t(`正在上传视频... ${uploadProgress}%`, `Uploading video... ${uploadProgress}%`)
                    : t('拖拽 MP4 / WebM 视频到此处，或点击选择本地文件', 'Drag & drop an MP4 / WebM video here, or click to select')}
                </strong>
                <span style={{ fontSize: 12.5, color: 'var(--ink-2, #52525b)' }}>
                  {t(
                    '仅上传你拥有完整版权的原创讲解或宽松开源许可视频；上传后服务端实时校验文件魔数并支持 HTTP 206 拖拽播放。',
                    'Upload only original or permissive-license videos. Server verifies file magic bytes and streams with HTTP 206 Range support.',
                  )}
                </span>
                {uploadingVideo && (
                  <div
                    style={{
                      width: '100%',
                      maxWidth: 360,
                      height: 8,
                      borderRadius: 999,
                      background: 'var(--paper-3, #ebe5db)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${uploadProgress}%`,
                        height: '100%',
                        background: 'var(--signal, #c84b15)',
                        transition: 'width 160ms ease',
                      }}
                    />
                  </div>
                )}
              </div>

              {videoError && <div className="ac-stu-warning">{videoError}</div>}

              {uploadedVideo && (
                <div
                  style={{
                    border: '1px solid var(--evidence-edge, #b7dfc9)',
                    background: 'var(--evidence-wash, #edf7f2)',
                    borderRadius: 12,
                    padding: 12,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, fontSize: 12.5 }}>
                    <span style={{ fontWeight: 700, color: 'var(--evidence-ink, #146343)' }}>
                      {uploadedVideo.filename}
                      {uploadedVideo.size_bytes > 0 ? ` · ${formatBytes(uploadedVideo.size_bytes)}` : ''}
                    </span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, color: 'var(--ink-2, #52525b)' }}>
                      {`${uploadedVideo.mime_type || 'video/mp4'} · Range 206 Ready`}
                    </span>
                  </div>
                  <video
                    controls
                    preload="metadata"
                    src={resolveMediaUrl(uploadedVideo.video_url)}
                    style={{ width: '100%', maxHeight: 320, borderRadius: 10, background: '#18181b' }}
                  />
                </div>
              )}
            </section>

            {/* Teaching Notes, Hands-On & Verification */}
            <section className="ac-stu-panel">
              <h2 className="ac-stu-sec-title">
                <IconDoc size={16} />
                {t('原始讲义大纲、动手任务与可验收检查', 'Raw Outline, Hands-On Task & Verification Check')}
              </h2>

              <label className="ac-stu-field">
                <span>{t('原始大纲 / 教学笔记 *', 'Raw Outline / Teaching Notes *')}</span>
                <textarea
                  rows={5}
                  className="ac-stu-textarea"
                  value={rawOutline}
                  onChange={(e) => setRawOutline(e.target.value)}
                  placeholder={t(
                    '粘贴你的课程大纲、核心公式、案例拆解或逐幕讲授要点；点击右侧「运行改造引导」可自动生成结构化互动分幕与测验草稿。',
                    'Paste your lecture outline, key derivations, case points, or teaching notes. Run the Transformation Guide on the right to generate structured interactive acts and quiz drafts.',
                  )}
                />
              </label>

              <div className="ac-stu-grid-2">
                <label className="ac-stu-field">
                  <span>{t('学习产出目标（中文，每行一条）', 'Learning Outcomes (Chinese, one per line)')}</span>
                  <textarea
                    rows={3}
                    className="ac-stu-textarea"
                    value={outcomesZhText}
                    onChange={(e) => setOutcomesZhText(e.target.value)}
                    placeholder={t('能手算缩放点积注意力矩阵\n能估算不同 batch size 下的 KV 显存', 'One concrete outcome per line')}
                  />
                </label>
                <label className="ac-stu-field">
                  <span>{t('学习产出目标（英文，每行一条）', 'Learning Outcomes (English, one per line)')}</span>
                  <textarea
                    rows={3}
                    className="ac-stu-textarea"
                    value={outcomesEnText}
                    onChange={(e) => setOutcomesEnText(e.target.value)}
                    placeholder="Derive scaled dot-product attention&#10;Compute KV cache memory footprint"
                  />
                </label>
              </div>

              <div className="ac-stu-grid-2">
                <label className="ac-stu-field">
                  <span>{t('动手实践任务（中文）', 'Hands-On Task (Chinese)')}</span>
                  <textarea
                    rows={3}
                    className="ac-stu-textarea"
                    value={handsOnZh}
                    onChange={(e) => setHandsOnZh(e.target.value)}
                    placeholder={t('明确学员要亲手跑什么实验、改什么参数或产出一份什么作品。', 'Specify what the learner builds, tests, or computes.')}
                  />
                </label>
                <label className="ac-stu-field">
                  <span>{t('动手实践任务（英文）', 'Hands-On Task (English)')}</span>
                  <textarea
                    rows={3}
                    className="ac-stu-textarea"
                    value={handsOnEn}
                    onChange={(e) => setHandsOnEn(e.target.value)}
                    placeholder="Define a concrete hands-on experiment or micro-artifact."
                  />
                </label>
              </div>

              <div className="ac-stu-grid-2">
                <label className="ac-stu-field">
                  <span>{t('可验收检查点（中文）', 'Verification Check (Chinese)')}</span>
                  <textarea
                    rows={3}
                    className="ac-stu-textarea"
                    value={checkZh}
                    onChange={(e) => setCheckZh(e.target.value)}
                    placeholder={t('说明如何用测试脚本、数据对照或同行评议验收任务达标。', 'How do we verify the learner achieved the outcome?')}
                  />
                </label>
                <label className="ac-stu-field">
                  <span>{t('可验收检查点（英文）', 'Verification Check (English)')}</span>
                  <textarea
                    rows={3}
                    className="ac-stu-textarea"
                    value={checkEn}
                    onChange={(e) => setCheckEn(e.target.value)}
                    placeholder="Specify a verifiable pass check, test case, or numeric evidence."
                  />
                </label>
              </div>
            </section>

            {/* 3-Question Quiz Builder */}
            <section className="ac-stu-panel">
              <div className="ac-stu-row" style={{ alignItems: 'center' }}>
                <h2 className="ac-stu-sec-title">
                  <IconCheck size={16} />
                  {t(`课堂诊断测验构建器 (${quizList.length} 题)`, `3-Question Quiz Builder (${quizList.length} Items)`)}
                </h2>
                <button
                  type="button"
                  className="ac-stu-btn"
                  onClick={() => setQuizList((prev) => [...prev, createEmptyQuiz(prev.length)])}
                >
                  <IconPlus size={14} />
                  {t('新增一题', 'Add Question')}
                </button>
              </div>

              {quizList.map((q, qIdx) => (
                <div key={q.id} className="ac-stu-quiz-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13 }}>{t(`第 ${qIdx + 1} 题`, `Question ${qIdx + 1}`)}</strong>
                    {quizList.length > 1 && (
                      <button
                        type="button"
                        className="ac-stu-btn"
                        style={{ padding: '4px 8px', fontSize: 12 }}
                        onClick={() => setQuizList((prev) => prev.filter((_, i) => i !== qIdx))}
                      >
                        <IconClose size={12} />
                        {t('删除', 'Remove')}
                      </button>
                    )}
                  </div>

                  <div className="ac-stu-grid-2">
                    <input
                      type="text"
                      className="ac-stu-input"
                      style={{ background: '#ffffff' }}
                      value={q.prompt_zh}
                      onChange={(e) => updateQuizField(qIdx, { prompt_zh: e.target.value })}
                      placeholder={t('题干（中文）', 'Question prompt (Chinese)')}
                    />
                    <input
                      type="text"
                      className="ac-stu-input"
                      style={{ background: '#ffffff' }}
                      value={q.prompt_en}
                      onChange={(e) => updateQuizField(qIdx, { prompt_en: e.target.value })}
                      placeholder={t('题干（英文，可选）', 'Question prompt (English, optional)')}
                    />
                  </div>

                  <div className="ac-stu-grid-2">
                    {(['A', 'B', 'C', 'D'] as const).map((letter, optIdx) => (
                      <div key={letter} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <input
                          type="radio"
                          name={`correct_${q.id}`}
                          checked={q.correct_index === optIdx}
                          onChange={() => updateQuizField(qIdx, { correct_index: optIdx })}
                          title={t('设为正确答案', 'Mark as correct answer')}
                          style={{ accentColor: '#1b7f56', cursor: 'pointer' }}
                        />
                        <span style={{ fontWeight: 700, fontSize: 12, width: 16 }}>{letter}</span>
                        <input
                          type="text"
                          className="ac-stu-input"
                          style={{ background: '#ffffff', padding: '7px 9px' }}
                          value={q.options[optIdx]}
                          onChange={(e) => updateQuizOption(qIdx, optIdx, e.target.value)}
                          placeholder={t(`选项 ${letter}`, `Option ${letter}`)}
                        />
                      </div>
                    ))}
                  </div>

                  <input
                    type="text"
                    className="ac-stu-input"
                    style={{ background: '#ffffff', padding: '7px 9px' }}
                    value={isEn ? q.explanation_en || q.explanation_zh : q.explanation_zh}
                    onChange={(e) =>
                      updateQuizField(
                        qIdx,
                        isEn ? { explanation_en: e.target.value } : { explanation_zh: e.target.value },
                      )
                    }
                    placeholder={t('解析说明：为什么正确选项成立，常见误区是什么', 'Explanation: why the correct option holds')}
                  />
                </div>
              ))}
            </section>

            {/* Optional Link-Only Further Reading */}
            <section className="ac-stu-panel">
              <div className="ac-stu-row" style={{ alignItems: 'center' }}>
                <h2 className="ac-stu-sec-title">
                  <IconExternal size={16} />
                  {t('延伸外部参考链接 (仅外链 · External-Link-Only)', 'External Further Reading (Link-Only)')}
                </h2>
                <button
                  type="button"
                  className="ac-stu-btn"
                  onClick={() => setExternalLinks((prev) => [...prev, { title: '', url: '', summary: '' }])}
                >
                  <IconPlus size={14} />
                  {t('添加外链', 'Add Link')}
                </button>
              </div>
              {externalLinks.length === 0 ? (
                <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-3, #71717a)' }}>
                  {t(
                    '如需引用 CC BY-NC、高校公开课或商业教材作为课后延伸阅读，请在此仅填写原始网址与一句话原创简介。',
                    'For CC BY-NC notes, university lectures, or third-party books, list only the original HTTPS link and a brief original summary here.',
                  )}
                </p>
              ) : (
                externalLinks.map((lnk, idx) => (
                  <div key={idx} className="ac-stu-quiz-card">
                    <div className="ac-stu-grid-2">
                      <input
                        type="text"
                        className="ac-stu-input"
                        style={{ background: '#ffffff' }}
                        value={lnk.title}
                        onChange={(e) =>
                          setExternalLinks((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)),
                          )
                        }
                        placeholder={t('参考资料名称', 'Reference title')}
                      />
                      <input
                        type="url"
                        className="ac-stu-input"
                        style={{ background: '#ffffff' }}
                        value={lnk.url}
                        onChange={(e) =>
                          setExternalLinks((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, url: e.target.value } : x)),
                          )
                        }
                        placeholder="https://..."
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        type="text"
                        className="ac-stu-input"
                        style={{ background: '#ffffff', flex: 1 }}
                        value={lnk.summary}
                        onChange={(e) =>
                          setExternalLinks((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, summary: e.target.value } : x)),
                          )
                        }
                        placeholder={t('一句话原创说明（<= 200 字）', 'One-sentence original summary (<= 200 chars)')}
                      />
                      <button
                        type="button"
                        className="ac-stu-btn"
                        onClick={() => setExternalLinks((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <IconClose size={13} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </section>
          </div>

          {/* Right Column: Compliance + Transformation Guide + Submit Actions */}
          <aside className="ac-stu-sticky" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Copyright & DCO Panel */}
            <section className="ac-stu-panel">
              <h2 className="ac-stu-sec-title">
                <IconShieldCheck size={16} />
                {t('版权合规与 DCO 声明', 'Copyright & DCO Compliance')}
              </h2>

              <label className="ac-stu-field">
                <span>{t('SPDX 绿标许可协议 *', 'SPDX Green License *')}</span>
                <select
                  className="ac-stu-select"
                  value={license}
                  onChange={(e) => setLicense(e.target.value as GreenLicense)}
                >
                  {GREEN_LICENSE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {isEn ? opt.labelEn : opt.labelZh}
                    </option>
                  ))}
                </select>
              </label>

              <div className="ac-stu-warning">
                <strong>{t('红线禁令（严格拦截）：', 'Strict Copyright Policy: ')}</strong>
                {t(
                  '严禁上传或搬运 CC BY-NC / CC BY-ND / GPL / AGPL 协议材料、受版权保护的第三方课程视频或商业付费教材原文。非绿标资源仅可写入「延伸外部参考链接 (Link-Only)」。',
                  'Uploading or copying CC BY-NC, CC BY-ND, GPL/AGPL, or copyrighted third-party course videos/textbooks is strictly forbidden. Put third-party references in External Further Reading (Link-Only).',
                )}
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 9,
                  padding: '10px 12px',
                  borderRadius: 10,
                  border: `1px solid ${dcoSigned ? '#b7dfc9' : '#cdc5b7'}`,
                  background: dcoSigned ? '#edf7f2' : 'var(--paper, #faf8f5)',
                  cursor: 'pointer',
                  fontSize: 12.5,
                  lineHeight: 1.5,
                }}
              >
                <input
                  type="checkbox"
                  checked={dcoSigned}
                  onChange={(e) => setDcoSigned(e.target.checked)}
                  style={{ width: 16, height: 16, marginTop: 2, accentColor: '#1b7f56', cursor: 'pointer' }}
                />
                <span>
                  <strong>{t('签署 DCO 开发者原创声明：', 'Sign DCO (Developer Certificate of Origin): ')}</strong>
                  {t(
                    '我确认所提交的文本、代码与视频为本人原创或源自已核验的兼容绿标开源项目，并同意以所选协议在 ArkheCamp 社区发布。',
                    'I certify that all submitted text, code, and video are my original work or adapted from verified compatible permissive sources under the selected license.',
                  )}
                </span>
              </label>
            </section>

            {/* Interactive Transformation Guide */}
            <section className="ac-stu-panel">
              <h2 className="ac-stu-sec-title">
                <IconSpark size={16} />
                {t('智能课件改造向导', 'Interactive Transformation Guide')}
              </h2>
              <p style={{ margin: 0, fontSize: 12.5, color: 'var(--ink-2, #52525b)', lineHeight: 1.55 }}>
                {t(
                  '运行合规体检并生成 ArkheCamp 标准分幕结构、动手实操任务、可验收检查与 3 道测验草稿。',
                  'Check copyright readiness and auto-generate structured acts, a hands-on step, a verification check, and 3 quiz drafts.',
                )}
              </p>

              <button
                type="button"
                className="ac-stu-btn ac-stu-btn-teal"
                disabled={runningGuide}
                onClick={() => void handleRunTransformGuide()}
              >
                <IconSpark size={15} />
                {runningGuide
                  ? t('正在分析与生成改造方案...', 'Analyzing & generating guide...')
                  : t('检测合规并生成改造引导', 'Run Transformation Guide')}
              </button>

              {guideResult && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {/* Readiness Gauge */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 14,
                      padding: 12,
                      borderRadius: 12,
                      background: 'var(--paper, #faf8f5)',
                      border: '1px solid var(--rule, #e6e0d5)',
                    }}
                  >
                    <svg width="96" height="96" viewBox="0 0 100 100" aria-label={`Readiness ${readinessScore}`}>
                      <circle
                        cx="50"
                        cy="50"
                        r={gaugeRadius}
                        fill="none"
                        stroke="#e6e0d5"
                        strokeWidth="8"
                      />
                      <circle
                        cx="50"
                        cy="50"
                        r={gaugeRadius}
                        fill="none"
                        stroke={gaugeColor}
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeDasharray={gaugeCircumference}
                        strokeDashoffset={gaugeOffset}
                        transform="rotate(-90 50 50)"
                      />
                      <text
                        x="50"
                        y="50"
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize="22"
                        fontWeight="800"
                        fill="#18181b"
                      >
                        {readinessScore}
                      </text>
                    </svg>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <strong style={{ fontSize: 14 }}>
                        {t('课件就绪度评分 (0-100)', 'Readiness Score (0-100)')}
                      </strong>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        <span
                          className="ac-stu-badge"
                          style={
                            guideResult.passed_gate
                              ? { background: '#edf7f2', borderColor: '#b7dfc9', color: '#146343' }
                              : { background: '#fef6e7', borderColor: '#efd097', color: '#8c5308' }
                          }
                        >
                          {guideResult.passed_gate
                            ? t('达到提审门槛', 'Passed Gate')
                            : t('需补齐阻断项', 'Needs Fixes')}
                        </span>
                        <span
                          className="ac-stu-badge"
                          style={
                            guideResult.license_verdict === 'GREEN'
                              ? { background: '#edf7f2', borderColor: '#b7dfc9', color: '#146343' }
                              : { background: '#fdebeb', borderColor: '#f1b5b7', color: '#b4232a' }
                          }
                        >
                          {`License: ${guideResult.license_verdict}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Checklist: Blocker vs Recommended */}
                  {guideResult.missing_items && guideResult.missing_items.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                      <strong style={{ fontSize: 12.5 }}>
                        {t(
                          `待优化清单 (${guideResult.missing_items.length} 项)`,
                          `Checklist (${guideResult.missing_items.length} items)`,
                        )}
                      </strong>
                      {guideResult.missing_items.map((item) => {
                        const isBlocker = item.severity === 'blocker';
                        return (
                          <div
                            key={item.code}
                            style={{
                              padding: '9px 11px',
                              borderRadius: 9,
                              background: isBlocker ? '#fdebeb' : '#fef6e7',
                              border: `1px solid ${isBlocker ? '#f1b5b7' : '#efd097'}`,
                              fontSize: 12.5,
                            }}
                          >
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                              <strong style={{ color: isBlocker ? '#b4232a' : '#8c5308' }}>
                                {isEn ? item.label_en : item.label_zh}
                              </strong>
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 800,
                                  textTransform: 'uppercase',
                                  color: isBlocker ? '#b4232a' : '#8c5308',
                                }}
                              >
                                {isBlocker ? t('阻断项', 'Blocker') : t('建议项', 'Recommended')}
                              </span>
                            </div>
                            <div style={{ marginTop: 4, color: 'var(--ink-2, #52525b)' }}>
                              {isEn ? item.fix_tip_en : item.fix_tip_zh}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Transformed Blueprint Preview + 1-Click Apply */}
                  {guideResult.transformed_blueprint && (
                    <div
                      style={{
                        border: '1px solid var(--ai-core-edge, #a7d4d9)',
                        background: 'var(--ai-core-wash, #eaf5f6)',
                        borderRadius: 11,
                        padding: 12,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        fontSize: 12.5,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <strong style={{ color: 'var(--ai-core-ink, #0b4951)' }}>
                          {t('ArkheCamp 结构化改造蓝图', 'Transformed Classroom Blueprint')}
                        </strong>
                        {guideResult.transformed_blueprint.suggested_code && (
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, fontWeight: 700 }}>
                            {guideResult.transformed_blueprint.suggested_code}
                          </span>
                        )}
                      </div>

                      {Array.isArray(guideResult.transformed_blueprint.structured_acts) &&
                        guideResult.transformed_blueprint.structured_acts.length > 0 && (
                          <ol style={{ margin: 0, paddingLeft: 18, listStyle: 'decimal', display: 'flex', flexDirection: 'column', gap: 4 }}>
                            {guideResult.transformed_blueprint.structured_acts.map((act, idx) => (
                              <li key={idx}>
                                <strong>{(isEn ? act.title_en || act.title : act.title_zh || act.title) || `Act ${idx + 1}`}</strong>
                                {(isEn ? act.focus_en || act.summary : act.focus_zh || act.summary)
                                  ? ` · ${isEn ? act.focus_en || act.summary : act.focus_zh || act.summary}`
                                  : ''}
                              </li>
                            ))}
                          </ol>
                        )}

                      <button
                        type="button"
                        className="ac-stu-btn ac-stu-btn-green"
                        onClick={handleApplyBlueprint}
                      >
                        <IconCheck size={14} />
                        {appliedBlueprintTick
                          ? t('已采纳到表单', 'Applied to Form')
                          : t('采纳到表单', 'Apply Suggestions')}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Primary Save / Submit / Preview Actions */}
            <section className="ac-stu-panel">
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <button
                  type="button"
                  className="ac-stu-btn"
                  disabled={savingStatus !== null}
                  onClick={() => void handleSaveCourse('draft')}
                >
                  <IconDoc size={14} />
                  {savingStatus === 'draft' ? t('正在保存草稿...', 'Saving draft...') : t('保存草稿', 'Save Draft')}
                </button>

                <button
                  type="button"
                  className="ac-stu-btn ac-stu-btn-primary"
                  disabled={savingStatus !== null}
                  onClick={() => void handleSaveCourse('submitted')}
                >
                  <IconSend size={14} />
                  {savingStatus === 'submitted'
                    ? t('正在提交审核...', 'Submitting...')
                    : t('提交导师审核', 'Submit for Review')}
                </button>

                {onLaunchClassroom && (
                  <button
                    type="button"
                    className="ac-stu-btn"
                    style={{
                      background: 'var(--ai-core-wash, #eaf5f6)',
                      borderColor: 'var(--ai-core-edge, #a7d4d9)',
                      color: 'var(--ai-core-ink, #0b4951)',
                    }}
                    onClick={() =>
                      onLaunchClassroom(
                        'custom_topic',
                        lastSavedCourseId || 'studio_preview',
                        (isEn ? titleEn || titleZh : titleZh || titleEn) || t('自定义上传课程预览', 'Uploaded Course Preview'),
                      )
                    }
                  >
                    <IconSpark size={14} />
                    {t('预览 OpenMAIC 沉浸课堂', 'Preview in Classroom')}
                  </button>
                )}
              </div>
            </section>
          </aside>
        </div>
      )}

      {/* ==================== TAB 2: My Submissions ==================== */}
      {activeTab === 'mine' && (
        <section className="ac-stu-panel">
          <div className="ac-stu-row" style={{ alignItems: 'center' }}>
            <div>
              <h2 className="ac-stu-sec-title">{t('我的上传记录', 'My Submissions')}</h2>
              <p className="ac-stu-sub">
                {t('追踪草稿、审校进度、导师修改意见与已入库状态。', 'Track your drafts, review statuses, mentor feedback, and published catalog units.')}
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, alignItems: 'center' }}>
              {(['all', 'draft', 'submitted', 'published', 'rejected'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`ac-stu-chip ${mineStatusFilter === st ? 'active' : ''}`}
                  onClick={() => setMineStatusFilter(st)}
                >
                  {st === 'all'
                    ? t('全部', 'All')
                    : st === 'draft'
                      ? t('草稿', 'Draft')
                      : st === 'submitted'
                        ? t('审校中', 'Submitted')
                        : st === 'published'
                          ? t('已发布', 'Published')
                          : t('待修改', 'Rejected')}
                </button>
              ))}
              <button type="button" className="ac-stu-btn" onClick={() => void fetchMyCourses()}>
                <IconRefresh size={14} />
                {t('刷新', 'Refresh')}
              </button>
            </div>
          </div>

          {loadingMine && myCourses.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--ink-2, #52525b)' }}>
              {t('正在读取我的课程上传记录...', 'Loading your submissions...')}
            </div>
          ) : filteredMyCourses.length === 0 ? (
            <div
              style={{
                padding: 32,
                textAlign: 'center',
                borderRadius: 12,
                border: '1px dashed var(--rule-2, #cdc5b7)',
                background: 'var(--paper, #faf8f5)',
                color: 'var(--ink-2, #52525b)',
              }}
            >
              <p style={{ margin: '0 0 10px' }}>
                {t('暂无符合条件的课程提交记录。', 'No submissions found for this filter.')}
              </p>
              <button
                type="button"
                className="ac-stu-btn ac-stu-btn-primary"
                onClick={() => setActiveTab('upload')}
              >
                <IconPlus size={14} />
                {t('立即创建课程', 'Create a Course')}
              </button>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))', gap: 14 }}>
              {filteredMyCourses.map((course) => {
                const badge = statusBadgeStyle(course.status);
                return (
                  <article
                    key={course.id}
                    style={{
                      border: '1px solid var(--rule, #e6e0d5)',
                      borderRadius: 12,
                      padding: 15,
                      background: 'var(--paper, #faf8f5)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                      <span
                        className="ac-stu-badge"
                        style={{ background: badge.bg, borderColor: badge.border, color: badge.ink }}
                      >
                        {isEn ? badge.en : badge.zh}
                      </span>
                      <span
                        className="ac-stu-badge"
                        style={{ background: '#ffffff', borderColor: '#e6e0d5', color: '#52525b' }}
                      >
                        {course.department_id}
                      </span>
                      {typeof course.readiness_score === 'number' && (
                        <span
                          className="ac-stu-badge num"
                          style={{ background: '#eaf5f6', borderColor: '#a7d4d9', color: '#0b4951' }}
                        >
                          {t(`就绪度 ${course.readiness_score}`, `Score ${course.readiness_score}`)}
                        </span>
                      )}
                      {course.license && (
                        <span
                          className="ac-stu-badge"
                          style={{ background: '#edf7f2', borderColor: '#b7dfc9', color: '#146343' }}
                        >
                          {course.license}
                        </span>
                      )}
                    </div>

                    <div>
                      <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 800 }}>
                        {isEn ? course.title_en || course.title_zh : course.title_zh}
                      </h3>
                      {course.raw_outline && (
                        <p style={{ margin: '5px 0 0', fontSize: 13, color: 'var(--ink-2, #52525b)', lineHeight: 1.5 }}>
                          {course.raw_outline.slice(0, 140)}
                          {course.raw_outline.length > 140 ? '...' : ''}
                        </p>
                      )}
                    </div>

                    {course.review_note && (
                      <div
                        style={{
                          padding: '9px 11px',
                          borderRadius: 9,
                          background: '#ffffff',
                          borderLeft: `3px solid ${course.status === 'rejected' ? '#b4232a' : '#1b7f56'}`,
                          fontSize: 12.5,
                          color: 'var(--ink-2, #52525b)',
                        }}
                      >
                        <strong>{t('导师审校评语：', 'Mentor Review Note: ')}</strong>
                        {course.review_note}
                      </div>
                    )}

                    {course.video_url && (
                      <video
                        controls
                        preload="metadata"
                        src={resolveMediaUrl(course.video_url)}
                        style={{ width: '100%', maxHeight: 200, borderRadius: 9, background: '#18181b' }}
                      />
                    )}

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 'auto', paddingTop: 6 }}>
                      <button
                        type="button"
                        className="ac-stu-btn"
                        onClick={() => loadCourseIntoEditor(course)}
                      >
                        {t('载入编辑器修改', 'Edit in Studio')}
                      </button>
                      {onLaunchClassroom && (
                        <button
                          type="button"
                          className="ac-stu-btn ac-stu-btn-teal"
                          onClick={() =>
                            onLaunchClassroom(
                              'custom_topic',
                              course.id,
                              isEn ? course.title_en || course.title_zh : course.title_zh,
                            )
                          }
                        >
                          <IconSpark size={14} />
                          {t('沉浸课堂预览', 'Classroom Preview')}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ==================== TAB 3: Mentor Review Queue ==================== */}
      {activeTab === 'review' && (
        <section className="ac-stu-panel">
          <div className="ac-stu-row" style={{ alignItems: 'center' }}>
            <div>
              <h2 className="ac-stu-sec-title">
                <IconStage size={16} />
                {t('导师审校发布台', 'Mentor Course Review & Publishing Queue')}
              </h2>
              <p className="ac-stu-sub">
                {t(
                  '核验上传视频、改造就绪度、SPDX 绿标与 DCO 签署情况；通过后将立即进入千课总库供全平台检索。',
                  'Inspect video playback, readiness scores, SPDX green license, and DCO compliance. Approved courses appear in the catalog immediately.',
                )}
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, alignItems: 'center' }}>
              {(['submitted', 'published', 'rejected', 'all'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`ac-stu-chip ${reviewStatusFilter === st ? 'active' : ''}`}
                  onClick={() => setReviewStatusFilter(st)}
                >
                  {st === 'submitted'
                    ? t('待审校', 'Pending Review')
                    : st === 'published'
                      ? t('已上架', 'Published')
                      : st === 'rejected'
                        ? t('已退回', 'Returned')
                        : t('全部', 'All')}
                </button>
              ))}
              <button type="button" className="ac-stu-btn" onClick={() => void fetchReviewQueue()}>
                <IconRefresh size={14} />
                {t('刷新队列', 'Refresh Queue')}
              </button>
            </div>
          </div>

          {activeRole !== 'mentor' && isDemoMode && (
            <div
              style={{
                padding: '10px 14px',
                borderRadius: 10,
                background: '#fef6e7',
                border: '1px solid #efd097',
                color: '#8c5308',
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <span>
                {t(
                  '当前为学员演示视角，切换到导师审校视角后即可直接执行「审核通过」或「退回修改」。',
                  'You are in Student demo mode. Switch to Mentor Reviewer mode to approve or request revisions.',
                )}
              </span>
              <button
                type="button"
                className="ac-stu-btn ac-stu-btn-primary"
                onClick={() => setActiveRole('mentor')}
              >
                {t('切换导师视角', 'Switch to Mentor')}
              </button>
            </div>
          )}

          {loadingReview && reviewQueue.length === 0 ? (
            <div style={{ fontSize: 13, color: 'var(--ink-2, #52525b)' }}>
              {t('正在加载审校队列...', 'Loading review queue...')}
            </div>
          ) : reviewQueue.length === 0 ? (
            <div
              style={{
                padding: 32,
                textAlign: 'center',
                borderRadius: 12,
                border: '1px dashed var(--rule-2, #cdc5b7)',
                background: 'var(--paper, #faf8f5)',
                color: 'var(--ink-2, #52525b)',
              }}
            >
              {t('当前筛选状态下暂无待审课程。', 'No courses in this review queue.')}
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {reviewQueue.map((course) => {
                const badge = statusBadgeStyle(course.status);
                const busy = reviewingId === course.id;
                return (
                  <article
                    key={course.id}
                    style={{
                      border: '1px solid var(--rule, #e6e0d5)',
                      borderRadius: 12,
                      padding: 16,
                      background: 'var(--paper, #faf8f5)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 12,
                    }}
                  >
                    <div className="ac-stu-row" style={{ alignItems: 'center' }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        <span
                          className="ac-stu-badge"
                          style={{ background: badge.bg, borderColor: badge.border, color: badge.ink }}
                        >
                          {isEn ? badge.en : badge.zh}
                        </span>
                        <span className="ac-stu-badge" style={{ background: '#ffffff', borderColor: '#e6e0d5', color: '#18181b' }}>
                          {`${course.pillar_type} · ${course.department_id}`}
                        </span>
                        <span
                          className="ac-stu-badge"
                          style={{ background: '#edf7f2', borderColor: '#b7dfc9', color: '#146343' }}
                        >
                          <IconShieldCheck size={12} />
                          {`${course.license || 'CC-BY-4.0'} · ${course.dco_signed ? 'DCO Signed' : 'DCO Missing'}`}
                        </span>
                        {typeof course.readiness_score === 'number' && (
                          <span
                            className="ac-stu-badge num"
                            style={{ background: '#eaf5f6', borderColor: '#a7d4d9', color: '#0b4951' }}
                          >
                            {t(`改造评分 ${course.readiness_score}/100`, `Readiness ${course.readiness_score}/100`)}
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: 12, color: 'var(--ink-3, #71717a)' }}>
                        {t(
                          `作者：${course.author_name || course.author_id || '社区创作者'}`,
                          `Creator: ${course.author_name || course.author_id || 'Community Creator'}`,
                        )}
                      </span>
                    </div>

                    <div>
                      <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 800 }}>
                        {isEn ? course.title_en || course.title_zh : course.title_zh}
                      </h3>
                      {course.raw_outline && (
                        <p style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--ink-2, #52525b)', whiteSpace: 'pre-wrap' }}>
                          {course.raw_outline}
                        </p>
                      )}
                    </div>

                    <div className="ac-stu-grid-2">
                      {course.hands_on_task_zh && (
                        <div style={{ padding: 10, borderRadius: 9, background: '#ffffff', border: '1px solid #e6e0d5', fontSize: 12.5 }}>
                          <strong>{t('动手实践：', 'Hands-On Task: ')}</strong>
                          {isEn ? course.hands_on_task_en || course.hands_on_task_zh : course.hands_on_task_zh}
                        </div>
                      )}
                      {course.verification_check_zh && (
                        <div style={{ padding: 10, borderRadius: 9, background: '#ffffff', border: '1px solid #e6e0d5', fontSize: 12.5 }}>
                          <strong>{t('验收标准：', 'Verification Check: ')}</strong>
                          {isEn ? course.verification_check_en || course.verification_check_zh : course.verification_check_zh}
                        </div>
                      )}
                    </div>

                    {course.video_url && (
                      <video
                        controls
                        preload="metadata"
                        src={resolveMediaUrl(course.video_url)}
                        style={{ width: '100%', maxHeight: 280, borderRadius: 10, background: '#18181b' }}
                      />
                    )}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <textarea
                        rows={2}
                        className="ac-stu-textarea"
                        style={{ background: '#ffffff' }}
                        value={reviewNotes[course.id] ?? course.review_note ?? ''}
                        onChange={(e) => setReviewNotes((prev) => ({ ...prev, [course.id]: e.target.value }))}
                        placeholder={t('填写导师审校意见（退回修改时必填）...', 'Enter mentor review note (required when requesting revision)...')}
                      />
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        <button
                          type="button"
                          className="ac-stu-btn ac-stu-btn-green"
                          disabled={busy || activeRole !== 'mentor'}
                          onClick={() => void handleMentorReview(course, true)}
                        >
                          <IconCheck size={14} />
                          {t('审核通过并入千课库', 'Approve & Publish')}
                        </button>
                        <button
                          type="button"
                          className="ac-stu-btn ac-stu-btn-danger"
                          disabled={busy || activeRole !== 'mentor'}
                          onClick={() => void handleMentorReview(course, false)}
                        >
                          <IconClose size={14} />
                          {t('退回修改', 'Request Revision')}
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {toast && (
        <div className={`ac-stu-toast ${toast.kind}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
};

export default CourseUploadStudioPage;
