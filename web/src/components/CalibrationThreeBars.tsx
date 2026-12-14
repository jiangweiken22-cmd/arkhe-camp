import React from 'react';

function pct(rate: number | undefined | null): number {
  if (typeof rate !== 'number' || Number.isNaN(rate)) return 0;
  return Math.round(Math.max(0, Math.min(1, rate)) * 100);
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
}> = ({
  kidTryRate,
  simTryRate,
  realTryRate,
  kidPayRate,
  simPayRate,
  realPayRate,
  showPayMetric,
}) => {
  const renderGroup = (
    title: string,
    kid: number,
    sim: number,
    real: number,
    groupTestId: string,
  ) => {
    const bars = [
      { key: 'kid', label: '我猜的', value: pct(kid), cls: 'is-kid' },
      { key: 'ai', label: 'AI 沙盘猜的', value: pct(sim), cls: 'is-ai' },
      { key: 'real', label: '真人实测', value: pct(real), cls: 'is-real' },
    ];
    return (
      <div className="sandbox-clash-group" data-testid={groupTestId}>
        <div className="xs muted" style={{ fontWeight: 700 }}>
          {title}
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
        <strong className="small">我猜的 vs AI 沙盘猜的 vs 真人实测</strong>
        <span className="xs muted">三方对撞校准</span>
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
