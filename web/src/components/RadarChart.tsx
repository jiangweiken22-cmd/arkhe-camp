import React from 'react';
import type { Domain } from '@contracts/tutor-api';
import { DOMAIN_LABELS } from '@/data/contentRegistry';
import { PORTFOLIO_DOMAINS_ORDER } from '@/data/seed';

export interface RadarChartProps {
  domainCounts: Partial<Record<Domain, number>>;
  size?: number;
}

export const RadarChart: React.FC<RadarChartProps> = ({ domainCounts, size = 320 }) => {
  const cx = size / 2;
  const cy = size / 2;
  const maxR = size * 0.34;
  const count = PORTFOLIO_DOMAINS_ORDER.length;

  const pointAt = (idx: number, ratio: number) => {
    const angle = (Math.PI * 2 * idx) / count - Math.PI / 2;
    return {
      x: cx + Math.cos(angle) * maxR * ratio,
      y: cy + Math.sin(angle) * maxR * ratio,
    };
  };

  const polygonPoints = PORTFOLIO_DOMAINS_ORDER.map((domain, idx) => {
    const val = domainCounts[domain] ?? 0;
    const ratio = val > 0 ? Math.min(1, 0.35 + val * 0.3) : 0.14;
    const pt = pointAt(idx, ratio);
    return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  }).join(' ');

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label="九大知识域能力雷达图"
      style={{ maxWidth: '100%', height: 'auto' }}
    >
      {/* 同心多边形参考线 */}
      {[0.33, 0.66, 1].map((r) => {
        const pts = PORTFOLIO_DOMAINS_ORDER.map((_, idx) => {
          const p = pointAt(idx, r);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        }).join(' ');
        return (
          <polygon
            key={r}
            points={pts}
            fill="none"
            stroke="var(--rule)"
            strokeWidth={1}
          />
        );
      })}

      {/* 轴线与标签 */}
      {PORTFOLIO_DOMAINS_ORDER.map((domain, idx) => {
        const edge = pointAt(idx, 1);
        const labelPt = pointAt(idx, 1.24);
        const val = domainCounts[domain] ?? 0;
        return (
          <g key={domain}>
            <line
              x1={cx}
              y1={cy}
              x2={edge.x}
              y2={edge.y}
              stroke="var(--rule)"
              strokeWidth={1}
            />
            <text
              x={labelPt.x}
              y={labelPt.y}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="12"
              fill={val > 0 ? 'var(--ink)' : 'var(--ink-3)'}
              fontWeight={val > 0 ? 700 : 400}
            >
              {DOMAIN_LABELS[domain]}
            </text>
          </g>
        );
      })}

      {/* 能力覆盖区域 */}
      <polygon
        points={polygonPoints}
        fill="var(--signal-20)"
        fillOpacity={0.75}
        stroke="var(--ink)"
        strokeWidth={2}
      />

      {PORTFOLIO_DOMAINS_ORDER.map((domain, idx) => {
        const val = domainCounts[domain] ?? 0;
        if (val <= 0) return null;
        const pt = pointAt(idx, Math.min(1, 0.35 + val * 0.3));
        return <circle key={domain} cx={pt.x} cy={pt.y} r={3.5} fill="var(--ink)" />;
      })}
    </svg>
  );
};
