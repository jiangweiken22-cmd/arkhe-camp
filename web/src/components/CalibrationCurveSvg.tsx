import React, { useMemo } from 'react';
import { extractCalibrationSeries } from '@/utils/predictionMath';
import type { PredictionRecord } from '@/types/domain';

/**
 * 可复用的「我的预言准确度成长折线（SVG）」——同时用于工作台与个人创刊号
 * 独立拆出以避免 PortfolioPage 反向打包完整 TwinCalibrationPanel。
 */
export const CalibrationCurveSvg: React.FC<{
  predictions: PredictionRecord[];
  compact?: boolean;
}> = ({ predictions, compact = false }) => {
  const series = useMemo(() => extractCalibrationSeries(predictions), [predictions]);
  const avgOverconf = useMemo(() => {
    if (series.length === 0) return 0;
    const sum = series.reduce((acc, p) => acc + p.overconfidence, 0);
    return Number((sum / series.length).toFixed(2));
  }, [series]);

  if (series.length === 0) {
    return (
      <div className="section-card" data-testid="calibration-curve-empty">
        <div className="xs muted">
          完成首轮「先预测 → 锁定 → 真人实测开封」后，这里会自动绘出你的预言准确度成长折线。
        </div>
      </div>
    );
  }

  const W = compact ? 310 : 540;
  const H = compact ? 150 : 185;
  const padL = 40;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const xFor = (i: number) =>
    series.length <= 1 ? padL + plotW / 2 : padL + (i / (series.length - 1)) * plotW;
  const yFor = (acc: number) => padT + plotH * (1 - Math.max(0, Math.min(100, acc)) / 100);

  const poly = series.map((pt, i) => `${xFor(i).toFixed(1)},${yFor(pt.accuracy).toFixed(1)}`).join(' ');

  return (
    <div className="section-card" data-testid="calibration-curve-svg">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
        <strong className="small">我的预言准确度成长折线</strong>
        <span className={`chip num ${avgOverconf > 0.12 ? 'chip-caution' : 'chip-evidence'}`}>
          过度自信指数：{avgOverconf >= 0 ? `+${Math.round(avgOverconf * 100)}%` : `${Math.round(avgOverconf * 100)}%`}
          {avgOverconf > 0.12 ? '（略偏乐观）' : '（校准稳健）'}
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img" aria-label="预言准确度成长折线图">
        {[0, 50, 100].map((v) => {
          const y = yFor(v);
          return (
            <g key={v}>
              <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="var(--rule)" strokeWidth="1" strokeDasharray="3 3" />
              <text x={padL - 6} y={y + 4} textAnchor="end" fontSize="10" fill="var(--ink-2)">
                {v}%
              </text>
            </g>
          );
        })}
        <polyline
          fill="none"
          stroke="var(--ink)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={poly}
        />
        {series.map((pt, i) => {
          const cx = xFor(i);
          const cy = yFor(pt.accuracy);
          return (
            <g key={pt.round}>
              <circle cx={cx} cy={cy} r={5.5} fill="var(--signal)" stroke="var(--surface)" strokeWidth="2" />
              <text x={cx} y={cy - 9} textAnchor="middle" fontSize="10" fontWeight="700" fill="var(--ink)">
                {pt.accuracy}%
              </text>
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="10" fill="var(--ink-2)">
                第{pt.round}轮
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
