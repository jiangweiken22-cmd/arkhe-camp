import React, { useState } from 'react';
import { getLocalizedCardView, getLocalizedDomainLabel } from '@/data/contentRegistry';
import { resolveBuildBenchZoneFromCard } from '@/data/d6Builtins';
import { useI18n } from '@/i18n';
import type { BuildBenchZone, KnowledgeCardData } from '@/types/domain';
import { isAiCoreCard } from '@/utils/dualCore';
import { IconCheck, IconCpu, IconShieldCheck, IconTool } from '@/components/Icons';

export interface KnowledgeCardProps {
  card: KnowledgeCardData;
  verifiedByKid?: boolean;
  onGoDoIt?: (targetSectionId: string | undefined, card: KnowledgeCardData) => void;
  onOpenBuildBench?: (zone: BuildBenchZone, card: KnowledgeCardData) => void;
  onToggleVerify?: (card: KnowledgeCardData) => void;
  compact?: boolean;
}

const CHECK_METHOD_LABELS: Record<'real_person' | 'data' | 'rubric', { zh: string; en: string }> = {
  real_person: { zh: '找真人试', en: 'Real-Person Test' },
  data: { zh: '看数据结果', en: 'Data Verification' },
  rubric: { zh: '对照量规自检', en: 'Rubric Self-Check' },
};

export const DoItBlock: React.FC<{
  card: KnowledgeCardData;
  onGoDoIt?: (targetSectionId: string | undefined, card: KnowledgeCardData) => void;
  onOpenBuildBench?: (zone: BuildBenchZone, card: KnowledgeCardData) => void;
}> = ({ card, onGoDoIt, onOpenBuildBench }) => {
  const { tr, isEn } = useI18n();
  if (!card.do_it) {
    return (
      <div className="chip chip-caution" role="note">
        {tr('缺少「做一做」动手步骤', 'Missing "Do It" hands-on step')}
      </div>
    );
  }
  const view = getLocalizedCardView(card, isEn);
  const buildZone = resolveBuildBenchZoneFromCard(card);
  return (
    <div className="do-it-block" data-testid={`do-it-${card.id}`}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
          <IconTool size={18} />
          <span>{tr('做一做', 'Do It')}</span>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span className="chip num">{tr(`约 ${card.do_it.minutes} 分钟`, `~${card.do_it.minutes} min`)}</span>
          {view.doItTool && <span className="chip">{tr('工具：', 'Tool: ')}{view.doItTool}</span>}
        </div>
      </div>
      <p className="small">{view.doItText}</p>
      <div className="xs muted">{tr('产出：', 'Output: ')}{view.doItProduces}</div>
      {(onGoDoIt || (buildZone && onOpenBuildBench)) && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {buildZone && onOpenBuildBench && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onOpenBuildBench(buildZone, card)}
              data-testid={`go-build-bench-${card.id}`}
            >
              <IconCpu size={15} />
              {tr('去造物台做一做', 'Try in Build Bench')}
            </button>
          )}
          {onGoDoIt && (
            <button
              type="button"
              className="btn btn-ink btn-sm"
              onClick={() => onGoDoIt(card.do_it?.target_section_id, card)}
              data-testid={`go-do-it-${card.id}`}
            >
              {tr('去做', 'Do It Now')}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export const CheckItBlock: React.FC<{
  card: KnowledgeCardData;
  verifiedByKid?: boolean;
  onToggleVerify?: (card: KnowledgeCardData) => void;
}> = ({ card, verifiedByKid = false, onToggleVerify }) => {
  const { tr, isEn } = useI18n();
  if (!card.check_it) {
    return (
      <div className="chip chip-caution" role="note">
        {tr('缺少「验一验」检验步骤', 'Missing "Check It" verification step')}
      </div>
    );
  }
  const view = getLocalizedCardView(card, isEn);
  const methodMeta = CHECK_METHOD_LABELS[card.check_it.method];
  return (
    <div className="check-it-block" data-testid={`check-it-${card.id}`}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
          <IconShieldCheck size={18} />
          <span>{tr('验一验', 'Check It')}</span>
        </div>
        <span className="chip">{isEn ? methodMeta.en : methodMeta.zh}</span>
      </div>
      <p className="small">{view.checkItText}</p>
      <div className="xs" style={{ color: 'var(--evidence-ink)' }}>
        {tr('通过信号：', 'Pass Signal: ')}{view.checkItPassSignal}
      </div>
      {onToggleVerify && (
        <div>
          <button
            type="button"
            className={`btn btn-sm ${verifiedByKid ? 'btn-ink' : 'btn-outline'}`}
            onClick={() => onToggleVerify(card)}
          >
            <IconCheck size={16} />
            {verifiedByKid
              ? tr('已验过（计入能力雷达）', 'Verified (Counted in Radar)')
              : tr('我验过了', 'Mark Verified')}
          </button>
        </div>
      )}
    </div>
  );
};

export const KnowledgeCard: React.FC<KnowledgeCardProps> = ({
  card,
  verifiedByKid = false,
  onGoDoIt,
  onOpenBuildBench,
  onToggleVerify,
  compact = false,
}) => {
  const { tr, isEn } = useI18n();
  const view = getLocalizedCardView(card, isEn);
  const isLong = view.body.length > 260;
  const [expanded, setExpanded] = useState((!isLong && !compact) || (isEn && !view.example));
  const aiCore = isAiCoreCard(card);

  return (
    <article
      className={`kcard ${aiCore ? 'kcard-core-ai' : 'kcard-core-biz'}`}
      data-core={aiCore ? 'ai' : 'biz'}
      data-testid={`knowledge-card-${card.id}`}
    >
      <header style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <span className={`chip ${aiCore ? 'chip-ai-core' : 'chip-biz-core'}`}>
              {aiCore ? tr('AI 与 Vibe 核心', 'AI & Vibe Core') : tr('商业逻辑核心', 'Business Logic Core')}
            </span>
            <span className="chip">{getLocalizedDomainLabel(card.domain, isEn)}</span>
          </div>
          <span className="xs weak num">{tr(`${card.read_minutes ?? 1} 分钟阅读`, `${card.read_minutes ?? 1} min read`)}</span>
        </div>
        <h3 className="h3" data-testid={`knowledge-card-title-${card.id}`}>{view.title}</h3>
        <p className="small muted" data-testid={`knowledge-card-summary-${card.id}`}>{view.summary}</p>
      </header>

      {/* 讲解区：控制在首屏无需滚动即可读完，过长时默认折叠讲解而非折叠做一做 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {expanded ? (
          <>
            <p className="small" style={{ whiteSpace: 'pre-line' }} data-testid={`knowledge-card-body-${card.id}`}>
              {view.body}
            </p>
            {view.keyPoints.length > 0 && (
              <ul className="xs muted" style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 3 }}>
                {view.keyPoints.map((pt, idx) => (
                  <li key={idx}>{pt}</li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span className="xs muted" data-testid={`knowledge-card-keypoint-${card.id}`}>
              {tr('讲解要点：', 'Key Point: ')}{view.keyPoints[0] ?? view.summary}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setExpanded(true)}
              data-testid={`knowledge-card-expand-${card.id}`}
            >
              {tr('展开讲解', 'Expand')}
            </button>
          </div>
        )}

        {view.example && (
          <div className="kcard-example-grid">
            <div className="kcard-bad">
              <div className="xs" style={{ textDecoration: 'none', marginBottom: 4 }}>
                {tr('反例', 'Counterexample')}
              </div>
              {view.example.bad}
            </div>
            <div className="kcard-good">
              <div className="xs" style={{ color: 'var(--evidence-ink)', marginBottom: 4 }}>
                {tr('正例', 'Good Example')}
              </div>
              {view.example.good}
            </div>
          </div>
        )}
      </div>

      {/* 做一做与验一验始终首屏可见 */}
      <DoItBlock card={card} onGoDoIt={onGoDoIt} onOpenBuildBench={onOpenBuildBench} />
      <CheckItBlock
        card={card}
        verifiedByKid={verifiedByKid}
        onToggleVerify={onToggleVerify}
      />
    </article>
  );
};
