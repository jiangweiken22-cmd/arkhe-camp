import React, { useEffect, useState } from 'react';
import { IconCpu, IconExternal, IconShieldCheck } from '@/components/Icons';
import { MicrogradLab } from './MicrogradLab';
import { PostTrainingRlvrLab } from './PostTrainingRlvrLab';
import { KvCacheRooflineLab } from './KvCacheRooflineLab';
import { AiUnitMarginLab } from './AiUnitMarginLab';
import { AgentHarnessEvalLab } from './AgentHarnessEvalLab';

export type HardcoreLabId =
  | 'micrograd'
  | 'rlvr'
  | 'kv_roofline'
  | 'ai_margin'
  | 'agent_eval';

export interface HardcoreLabsSuiteProps {
  lang: 'zh' | 'en';
  initialLab?: HardcoreLabId;
  onSelectLab?: (id: HardcoreLabId) => void;
}

interface LabTabMeta {
  id: HardcoreLabId;
  order: string;
  tier: string;
  titleZh: string;
  titleEn: string;
  subZh: string;
  subEn: string;
}

const LAB_TABS: LabTabMeta[] = [
  {
    id: 'micrograd',
    order: '01',
    tier: 'K2',
    titleZh: '标量自动微分计算图',
    titleEn: 'Micrograd Autograd DAG',
    subZh: '前向数值与链式法则梯度',
    subEn: 'Forward data & chain-rule grads',
  },
  {
    id: 'rlvr',
    order: '02',
    tier: 'K4',
    titleZh: 'SFT / DPO / GRPO 后训练',
    titleEn: 'Post-Training & RLVR',
    subZh: '组相对优势与 KL 策略迁移',
    subEn: 'Group advantage & KL policy shift',
  },
  {
    id: 'kv_roofline',
    order: '03',
    tier: 'K6',
    titleZh: 'KV-Cache 与 Roofline',
    titleEn: 'KV-Cache & Roofline',
    subZh: '显存量化与带宽/算力瓶颈',
    subEn: 'VRAM OOM & memory vs compute bound',
  },
  {
    id: 'ai_margin',
    order: '04',
    tier: 'E2',
    titleZh: 'AI 算力单位经济与路由',
    titleEn: 'AI Unit Margin & Routing',
    subZh: '毛利仪表盘与 LTV 虚高陷阱',
    subEn: 'Gross margin & LTV overstatement trap',
  },
  {
    id: 'agent_eval',
    order: '05',
    tier: 'K5',
    titleZh: '20 例 Agent 评测与 MCP',
    titleEn: 'Agent Eval & MCP Sandbox',
    subZh: '最小权限护栏与 CI 合并门禁',
    subEn: 'Least-privilege guards & CI merge gate',
  },
];

const COMPANION_K_TRACKS = [
  {
    code: 'K1',
    labMatch: 'micrograd' as HardcoreLabId,
    labelZh: 'K1 数学与工程底座',
    labelEn: 'K1 Math & Engineering',
    href: 'https://github.com/jiangweiken22-cmd/arkhe-camp/blob/main/content/electives/knowledge-k1-math-engineering.json',
  },
  {
    code: 'K2',
    labMatch: 'micrograd' as HardcoreLabId,
    labelZh: 'K2 机器学习与自动微分',
    labelEn: 'K2 ML & Autograd',
    href: 'https://github.com/jiangweiken22-cmd/arkhe-camp/blob/main/content/electives/knowledge-k2-ml-autograd.json',
  },
  {
    code: 'K3',
    labMatch: 'kv_roofline' as HardcoreLabId,
    labelZh: 'K3 从零手搓 Transformer',
    labelEn: 'K3 Transformer LLM',
    href: 'https://github.com/jiangweiken22-cmd/arkhe-camp/blob/main/content/electives/knowledge-k3-transformer-llm.json',
  },
  {
    code: 'K4',
    labMatch: 'rlvr' as HardcoreLabId,
    labelZh: 'K4 后训练与 RLVR',
    labelEn: 'K4 Post-Training RLVR',
    href: 'https://github.com/jiangweiken22-cmd/arkhe-camp/blob/main/content/electives/knowledge-k4-posttraining-rlvr.json',
  },
  {
    code: 'K5',
    labMatch: 'agent_eval' as HardcoreLabId,
    labelZh: 'K5 Agent 护栏与 MCP',
    labelEn: 'K5 Agent Harness & MCP',
    href: 'https://github.com/jiangweiken22-cmd/arkhe-camp/blob/main/content/electives/knowledge-k5-agent-harness-mcp-eval.json',
  },
  {
    code: 'K6',
    labMatch: 'kv_roofline' as HardcoreLabId,
    labelZh: 'K6 MLSys 推理与端侧',
    labelEn: 'K6 MLSys & Edge Papers',
    href: 'https://github.com/jiangweiken22-cmd/arkhe-camp/blob/main/content/electives/knowledge-k6-mlsys-edge-papers.json',
  },
];

export const HardcoreLabsSuite: React.FC<HardcoreLabsSuiteProps> = ({
  lang,
  initialLab = 'micrograd',
  onSelectLab,
}) => {
  const t = (zh: string, en: string) => (lang === 'en' ? en : zh);
  const [activeLab, setActiveLab] = useState<HardcoreLabId>(initialLab);

  useEffect(() => {
    setActiveLab(initialLab);
  }, [initialLab]);

  const handleSelect = (id: HardcoreLabId) => {
    setActiveLab(id);
    onSelectLab?.(id);
  };

  return (
    <section className="ai-labs-container" data-testid="hardcore-labs-suite">
      {/* Compact Suite Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="chip chip-ai-core">
            <IconCpu size={13} />
            {t('进阶硬核实验室套件 · 5 大真实数学引擎', 'Hardcore AI Systems Suite · 5 Deterministic Engines')}
          </span>
          <span className="chip chip-evidence">
            <IconShieldCheck size={13} />
            {t('零 API Key · 100% 浏览器本地确定性计算', 'Zero API Key · 100% Browser-Local Math')}
          </span>
        </div>
      </div>

      {/* 5-Lab Responsive Switcher */}
      <div
        role="tablist"
        aria-label={t('五大硬核 AI 原理与工程实验室', '5 Hardcore AI & Systems Labs')}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
          gap: 10,
        }}
      >
        {LAB_TABS.map((tab) => {
          const isActive = activeLab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`ai-lab-tab-btn ${isActive ? 'is-active' : ''}`}
              onClick={() => handleSelect(tab.id)}
              data-testid={`hardcore-lab-tab-${tab.id}`}
            >
              <span
                className="xs num"
                style={{
                  opacity: 0.82,
                  display: 'flex',
                  justifyContent: 'space-between',
                  width: '100%',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                <span>LAB {tab.order}</span>
                <span>{tab.tier}</span>
              </span>
              <strong className="small">{t(tab.titleZh, tab.titleEn)}</strong>
              <span
                className="xs"
                style={{
                  opacity: isActive ? 0.88 : 0.72,
                  fontWeight: 400,
                }}
              >
                {t(tab.subZh, tab.subEn)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Active Lab View */}
      <div>
        {activeLab === 'micrograd' && <MicrogradLab lang={lang} />}
        {activeLab === 'rlvr' && <PostTrainingRlvrLab lang={lang} />}
        {activeLab === 'kv_roofline' && <KvCacheRooflineLab lang={lang} />}
        {activeLab === 'ai_margin' && <AiUnitMarginLab lang={lang} />}
        {activeLab === 'agent_eval' && <AgentHarnessEvalLab lang={lang} />}
      </div>

      {/* Companion GitHub K1-K6 Starter Tracks Footer Strip */}
      <div
        className="section-card"
        style={{
          padding: '12px 14px',
          background: 'var(--paper)',
          gap: 10,
        }}
        data-testid="hardcore-labs-k1-k6-strip"
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          <div>
            <strong className="small">
              {t(
                '配套开源实践仓库: GitHub K1-K6 硬核起步赛道',
                'Open Companion GitHub K1-K6 Starter Tracks',
              )}
            </strong>
            <span className="xs muted" style={{ marginLeft: 8 }}>
              {t(
                '从浏览器交互直觉过渡到纯 Python/PyTorch 从零代码复现',
                'Continue from interactive browser math into from-scratch Python/PyTorch starter tracks',
              )}
            </span>
          </div>
          <a
            href="https://github.com/jiangweiken22-cmd/arkhe-camp/tree/main/content/electives"
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-outline btn-sm"
          >
            {t('打开 GitHub 完整 K1-K6 目录', 'Open GitHub K1-K6 Repo')}
            <IconExternal size={14} />
          </a>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {COMPANION_K_TRACKS.map((track) => {
            const isMatched = track.labMatch === activeLab;
            return (
              <a
                key={track.code}
                href={track.href}
                target="_blank"
                rel="noopener noreferrer"
                className={`chip xs ${isMatched ? 'chip-ai-core' : ''}`}
                style={{ textDecoration: 'none' }}
              >
                <span>{t(track.labelZh, track.labelEn)}</span>
                <IconExternal size={11} />
              </a>
            );
          })}
        </div>
      </div>
    </section>
  );
};
