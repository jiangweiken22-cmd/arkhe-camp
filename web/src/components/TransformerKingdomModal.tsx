import React, { useEffect, useState } from 'react';
import { IconClose, IconExternal, IconSpark } from '@/components/Icons';

export interface TransformerKingdomWorldMeta {
  id: 1 | 2 | 3 | 4 | 5;
  shortZh: string;
  shortEn: string;
  titleZh: string;
  titleEn: string;
  conceptZh: string;
  conceptEn: string;
  courseCodes: string[];
  previewImg?: string;
}

export const TRANSFORMER_KINGDOM_WORLDS: readonly TransformerKingdomWorldMeta[] = [
  {
    id: 1,
    shortZh: 'W1 切词',
    shortEn: 'W1 Token',
    titleZh: 'W1 切词砖厂',
    titleEn: 'W1 Tokenizer Brickworks',
    conceptZh: 'BPE 子词切分与词向量空间',
    conceptEn: 'BPE Subword Tokenization & Embeddings',
    courseCodes: [
      'REQ-01-001',
      'LAB-01-001',
      'LAB-01-002',
      'LAB-01-003',
      'LAB-01-004',
      'KNW-03-003',
    ],
  },
  {
    id: 2,
    shortZh: 'W2 位置',
    shortEn: 'W2 RoPE',
    titleZh: 'W2 位置钟楼',
    titleEn: 'W2 Positional Clocktower',
    conceptZh: 'RoPE 旋转位置编码与长上下文',
    conceptEn: 'RoPE Positional Encoding & Long Context',
    courseCodes: ['SEM-03-008'],
  },
  {
    id: 3,
    shortZh: 'W3 注意力',
    shortEn: 'W3 Attention',
    titleZh: 'W3 注意力剧场',
    titleEn: 'W3 Attention Stage',
    conceptZh: '多头自注意力、Softmax 与因果遮罩',
    conceptEn: 'Multi-Head Self-Attention, Softmax & Causal Mask',
    courseCodes: ['REQ-02-001', 'SEM-03-004', 'KNW-01-018'],
  },
  {
    id: 4,
    shortZh: 'W4 残差KV',
    shortEn: 'W4 KV & FFN',
    titleZh: 'W4 残差与显存地宫',
    titleEn: 'W4 Residual & KV Cavern',
    conceptZh: '残差连接、RMSNorm、FFN 与 KV-Cache / GQA',
    conceptEn: 'Residual Highway, RMSNorm, FFN & KV-Cache / GQA',
    courseCodes: [
      'REQ-02-002',
      'REQ-04-004',
      'LAB-01-006',
      'SEM-03-002',
      'SEM-02-010',
    ],
  },
  {
    id: 5,
    shortZh: 'W5 解码',
    shortEn: 'W5 Decode',
    titleZh: 'W5 解码终极城堡',
    titleEn: 'W5 Decoding Castle',
    conceptZh: 'Temperature、Top-p 核采样与投机解码',
    conceptEn: 'Temperature, Top-p Nucleus & Speculative Decoding',
    courseCodes: ['REQ-01-002', 'LAB-01-005'],
  },
] as const;

const WORLD_CODE_LOOKUP: ReadonlyMap<string, 1 | 2 | 3 | 4 | 5> = new Map(
  TRANSFORMER_KINGDOM_WORLDS.flatMap((world) =>
    world.courseCodes.map((code) => [code.toUpperCase(), world.id] as const),
  ),
);

const RE_WORLD_1 = /\bbpe\b|分词|切词|tokenizer|embedding|词向量/i;
const RE_WORLD_2 = /\brope\b|位置编码|positional/i;
const RE_WORLD_3 = /自注意力|attention|softmax|多头|因果遮罩|q\/k\/v/i;
const RE_WORLD_4 = /残差|residual|rmsnorm|\bffn\b|kv[\s_-]?cache|\bgqa\b|roofline|显存/i;
const RE_WORLD_5 = /temperature|top-p|核采样|解码|decoding|投机解码|\bbeam\b/i;
const RE_GENERIC_TRANSFORMER = /transformer/i;

/**
 * Deterministic course/lesson mapper to Transformer Kingdom World (1..5),
 * or 0 for the 5-World Overworld map on generic Transformer topics, or null.
 */
export function matchTransformerKingdomWorld(input: {
  code?: string;
  title?: string;
  summary?: string;
}): number | null {
  const normalizedCode = (input.code || '').trim().toUpperCase();
  if (normalizedCode) {
    const exact = WORLD_CODE_LOOKUP.get(normalizedCode);
    if (exact) return exact;
  }

  const haystack = `${input.code || ''} ${input.title || ''} ${input.summary || ''}`.trim();
  if (!haystack) return null;

  // Check more specific architectural sub-modules before broader Attention/Tokenizer terms
  if (RE_WORLD_2.test(haystack)) return 2;
  if (RE_WORLD_4.test(haystack)) return 4;
  if (RE_WORLD_5.test(haystack)) return 5;
  if (RE_WORLD_1.test(haystack)) return 1;
  if (RE_WORLD_3.test(haystack)) return 3;
  if (RE_GENERIC_TRANSFORMER.test(haystack)) return 0;

  return null;
}

export interface TransformerKingdomModalProps {
  open: boolean;
  initialWorld?: number | null;
  lang: 'zh' | 'en' | 'zh-CN';
  onClose: () => void;
}

function normalizeWorld(world?: number | null): number {
  if (typeof world === 'number' && Number.isInteger(world) && world >= 1 && world <= 5) {
    return world;
  }
  return 0;
}

export const TransformerKingdomModal: React.FC<TransformerKingdomModalProps> = ({
  open,
  initialWorld,
  lang,
  onClose,
}) => {
  const isEn = lang === 'en';
  const [selectedWorld, setSelectedWorld] = useState<number>(() => normalizeWorld(initialWorld));

  useEffect(() => {
    if (open) {
      setSelectedWorld(normalizeWorld(initialWorld));
    }
  }, [open, initialWorld]);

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
  const worldParam = selectedWorld >= 1 && selectedWorld <= 5 ? `&world=${selectedWorld}` : '';
  const src = `${base}games/transformer-kingdom.html?lang=${qLang}${worldParam}`;

  const activeWorldMeta =
    selectedWorld >= 1 && selectedWorld <= 5
      ? TRANSFORMER_KINGDOM_WORLDS[selectedWorld - 1]
      : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isEn ? 'Transformer Kingdom Interactive Knowledge Mini-Game' : 'Transformer 王国大冒险互动知识小游戏'}
      data-testid="transformer-kingdom-modal"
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                padding: '4px 10px',
                borderRadius: '999px',
                background: 'var(--ai-core-wash, #eaf5f6)',
                border: '1px solid var(--ai-core-edge, #a7d4d9)',
                color: 'var(--ai-core-ink, #0b4951)',
                fontSize: '12px',
                fontWeight: 800,
              }}
            >
              <IconSpark size={13} />
              <span>{isEn ? 'Transformer Kingdom' : 'Transformer 王国大冒险'}</span>
            </span>
            <span style={{ fontSize: '12.5px', color: 'var(--ink-2, #52525b)', fontWeight: 600 }}>
              {activeWorldMeta
                ? isEn
                  ? `${activeWorldMeta.titleEn} · ${activeWorldMeta.conceptEn}`
                  : `${activeWorldMeta.titleZh} · ${activeWorldMeta.conceptZh}`
                : isEn
                  ? '5-World Overworld Map · Zero-API Offline Game'
                  : '5 大世界全景地图 · 零 API 离线可玩'}
            </span>
          </div>

          {/* World Switcher Pills */}
          <div
            role="tablist"
            aria-label={isEn ? 'Switch Transformer Kingdom World' : '切换 Transformer 王国世界关卡'}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedWorld === 0}
              data-testid="tk-modal-world-0"
              onClick={() => setSelectedWorld(0)}
              style={{
                padding: '5px 10px',
                borderRadius: '999px',
                border:
                  selectedWorld === 0
                    ? '1px solid var(--ink, #18181b)'
                    : '1px solid var(--rule-2, #cdc5b7)',
                background: selectedWorld === 0 ? 'var(--ink, #18181b)' : 'var(--surface, #ffffff)',
                color: selectedWorld === 0 ? '#ffffff' : 'var(--ink-2, #52525b)',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {isEn ? 'Overworld' : '大地图'}
            </button>

            {TRANSFORMER_KINGDOM_WORLDS.map((world) => {
              const isActive = selectedWorld === world.id;
              return (
                <button
                  key={world.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  data-testid={`tk-modal-world-${world.id}`}
                  onClick={() => setSelectedWorld(world.id)}
                  title={isEn ? world.conceptEn : world.conceptZh}
                  style={{
                    padding: '5px 10px',
                    borderRadius: '999px',
                    border: isActive
                      ? '1px solid var(--ai-core, #0f5c66)'
                      : '1px solid var(--rule-2, #cdc5b7)',
                    background: isActive ? 'var(--ai-core, #0f5c66)' : 'var(--surface, #ffffff)',
                    color: isActive ? '#ffffff' : 'var(--ink-2, #52525b)',
                    fontSize: '12px',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {isEn ? world.shortEn : world.shortZh}
                </button>
              );
            })}
          </div>

          {/* External Fullscreen & Close */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <a
              href={src}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="tk-modal-fullscreen-link"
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
              data-testid="tk-modal-close-btn"
              aria-label={isEn ? 'Close Transformer Kingdom' : '关闭 Transformer 王国大冒险'}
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

        {/* Responsive Embedded Game Frame */}
        <div style={{ background: '#0b1120', flex: '1 1 auto' }}>
          <iframe
            key={src}
            src={src}
            title={
              activeWorldMeta
                ? isEn
                  ? `Transformer Kingdom: ${activeWorldMeta.titleEn}`
                  : `Transformer 王国大冒险：${activeWorldMeta.titleZh}`
                : isEn
                  ? 'Transformer Kingdom: 5-World Interactive AI Game'
                  : 'Transformer 王国大冒险：5 大世界 AI 原理互动小游戏'
            }
            data-testid="transformer-kingdom-iframe"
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

export default TransformerKingdomModal;
