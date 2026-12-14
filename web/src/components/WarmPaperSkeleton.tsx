import React from 'react';

export interface WarmPaperSkeletonProps {
  label?: string;
  compact?: boolean;
}

/**
 * 暖纸工作室风轻量骨架屏，供 React.lazy Suspense 过渡使用（尊重 prefers-reduced-motion）。
 */
export const WarmPaperSkeleton: React.FC<WarmPaperSkeletonProps> = ({
  label = '正在铺开暖纸工作区…',
  compact = false,
}) => (
  <div
    className={`warm-skeleton-sheet ${compact ? 'is-compact' : ''}`}
    role="status"
    aria-live="polite"
    data-testid="warm-paper-skeleton"
  >
    <div className="warm-skeleton-bar warm-skeleton-kicker" />
    <div className="warm-skeleton-bar warm-skeleton-title" />
    <div className="warm-skeleton-bar warm-skeleton-line" />
    {!compact && <div className="warm-skeleton-bar warm-skeleton-line is-short" />}
    <span className="xs muted">{label}</span>
  </div>
);
