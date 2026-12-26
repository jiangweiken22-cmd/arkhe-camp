import React, { useEffect } from 'react';
import { IconClose, IconExternal, IconSpark } from '@/components/Icons';

export interface SparkHearthConceptMeta {
  step: string;
  zh: string;
  en: string;
}

export const SPARK_HEARTH_CONCEPTS: readonly SparkHearthConceptMeta[] = [
  { step: '01', zh: '字堡+门牌号(位置编码)', en: 'Word-Castles & Numbers (Positional Encoding)' },
  { step: '02', zh: '香味丝带(自注意力)', en: 'Scent Beams (Self-Attention)' },
  { step: '03', zh: '锅炉房(FFN)', en: 'Boiler (FFN)' },
  { step: '04', zh: '钢梁直通(残差)', en: 'Steel Beams (Residual)' },
  { step: '05', zh: '叠层盖楼', en: 'Layer Stacking' },
  { step: '06', zh: '云海星环(下一字预测)', en: 'Star Rings (Next-Token Softmax)' },
] as const;

export interface SparkHearthModalProps {
  open: boolean;
  lang: 'zh' | 'en' | 'zh-CN';
  onClose: () => void;
}

export const SparkHearthModal: React.FC<SparkHearthModalProps> = ({
  open,
  lang,
  onClose,
}) => {
  const isEn = lang === 'en';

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
  const src = `${base}games/spark-hearth.html?lang=${isEn ? 'en' : 'zh-CN'}`;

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
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flex: '1 1 560px' }}>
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
              {isEn
                ? 'Word-Castles & Numbers (Positional Encoding) · Scent Beams (Self-Attention) · Boiler (FFN) · Steel Beams (Residual) · Layer Stacking · Star Rings (Next-Token Softmax)'
                : '字堡+门牌号(位置编码) · 香味丝带(自注意力) · 锅炉房(FFN) · 钢梁直通(残差) · 叠层盖楼 · 云海星环(下一字预测)'}
            </span>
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
              isEn
                ? 'Spark Hearth: Moving Word-Castle 3D Transformer Mini-Game'
                : '星火字堡：移动炉心城堡 3D Transformer 互动知识小游戏'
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
