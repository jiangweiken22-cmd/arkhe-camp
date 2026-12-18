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

const LAB_LABELS: Record<Exclude<AiLabTabId, 'frontier'>, string> = {
  tokenizer: '分词与温度实验室',
  attention: '自注意力聚光灯',
  embedding: '词向量星空与资料检索',
  reasoning: '慢思考与扩散步进器',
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
                <span className="vibe-stage-num num">{st.badge}</span>
                <strong className="small">{st.title}</strong>
                {aiCfg.showEnglishTags && <span className="xs weak num">{st.englishTag}</span>}
              </button>
            );
          })}
        </div>

        <div className="vibe-stage-detail" data-testid="vibe-stage-detail">
          <div className="vibe-stage-detail-body">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <span className="chip num">{activeStage.badge}</span>
              <strong className="h3">{activeStage.title}</strong>
              <span className="chip chip-evidence">产出物：{activeStage.deliverable}</span>
            </div>
            <p className="small" style={{ marginTop: 6 }}>
              {isExplorer ? activeStage.juniorAction : activeStage.seniorAction}
            </p>
            <div className="vibe-antipattern-box xs">{activeStage.antiPattern}</div>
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
                {activeStage.targetLabel}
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
                <IconGrid size={13} /> 20 个前沿 AI 应用领域
              </span>
              <span className="chip num" data-testid="frontier-domain-count">
                当前展示 {filteredDomains.length} / {FRONTIER_DOMAINS.length} 个领域
              </span>
              {loadedVisionCards.length > 0 && (
                <span className="chip chip-evidence num">
                  同步已发布前沿卡 {loadedVisionCards.length} 张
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
                {cat.label}
              </button>
            ))}
          </div>
          <input
            type="search"
            className="field-input frontier-search-input"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={isExplorer ? '搜关键词：天气、音乐、机器人…' : '搜索领域、场景或校园灵感…'}
            aria-label="搜索前沿 AI 领域"
            data-testid="frontier-search-input"
          />
        </div>

        {/* 20 卡片网格 */}
        <div className="frontier-domain-grid" data-testid="frontier-domain-grid">
          {filteredDomains.map((d) => {
            const isSelected = d.id === selectedDomain.id;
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
                  <span className="xs muted">{d.categoryLabel}</span>
                </div>
                <div className="frontier-domain-title">{d.title}</div>
                {aiCfg.showEnglishTags && <div className="xs weak">{d.seniorSubtitle}</div>}
                <p className="xs muted frontier-domain-desc">
                  {isExplorer ? d.juniorDesc : d.seniorDesc}
                </p>
              </button>
            );
          })}
          {filteredDomains.length === 0 && (
            <div className="section-card xs muted" style={{ gridColumn: '1 / -1' }}>
              没有找到匹配的前沿领域，换个关键词或点「全部 20 领域」看看。
            </div>
          )}
        </div>

        {/* 选中领域详情与第 ① 站灵感卡片 */}
        <div className="frontier-spotlight-card" data-testid="frontier-domain-spotlight">
          <div className="frontier-spotlight-main">
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <span className="chip chip-ai-core num">领域 #{selectedDomain.code}</span>
              <span className="chip">{selectedDomain.categoryLabel}</span>
              {aiCfg.showEnglishTags && <span className="xs muted">{selectedDomain.seniorSubtitle}</span>}
            </div>
            <h3 className="h3" style={{ marginTop: 6 }}>
              {selectedDomain.title}
            </h3>
            <p className="small" style={{ marginTop: 4 }}>
              {isExplorer ? selectedDomain.juniorDesc : selectedDomain.seniorDesc}
            </p>
            <div className="frontier-spark-callout">
              <strong className="xs">前沿突破 → 真实应用 → 少年项目灵感（启发观察，不替你编答案）：</strong>
              <span className="small">{selectedDomain.campusSpark}</span>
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
                去体验：{LAB_LABELS[selectedDomain.linkedLab]}
              </button>
            )}
            {onOpenBuildBench && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => onOpenBuildBench('prototype')}
              >
                <IconTool size={15} />
                去造物台试手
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
                    <IconCheck size={14} /> 已带入观察灵感
                  </>
                ) : (
                  '带入第 ① 站观察灵感'
                )}
              </button>
            )}
          </div>
        </div>

        {/* 若内容库已有动态加载的 domain === 'vision' 前沿卡，同步展示 */}
        {loadedVisionCards.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="xs muted" style={{ fontWeight: 700 }}>
              教研库已发布的前沿视野知识卡（{loadedVisionCards.length} 张）：
            </div>
            <div className="frontier-vision-cards-row">
              {loadedVisionCards.slice(0, 8).map((vc) => (
                <div key={vc.id} className="section-card" style={{ padding: 10, gap: 4 }}>
                  <div className="xs" style={{ fontWeight: 700 }}>
                    {vc.title}
                  </div>
                  <div className="xs muted">{vc.summary}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
