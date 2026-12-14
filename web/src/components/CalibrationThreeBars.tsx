import React from 'react';

function pct(rate: number | undefined | null): number {
  if (typeof rate !== 'number' || Number.isNaN(rate)) return 0;
  return Math.round(Math.max(0, Math.min(100, rate)));
}

/**
 * 「我猜的 vs AI 沙盘猜的 vs 真人实测」三柱对撞图（复用在试卖沙盘与个人创刊号）
 */
export const CalibrationThreeBars: React.FC<{
  kidTryRate: number;
  simTryRate: number;
  realTryRate: number;
  kidPayRate?: number;
  simPayRate?: number;
  realPayRate?: number;
  showPayMetric: boolean;
  title?: string;
  subtitle?: string;
  aiLabel?: string;
  realLabel?: string;
}> = ({
  kidTryRate,
  simTryRate,
  realTryRate,
  kidPayRate,
  simPayRate,
  realPayRate,
  showPayMetric,
  title = '我猜的 vs AI 沙盘猜的 vs 真人实测',
  subtitle = '三方对撞校准',
  aiLabel = 'AI 沙盘猜的',
  realLabel = '真人实测',
}) => {
  const renderGroup = (
    groupTitle: string,
    kid: number,
    sim: number,
    real: number,
    groupTestId: string,
  ) => {
    const bars = [
      { key: 'kid', label: '我猜的', value: pct(kid), cls: 'is-kid' },
      { key: 'ai', label: aiLabel, value: pct(sim), cls: 'is-ai' },
      { key: 'real', label: realLabel, value: pct(real), cls: 'is-real' },
    ];
    return (
      <div className="sandbox-clash-group" data-testid={groupTestId}>
        <div className="xs muted" style={{ fontWeight: 700 }}>
          {groupTitle}
        </div>
        <div className="sandbox-clash-bars">
          {bars.map((b) => (
            <div key={b.key} className="sandbox-clash-row">
              <span className="xs">{b.label}</span>
              <div className="sandbox-clash-track" aria-hidden="true">
                <div
                  className={`sandbox-clash-fill ${b.cls}`}
                  style={{ width: `${Math.max(4, b.value)}%` }}
                />
              </div>
              <strong className="xs num">{b.value}%</strong>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <div className="sandbox-clash-box" data-testid="sandbox-calibration-three-bars">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <strong className="small">{title}</strong>
        <span className="xs muted">{subtitle}</span>
      </div>
      <div className="sandbox-clash-grid">
        {renderGroup('试用愿意率', kidTryRate, simTryRate, realTryRate, 'clash-bars-try')}
        {showPayMetric &&
          typeof simPayRate === 'number' &&
          typeof realPayRate === 'number' &&
          renderGroup(
            '付费转化率',
            kidPayRate ?? simPayRate,
            simPayRate,
            realPayRate,
            'clash-bars-pay',
          )}
      </div>
    </div>
  );
};
