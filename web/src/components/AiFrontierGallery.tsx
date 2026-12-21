import React, { useMemo, useState } from 'react';
import type { TrackConfig } from '@/config/tracks';
import { useI18n } from '@/i18n';
import {
  FRONTIER_CATEGORIES,
  FRONTIER_DOMAINS,
  VIBE_CODING_STAGES,
  type AiLabTabId,
  type FrontierCategoryId,
  type FrontierDomainItem,
} from '@/data/aiEnlightenmentData';
import type { BuildBenchZone, KnowledgeCardData } from '@/types/domain';
import { IconCheck, IconCpu, IconGrid, IconSpark, IconTool } from '@/components/Icons';

export interface AiFrontierGalleryProps {
  trackConfig: TrackConfig;
  variant: 'station1' | 'hub';
  loadedVisionCards?: KnowledgeCardData[];
  onOpenLab?: (tab: Exclude<AiLabTabId, 'frontier'>) => void;
  onOpenBuildBench?: (zone: BuildBenchZone) => void;
  onAdoptInspiration?: (domain: FrontierDomainItem) => void;
}

const LAB_LABELS: Record<Exclude<AiLabTabId, 'frontier'>, { zh: string; en: string }> = {
  tokenizer: { zh: '分词与温度实验室', en: 'Tokenizer & Temperature Lab' },
  attention: { zh: '自注意力聚光灯', en: 'Self-Attention Spotlight' },
  embedding: { zh: '词向量星空与资料检索', en: 'Embedding Galaxy & RAG Lab' },
  reasoning: { zh: '慢思考与扩散步进器', en: 'Reasoning & Diffusion Lab' },
};

const CATEGORY_LABELS_EN: Record<FrontierCategoryId, string> = {
  all: 'All 20 Domains',
  science: 'Science & Discovery',
  creative: 'Creative & Media',
  embodied: 'Embodied & Daily Life',
  systems: 'Systems & Society',
};

const VIBE_STAGES_EN: Record<
  number,
  { badge: string; title: string; deliverable: string; action: string; anti: string; jump: string }
> = {
  1: {
    badge: 'Stage 01',
    title: 'Write a 5-Line Micro-Spec',
    deliverable: '5-Line Structured Micro-Spec',
    action: 'Define target user, trigger, UI response, 3 realistic sample items, and safety boundaries before generating.',
    anti: 'Anti-pattern: typing "build me a cool site" and drifting into broken dead-button templates.',
    jump: 'Write 5-Line Spec in Build Bench',
  },
  2: {
    badge: 'Stage 02',
    title: 'Build a Clickable Vertical Slice',
    deliverable: 'Isolated Single-File Prototype v1',
    action: 'Ship one working end-to-end interaction inside an offline sandbox with zero external scripts.',
    anti: 'Anti-pattern: cramming ten half-baked pages at once so the core button fails.',
    jump: 'Generate Safe Prototype',
  },
  3: {
    badge: 'Stage 03',
    title: 'Inspect Every Code Layer',
    deliverable: '4-Layer Code X-Ray Check',
    action: 'Deconstruct CSP security fence, HTML structure, CSS hierarchy, and JS state handlers.',
    anti: 'Anti-pattern: shipping black-box generated code you cannot explain or debug.',
    jump: 'Open Code X-Ray in Build Bench',
  },
  4: {
    badge: 'Stage 04',
    title: 'Predict & Run Boundary Exams',
    deliverable: 'Adversarial Eval Test Suite',
    action: 'Predict variable-change effects and run refusal/edge-case test suites against hallucinations.',
    anti: 'Anti-pattern: testing only one happy-path input and missing prompt injection or bad math.',
    jump: 'Run Eval Exam in Build Bench',
  },
  5: {
    badge: 'Stage 05',
    title: 'Test on Real People & Iterate',
    deliverable: '72h Verified Real-User Proof',
    action: 'Put the working slice in front of real users hands-off, collect 72h QR receipts, and iterate.',
    anti: 'Anti-pattern: treating AI roleplay compliments as customer validation.',
    jump: 'Open RAG & Grounding Lab',
  },
};

const FRONTIER_DOMAINS_EN: Record<string, { title: string; subtitle: string; desc: string; spark: string }> = {
  '01': { title: 'Protein Folding & Drug Discovery', subtitle: 'AlphaFold · 3D Biomolecular Modeling', desc: 'Predicts 3D protein geometry and molecular docking from sequences using geometric attention and diffusion.', spark: 'Build an interactive biology card showing how heat denatures protein structures.' },
  '02': { title: 'Extreme Weather & Climate Forecasting', subtitle: 'GraphCast · Spatio-Temporal GNNs', desc: 'Learns atmospheric dynamics from global reanalysis data to forecast storm tracks and sudden rainfall rapidly.', spark: 'Build a school-gate rain alert board reducing forgotten-umbrella headaches.' },
  '03': { title: 'Embodied AI & Home Robotics', subtitle: 'VLA · Vision-Language-Action Control', desc: 'Unifies camera perception, natural language, and continuous motor policies for physical task generalization.', spark: 'Map classroom cleanup bottlenecks and design a semi-automated sorting workflow.' },
  '04': { title: 'Mathematical Reasoning & Formal Proof', subtitle: 'Test-Time Compute · Verified Search', desc: 'Allocates inference-time search and formal verifiers to check multi-step mathematical derivations rigorously.', spark: 'Design a Socratic math scratchpad helper that asks guiding questions without spoiling answers.' },
  '05': { title: 'Multimodal Vision & World Models', subtitle: 'Spatial Intelligence · Physics Simulation', desc: 'Aligns images, video, geometry, and text to simulate occlusion, gravity, and causal physical interactions.', spark: 'Turn hand-drawn paper wireframes into clickable prototype layouts.' },
  '06': { title: 'Spec-First AI Software Engineering', subtitle: 'Spec-First Coding · X-Ray & Evals', desc: 'Drives vertical-slice code generation from explicit micro-specs paired with architecture inspection and boundary tests.', spark: 'Build an offline-safe classroom lost-and-found board from a 5-line micro-spec.' },
  '07': { title: 'Grounded Knowledge & Citation RAG', subtitle: 'Embeddings + RAG · Refusal Guardrails', desc: 'Retrieves overlapping document chunks via vector similarity to bind every answer to verifiable sources.', spark: 'Turn club handbooks into a citation-grounded Q&A guide that honestly says "I do not know" when unsure.' },
  '08': { title: 'Controllable Music & Sound Design', subtitle: 'Audio Tokens · Multi-Track Co-Creation', desc: 'Synthesizes structured accompaniment with human-controlled tempo, harmony, and clear creator attribution.', spark: 'Create a workout tempo & rhythm visualizer for campus sports events.' },
  '09': { title: 'Iterative Diffusion Visual Synthesis', subtitle: 'Latent Diffusion · Stepwise Denoising', desc: 'Reconstructs crisp visual compositions from Gaussian noise along conditioned reverse-diffusion trajectories.', spark: 'Compare storyboard composition shifts across controlled prompt constraints.' },
  '10': { title: 'Assistive AI & Accessibility Interfaces', subtitle: 'On-Device ASR · Inclusive Multimodal UX', desc: 'Combines low-latency speech-to-text and high-contrast visual cues for deaf, low-vision, and multilingual users.', spark: 'Prototype a large-type voice-to-text memo pad tested directly with elders.' },
  '11': { title: 'Precision Agriculture & Crop Vision', subtitle: 'Edge CV · Leaf Diagnostics & Irrigation', desc: 'Runs lightweight vision models on field devices to spot early pest stress and cut water or pesticide waste.', spark: 'Build a balcony plant watering log & leaf-health checklist.' },
  '12': { title: 'Microgrid & Clean Energy Dispatch', subtitle: 'Time-Series Attention · Solar Load Balance', desc: 'Forecasts renewable generation swings and local demand peaks to optimize battery storage and cut emissions.', spark: 'Audit classroom AC/lighting schedules for a week and test an energy-saving routine.' },
  '13': { title: 'AI Materials Discovery & Closed-Loop Labs', subtitle: 'AI4Materials · Crystal Screening', desc: 'Narrows battery and eco-material candidates by orders of magnitude using graph networks and Bayesian search.', spark: 'Run an A/B durability and cost comparison across 3 eco-packaging materials.' },
  '14': { title: 'Adaptive Socratic Tutoring Systems', subtitle: 'Pedagogical Agents · Anti-Ghostwriting', desc: 'Combines progressive hint ladders and mastery tracking so learners build genuine problem-solving skill.', spark: 'Write a 3-tier non-spoiler hint ladder for the 5 trickiest misconceptions in a subject.' },
  '15': { title: 'Urban Mobility & Crowd Simulation', subtitle: 'Agent-Based Twins · Bottleneck Stress-Tests', desc: 'Simulates pedestrian and traffic flow to stress-test routing and safety plans before real-world changes.', spark: 'Observe school-gate pickup bottlenecks for 3 days and test a clearer signage flow.' },
  '16': { title: 'Multi-Agent Orchestration & Tool Use', subtitle: 'Role Isolation · Deterministic Verification', desc: 'Splits complex workflows across specialized planner, tool-runner, and verifier agents with strict schemas.', spark: 'Chain quote extraction, unit-cost arithmetic, and boundary testing in Build Bench.' },
  '17': { title: 'On-Device Small Models & Local Privacy', subtitle: 'Quantized SLMs · Zero-Cloud Inference', desc: 'Distills and quantizes compact models to run locally on phones or laptops with full offline privacy.', spark: 'Design a minimum-data-collection privacy checklist for student web tools.' },
  '18': { title: 'AI Red-Teaming & Hallucination Evals', subtitle: 'Adversarial Testing · Human-in-the-Loop', desc: 'Measures hallucination, sycophancy, and prompt-injection resilience systematically with automated eval gates.', spark: 'Author a 5-case adversarial exam in Build Bench to catch fabricated numbers.' },
  '19': { title: 'Cultural Heritage Restoration & OCR', subtitle: 'Historical Layout Analysis · Archive Search', desc: 'Assists historians in deciphering worn manuscripts and indexing local cultural archives.', spark: 'Interview family elders about heirloom stories and curate a bilingual exhibit page.' },
  '20': { title: 'Bioacoustics & Biodiversity Monitoring', subtitle: 'Spectral Embeddings · Habitat Conservation', desc: 'Clusters wildlife vocalizations from field audio streams to track migration and ecosystem health non-invasively.', spark: 'Log seasonal campus bird and plant sightings into a neighborhood nature map.' },
};

export const AiFrontierGallery: React.FC<AiFrontierGalleryProps> = ({
  trackConfig,
  variant,
  loadedVisionCards = [],
  onOpenLab,
  onOpenBuildBench,
  onAdoptInspiration,
}) => {
  const { tr, isEn } = useI18n();
  const aiCfg = trackConfig.aiCore;
  const isExplorer = aiCfg.copyVariant === 'explorer';
  const [category, setCategory] = useState<FrontierCategoryId>('all');
  const [searchText, setSearchText] = useState('');
  const [selectedDomainId, setSelectedDomainId] = useState<string>(FRONTIER_DOMAINS[0].id);
  const [activeStageNo, setActiveStageNo] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [adoptedDomainId, setAdoptedDomainId] = useState<string | null>(null);

  const filteredDomains = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return FRONTIER_DOMAINS.filter((d) => {
      if (category !== 'all' && d.category !== category) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.juniorDesc.toLowerCase().includes(q) ||
        d.seniorDesc.toLowerCase().includes(q) ||
        d.campusSpark.toLowerCase().includes(q)
      );
    });
  }, [category, searchText]);

  const selectedDomain =
    FRONTIER_DOMAINS.find((d) => d.id === selectedDomainId) ?? FRONTIER_DOMAINS[0];
  const activeStage =
    VIBE_CODING_STAGES.find((s) => s.stage === activeStageNo) ?? VIBE_CODING_STAGES[0];

  const handleStageJump = () => {
    if (activeStage.targetAction === 'build-prototype') {
      onOpenBuildBench?.('prototype');
    } else if (activeStage.targetAction === 'build-exam') {
      onOpenBuildBench?.('exam');
    } else if (activeStage.targetAction === 'lab-tokenizer') {
      onOpenLab?.('tokenizer');
    } else {
      onOpenLab?.('embedding');
    }
  };

  return (
    <div
      className={`frontier-gallery-shell ${variant === 'station1' ? 'is-station1' : 'is-hub'}`}
      data-testid={variant === 'station1' ? 'station1-ai-frontier-gallery' : 'hub-ai-frontier-gallery'}
    >
      {/* ── 上半区：5 阶段 Vibe Coding 路线图 ─────────────────── */}
      <section className="frontier-vibe-section" data-testid="vibe-coding-map">
        <div className="frontier-section-head">
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <span className="chip chip-ai-core">
                <IconTool size={13} /> {tr('5 阶段 AI 造物路线图', '5-Stage AI Engineering Roadmap')}
              </span>
              <span className="chip">
                {aiCfg.showEnglishTags || isEn
                  ? 'Spec-First → Slice → Inspect → Eval → Ship'
                  : '先想清、再动手、亲手验'}
              </span>
            </div>
            <h2 className="h2" style={{ marginTop: 6 }}>
              {aiCfg.vibeMapTitle}
            </h2>
            <p className="xs muted" style={{ marginTop: 2 }}>
              {aiCfg.vibeMapSubtitle}
            </p>
          </div>
          {onOpenLab && (
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onOpenLab('tokenizer')}
              data-testid="gallery-open-labs-btn"
            >
              <IconCpu size={15} />
              {tr('打开 4 大 AI 原理实验室', 'Open 4 AI Principle Labs')}
            </button>
          )}
        </div>

        <div className="vibe-stage-rail" role="tablist" aria-label="5 阶段 AI 造物路线图">
          {VIBE_CODING_STAGES.map((st) => {
            const isActive = st.stage === activeStageNo;
            const stEn = VIBE_STAGES_EN[st.stage];
            return (
              <button
                key={st.stage}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`vibe-stage-step ${isActive ? 'is-active' : ''}`}
                onClick={() => setActiveStageNo(st.stage)}
                data-testid={`vibe-stage-${st.stage}`}
              >
                <span className="vibe-stage-num num">{isEn ? stEn.badge : st.badge}</span>
                <strong className="small">{isEn ? stEn.title : st.title}</strong>
                {aiCfg.showEnglishTags && <span className="xs weak num">{st.englishTag}</span>}
              </button>
            );
          })}
        </div>

        <div className="vibe-stage-detail" data-testid="vibe-stage-detail">
          <div className="vibe-stage-detail-body">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <span className="chip num">{isEn ? VIBE_STAGES_EN[activeStage.stage].badge : activeStage.badge}</span>
              <strong className="h3">{isEn ? VIBE_STAGES_EN[activeStage.stage].title : activeStage.title}</strong>
              <span className="chip chip-evidence">
                {isEn
                  ? `Deliverable: ${VIBE_STAGES_EN[activeStage.stage].deliverable}`
                  : `产出物：${activeStage.deliverable}`}
              </span>
            </div>
            <p className="small" style={{ marginTop: 6 }}>
              {isEn
                ? VIBE_STAGES_EN[activeStage.stage].action
                : isExplorer
                  ? activeStage.juniorAction
                  : activeStage.seniorAction}
            </p>
            <div className="vibe-antipattern-box xs">
              {isEn ? VIBE_STAGES_EN[activeStage.stage].anti : activeStage.antiPattern}
            </div>
          </div>
          {(onOpenBuildBench || onOpenLab) && (
            <div className="vibe-stage-detail-action">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleStageJump}
                data-testid="vibe-stage-jump-btn"
              >
                <IconSpark size={15} />
                {isEn ? VIBE_STAGES_EN[activeStage.stage].jump : activeStage.targetLabel}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* ── 下半区：20 个前沿 AI 领域画廊 ─────────────────────── */}
      <section className="frontier-domains-section" data-testid="ai-frontier-gallery">
        <div className="frontier-section-head">
          <div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <span className="chip chip-ai-core">
                <IconGrid size={13} /> {tr('20 个前沿 AI 应用领域', '20 Frontier AI Application Domains')}
              </span>
              <span className="chip num" data-testid="frontier-domain-count">
                {tr(
                  `当前展示 ${filteredDomains.length} / ${FRONTIER_DOMAINS.length} 个领域`,
                  `Showing ${filteredDomains.length} / ${FRONTIER_DOMAINS.length} domains`,
                )}
              </span>
              {loadedVisionCards.length > 0 && (
                <span className="chip chip-evidence num">
                  {tr(`同步已发布前沿卡 ${loadedVisionCards.length} 张`, `${loadedVisionCards.length} Published Frontier Cards`)}
                </span>
              )}
            </div>
            <h2 className="h2" style={{ marginTop: 6 }}>
              {aiCfg.frontierTitle}
            </h2>
            <p className="xs muted" style={{ marginTop: 2 }}>
              {aiCfg.frontierSubtitle}
            </p>
          </div>
        </div>

        {/* 分类筛选 + 关键词搜索 */}
        <div className="frontier-filter-bar">
          <div className="frontier-filter-pills" role="group" aria-label="前沿领域分类筛选">
            {FRONTIER_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`btn btn-sm ${category === cat.id ? 'btn-ink' : 'btn-outline'}`}
                onClick={() => setCategory(cat.id)}
                data-testid={`frontier-cat-${cat.id}`}
              >
                {isEn ? CATEGORY_LABELS_EN[cat.id] : cat.label}
              </button>
            ))}
          </div>
          <input
            type="search"
            className="field-input frontier-search-input"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={
              isEn
                ? 'Filter domains, methods, or project ideas…'
                : isExplorer
                  ? '搜关键词：天气、音乐、机器人…'
                  : '搜索领域、场景或校园灵感…'
            }
            aria-label="搜索前沿 AI 领域"
            data-testid="frontier-search-input"
          />
        </div>

        {/* 20 卡片网格 */}
        <div className="frontier-domain-grid" data-testid="frontier-domain-grid">
          {filteredDomains.map((d) => {
            const isSelected = d.id === selectedDomain.id;
            const dEn = FRONTIER_DOMAINS_EN[d.code];
            return (
              <button
                key={d.id}
                type="button"
                className={`frontier-domain-card ${isSelected ? 'is-selected' : ''}`}
                onClick={() => setSelectedDomainId(d.id)}
                data-testid={`frontier-domain-card-${d.code}`}
              >
                <div className="frontier-domain-card-top">
                  <span className="frontier-domain-code num">{d.code}</span>
                  <span className="xs muted">{isEn ? CATEGORY_LABELS_EN[d.category] : d.categoryLabel}</span>
                </div>
                <div className="frontier-domain-title">{isEn && dEn ? dEn.title : d.title}</div>
                {aiCfg.showEnglishTags && (
                  <div className="xs weak">{isEn && dEn ? dEn.subtitle : d.seniorSubtitle}</div>
                )}
                <p className="xs muted frontier-domain-desc">
                  {isEn && dEn ? dEn.desc : isExplorer ? d.juniorDesc : d.seniorDesc}
                </p>
              </button>
            );
          })}
          {filteredDomains.length === 0 && (
            <div className="section-card xs muted" style={{ gridColumn: '1 / -1' }}>
              {tr(
                '没有找到匹配的前沿领域，换个关键词或点「全部 20 领域」看看。',
                'No matching frontier domain found—try another keyword or select All 20 Domains.',
              )}
            </div>
          )}
        </div>

        {/* 选中领域详情与第 ① 站灵感卡片 */}
        <div className="frontier-spotlight-card" data-testid="frontier-domain-spotlight">
          <div className="frontier-spotlight-main">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <span className="chip chip-ai-core num">
                {tr(`领域 #${selectedDomain.code}`, `Domain #${selectedDomain.code}`)}
              </span>
              <span className="chip">
                {isEn ? CATEGORY_LABELS_EN[selectedDomain.category] : selectedDomain.categoryLabel}
              </span>
              {aiCfg.showEnglishTags && (
                <span className="xs muted">
                  {isEn && FRONTIER_DOMAINS_EN[selectedDomain.code]
                    ? FRONTIER_DOMAINS_EN[selectedDomain.code].subtitle
                    : selectedDomain.seniorSubtitle}
                </span>
              )}
            </div>
            <h3 className="h3" style={{ marginTop: 6 }}>
              {isEn && FRONTIER_DOMAINS_EN[selectedDomain.code]
                ? FRONTIER_DOMAINS_EN[selectedDomain.code].title
                : selectedDomain.title}
            </h3>
            <p className="small" style={{ marginTop: 4 }}>
              {isEn && FRONTIER_DOMAINS_EN[selectedDomain.code]
                ? FRONTIER_DOMAINS_EN[selectedDomain.code].desc
                : isExplorer
                  ? selectedDomain.juniorDesc
                  : selectedDomain.seniorDesc}
            </p>
            <div className="frontier-spark-callout">
              <strong className="xs">
                {tr(
                  '前沿突破 → 真实应用 → 少年项目灵感（启发观察，不替你编答案）：',
                  'Frontier Breakthrough → Real-World Project Spark:',
                )}
              </strong>
              <span className="small">
                {isEn && FRONTIER_DOMAINS_EN[selectedDomain.code]
                  ? FRONTIER_DOMAINS_EN[selectedDomain.code].spark
                  : selectedDomain.campusSpark}
              </span>
            </div>
          </div>

          <div className="frontier-spotlight-actions">
            {onOpenLab && (
              <button
                type="button"
                className="btn btn-ink btn-sm"
                onClick={() => onOpenLab(selectedDomain.linkedLab)}
                data-testid="frontier-try-linked-lab-btn"
              >
                <IconCpu size={15} />
                {isEn
                  ? `Open Lab: ${LAB_LABELS[selectedDomain.linkedLab].en}`
                  : `去体验：${LAB_LABELS[selectedDomain.linkedLab].zh}`}
              </button>
            )}
            {onOpenBuildBench && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => onOpenBuildBench('prototype')}
              >
                <IconTool size={15} />
                {tr('去造物台试手', 'Try in Build Bench')}
              </button>
            )}
            {onAdoptInspiration && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  onAdoptInspiration(selectedDomain);
                  setAdoptedDomainId(selectedDomain.id);
                }}
                data-testid="frontier-adopt-spark-btn"
              >
                {adoptedDomainId === selectedDomain.id ? (
                  <>
                    <IconCheck size={14} /> {tr('已带入观察灵感', 'Spark Saved to Station 1')}
                  </>
                ) : (
                  tr('带入第 ① 站观察灵感', 'Adopt Spark to Station 1')
                )}
              </button>
            )}
          </div>
        </div>

        {/* 若内容库已有动态加载的 domain === 'vision' 前沿卡，同步展示 */}
        {loadedVisionCards.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="xs muted" style={{ fontWeight: 700 }}>
              {tr(
                `教研库已发布的前沿视野知识卡（${loadedVisionCards.length} 张）：`,
                `Published Frontier Vision Cards (${loadedVisionCards.length}):`,
              )}
            </div>
            <div className="frontier-vision-cards-row">
              {loadedVisionCards.slice(0, 8).map((vc) => (
                <div key={vc.id} className="section-card" style={{ padding: 10, gap: 4 }}>
                  <div className="xs" style={{ fontWeight: 700 }}>
                    {isEn && vc.title_en ? vc.title_en : vc.title}
                  </div>
                  <div className="xs muted">{isEn && vc.summary_en ? vc.summary_en : vc.summary}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
