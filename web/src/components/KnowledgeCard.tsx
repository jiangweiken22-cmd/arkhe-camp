import React, { useState } from 'react';
import { DOMAIN_LABELS } from '@/data/contentRegistry';
import { resolveBuildBenchZoneFromCard } from '@/data/d6Builtins';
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

const CHECK_METHOD_LABELS: Record<'real_person' | 'data' | 'rubric', string> = {
  real_person: '找真人试',
  data: '看数据结果',
  rubric: '对照量规自检',
};

export const DoItBlock: React.FC<{
  card: KnowledgeCardData;
  onGoDoIt?: (targetSectionId: string | undefined, card: KnowledgeCardData) => void;
  onOpenBuildBench?: (zone: BuildBenchZone, card: KnowledgeCardData) => void;
}> = ({ card, onGoDoIt, onOpenBuildBench }) => {
  if (!card.do_it) {
    return (
      <div className="chip chip-caution" role="note">
        缺少「做一做」动手步骤
      </div>
    );
  }
  const buildZone = resolveBuildBenchZoneFromCard(card);
  return (
    <div className="do-it-block" data-testid={`do-it-${card.id}`}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
          <IconTool size={18} />
          <span>做一做</span>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span className="chip num">约 {card.do_it.minutes} 分钟</span>
          {card.do_it.tool && <span className="chip">工具：{card.do_it.tool}</span>}
        </div>
      </div>
      <p className="small">{card.do_it.text}</p>
      <div className="xs muted">产出：{card.do_it.produces}</div>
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
              去造物台做一做
            </button>
          )}
          {onGoDoIt && (
            <button
              type="button"
              className="btn btn-ink btn-sm"
              onClick={() => onGoDoIt(card.do_it?.target_section_id, card)}
              data-testid={`go-do-it-${card.id}`}
            >
              去做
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
  if (!card.check_it) {
    return (
      <div className="chip chip-caution" role="note">
        缺少「验一验」检验步骤
      </div>
    );
  }
  return (
    <div className="check-it-block" data-testid={`check-it-${card.id}`}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
          <IconShieldCheck size={18} />
          <span>验一验</span>
        </div>
        <span className="chip">{CHECK_METHOD_LABELS[card.check_it.method]}</span>
      </div>
      <p className="small">{card.check_it.text}</p>
      <div className="xs" style={{ color: 'var(--evidence-ink)' }}>
        通过信号：{card.check_it.pass_signal}
      </div>
      {onToggleVerify && (
        <div>
          <button
            type="button"
            className={`btn btn-sm ${verifiedByKid ? 'btn-ink' : 'btn-outline'}`}
            onClick={() => onToggleVerify(card)}
          >
            <IconCheck size={16} />
            {verifiedByKid ? '已验过（计入能力雷达）' : '我验过了'}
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
  const isLong = (card.body_md || '').length > 220;
  const [expanded, setExpanded] = useState(!isLong && !compact);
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
              {aiCore ? 'AI 与 Vibe 核心' : '商业逻辑核心'}
            </span>
            <span className="chip">{DOMAIN_LABELS[card.domain] ?? '知识卡'}</span>
          </div>
          <span className="xs weak num">{card.read_minutes ?? 1} 分钟阅读</span>
        </div>
        <h3 className="h3">{card.title}</h3>
        <p className="small muted">{card.summary}</p>
      </header>

      {/* 讲解区：控制在首屏无需滚动即可读完，过长时默认折叠讲解而非折叠做一做 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {expanded ? (
          <p className="small" style={{ whiteSpace: 'pre-line' }}>
            {card.body_md}
          </p>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <span className="xs muted">讲解要点：{(card.key_points && card.key_points[0]) ?? card.summary}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setExpanded(true)}
            >
              展开讲解
            </button>
          </div>
        )}

        {card.example && (
          <div className="kcard-example-grid">
            <div className="kcard-bad">
              <div className="xs" style={{ textDecoration: 'none', marginBottom: 4 }}>
                反例
              </div>
              {card.example.bad}
            </div>
            <div className="kcard-good">
              <div className="xs" style={{ color: 'var(--evidence-ink)', marginBottom: 4 }}>
                正例
              </div>
              {card.example.good}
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
