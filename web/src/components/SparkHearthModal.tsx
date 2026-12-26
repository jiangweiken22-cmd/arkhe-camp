import React, { useEffect, useState } from 'react';
import { IconClose, IconExternal, IconSpark } from '@/components/Icons';

export type SparkHearthChapter = 1 | 2 | 3;
export type SparkHearthMode = SparkHearthChapter | 'codex';

export interface SparkHearthChapterMeta {
  id: SparkHearthChapter;
  shortZh: string;
  shortEn: string;
  titleZh: string;
  titleEn: string;
  conceptZh: string;
  conceptEn: string;
}

export const SPARK_HEARTH_CHAPTERS: readonly SparkHearthChapterMeta[] = [
  {
    id: 1,
    shortZh: '第1幕 饥饿城堡',
    shortEn: 'Ch 1 Hungry Castle',
    titleZh: '第 1 幕 · 饥饿的城堡',
    titleEn: 'Ch 1 · The Hungry Castle',
    conceptZh: '切词门牌号 · 自注意力香味丝带 · FFN 锅炉房 · 残差钢梁',
    conceptEn: 'Tokens & House #s, Self-Attention Scent Beams, FFN Boiler & Residual Beams',
  },
  {
    id: 2,
    shortZh: '第2幕 真假苹果',
    shortEn: 'Ch 2 Two Apples',
    titleZh: '第 2 幕 · 真假苹果大迷案',
    titleEn: 'Ch 2 · Two-Apples Mystery',
    conceptZh: '一词多义消歧 · 位置编码打乱 · 因果遮罩迷雾墙',
    conceptEn: 'Polysemy Disambiguation, Position Scramble & Causal Mask Fog Wall',
  },
  {
    id: 3,
    shortZh: '第3幕 失控炉温',
    shortEn: 'Ch 3 Furnace Temp',
    titleZh: '第 3 幕 · 失控的炉温',
    titleEn: 'Ch 3 · Runaway Furnace',
    conceptZh: '实时炉温旋钮 T · 幻觉排险 · 自回归长句接力',
    conceptEn: 'Live Furnace Temperature Dial, Hallucination & Autoregressive Relay',
  },
] as const;

export interface SparkHearthConceptMeta {
  step: string;
  zh: string;
  en: string;
}

export const SPARK_HEARTH_CONCEPTS: readonly SparkHearthConceptMeta[] = [
  { step: '01', zh: '切词与词元编号(Tokenization)', en: 'Tokenization & IDs (BPE)' },
  { step: '02', zh: '词向量语义地图(Embeddings)', en: 'Embedding Meaning Map' },
  { step: '03', zh: '门牌号与位置编码(Position)', en: 'House Numbers (Positional Encoding)' },
  { step: '04', zh: '香味丝带(自注意力)', en: 'Scent Beams (Self-Attention)' },
  { step: '05', zh: '未来迷雾墙(因果遮罩)', en: 'Future Fog Wall (Causal Mask)' },
  { step: '06', zh: '锅炉房 FFN 与残差钢梁(+x)', en: 'Boiler FFN & Residual Beams (+x)' },
  { step: '07', zh: '炉温旋钮 T 与 Top-p 抽词', en: 'Furnace Temp T & Top-p Sampling' },
  { step: '08', zh: '自回归长句接力(Relay)', en: 'Autoregressive Word Relay' },
] as const;

export interface SparkHearthModalProps {
  open: boolean;
  initialChapter?: SparkHearthChapter;
  initialCodex?: boolean;
  lang: 'zh' | 'en' | 'zh-CN';
  onClose: () => void;
}

function resolveInitialMode(
  initialChapter?: SparkHearthChapter,
  initialCodex?: boolean,
): SparkHearthMode {
  if (initialCodex) return 'codex';
  if (initialChapter === 1 || initialChapter === 2 || initialChapter === 3) {
    return initialChapter;
  }
  return 1;
}

export const SparkHearthModal: React.FC<SparkHearthModalProps> = ({
  open,
  initialChapter,
  initialCodex,
  lang,
  onClose,
}) => {
  const isEn = lang === 'en';
  const [selectedMode, setSelectedMode] = useState<SparkHearthMode>(() =>
    resolveInitialMode(initialChapter, initialCodex),
  );

  useEffect(() => {
    if (open) {
      setSelectedMode(resolveInitialMode(initialChapter, initialCodex));
    }
  }, [open, initialChapter, initialCodex]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const rawBase = import.meta.env.BASE_URL || '/';
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
  const qLang = isEn ? 'en' : 'zh-CN';
  const modeParam = selectedMode === 'codex' ? '&codex=1' : `&chapter=${selectedMode}`;
  const src = `${base}games/spark-hearth.html?lang=${qLang}${modeParam}`;

  const activeChapter =
    selectedMode === 'codex' ? null : SPARK_HEARTH_CHAPTERS[selectedMode - 1];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={
        isEn
          ? 'Spark Hearth: Moving Word-Castle 3D Interactive Knowledge Mini-Game'
          : '《星火字堡：移动炉心城堡》3D 互动知识小游戏'
      }
      data-testid="spark-hearth-modal"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 130,
        background: 'rgba(24, 24, 27, 0.58)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '14px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(1180px, 100%)',
          maxHeight: '94vh',
          background: 'var(--surface, #ffffff)',
          border: '1px solid var(--rule-2, #cdc5b7)',
          borderRadius: 'var(--r-card, 14px)',
          boxShadow: '0 24px 64px -12px rgba(24, 24, 27, 0.34)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {/* Top Control Bar */}
        <div
          style={{
            padding: '10px 14px',
            background: 'var(--paper, #faf8f5)',
            borderBottom: '1px solid var(--rule, #e6e0d5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flex: '1 1 360px' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '4px 10px',
                borderRadius: '999px',
                background: '#fff7ed',
                border: '1px solid #f0b97a',
                color: '#9a3412',
                fontSize: '12px',
                fontWeight: 800,
                flexShrink: 0,
              }}
            >
              <IconSpark size={13} />
              <span>
                {isEn
                  ? 'Spark Hearth: Moving Word-Castle (3D)'
                  : '星火字堡：移动炉心城堡 (3D)'}
              </span>
            </span>
            <span style={{ fontSize: '12px', color: 'var(--ink-2, #52525b)', fontWeight: 600, lineHeight: 1.45 }}>
              {activeChapter
                ? isEn
                  ? `${activeChapter.titleEn} · ${activeChapter.conceptEn} · Story/Pro Toggle`
                  : `${activeChapter.titleZh} · ${activeChapter.conceptZh} · 故事/专业双模式`
                : isEn
                  ? '8-Station Interactive LLM Codex · Tokens, Embeddings, Position, Attention, Causal Mask, FFN/+x, Temp & Relay'
                  : '8 站互动大模型原理图鉴 · 切词 · 词向量 · 位置编码 · 自注意力 · 因果遮罩 · FFN/残差 · 炉温 · 自回归接力'}
            </span>
          </div>

          {/* Chapter & 8-Lab Codex Switcher Pills */}
          <div
            role="tablist"
            aria-label={isEn ? 'Switch Spark Hearth Chapter or Codex' : '切换星火字堡章节或互动图鉴'}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}
          >
            {SPARK_HEARTH_CHAPTERS.map((chapter) => {
              const isActive = selectedMode === chapter.id;
              return (
                <button
                  key={chapter.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`sh-modal-chapter-${chapter.id}`}
                  onClick={() => setSelectedMode(chapter.id)}
                  title={isEn ? chapter.conceptEn : chapter.conceptZh}
                  style={{
                    padding: '5px 10px',
                    borderRadius: '999px',
                    border: isActive
                      ? '1px solid #b45309'
                      : '1px solid var(--rule-2, #cdc5b7)',
                    background: isActive ? '#b45309' : 'var(--surface, #ffffff)',
                    color: isActive ? '#ffffff' : 'var(--ink-2, #52525b)',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {isEn ? chapter.shortEn : chapter.shortZh}
                </button>
              );
            })}

            <button
              type="button"
              role="tab"
              aria-selected={selectedMode === 'codex'}
              data-testid="sh-modal-codex"
              onClick={() => setSelectedMode('codex')}
              title={
                isEn
                  ? 'Open all 8 interactive LLM principle mini-labs'
                  : '打开 8 站可动手大模型原理小实验图鉴'
              }
              style={{
                padding: '5px 10px',
                borderRadius: '999px',
                border:
                  selectedMode === 'codex'
                    ? '1px solid var(--ink, #18181b)'
                    : '1px solid #ecc69b',
                background:
                  selectedMode === 'codex' ? 'var(--ink, #18181b)' : '#fff7ed',
                color: selectedMode === 'codex' ? '#ffffff' : '#9a3412',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {isEn ? '8-Lab Codex' : '8站互动图鉴'}
            </button>
          </div>

          {/* External Fullscreen & Close */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="sh-modal-fullscreen-link"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '6px 11px',
                borderRadius: 'var(--r-btn, 10px)',
                border: '1px solid var(--rule-2, #cdc5b7)',
                background: 'var(--surface, #ffffff)',
                color: 'var(--ink, #18181b)',
                fontSize: '12.5px',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              <IconExternal size={13} />
              <span>{isEn ? 'Open Fullscreen' : '新窗口全屏打开'}</span>
            </a>

            <button
              type="button"
              onClick={onClose}
              data-testid="sh-modal-close-btn"
              aria-label={isEn ? 'Close Spark Hearth 3D' : '关闭星火字堡 3D'}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '6px 11px',
                borderRadius: 'var(--r-btn, 10px)',
                border: '1px solid var(--rule-2, #cdc5b7)',
                background: 'var(--surface, #ffffff)',
                color: 'var(--ink, #18181b)',
                fontSize: '12.5px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <IconClose size={14} />
              <span>{isEn ? 'Close' : '关闭'}</span>
            </button>
          </div>
        </div>

        {/* Responsive Embedded 3D Game Frame */}
        <div style={{ background: '#0b1120', flex: '1 1 auto' }}>
          <iframe
            key={src}
            src={src}
            title={
              activeChapter
                ? isEn
                  ? `Spark Hearth 3D: ${activeChapter.titleEn}`
                  : `星火字堡 3D：${activeChapter.titleZh}`
                : isEn
                  ? 'Spark Hearth 3D: 8-Station Interactive LLM Codex'
                  : '星火字堡 3D：8 站互动大模型原理图鉴'
            }
            data-testid="spark-hearth-iframe"
            style={{
              width: '100%',
              height: 'min(78vh, 720px)',
              border: 0,
              display: 'block',
            }}
          />
        </div>
      </div>
    </div>
  );
};

export default SparkHearthModal;
