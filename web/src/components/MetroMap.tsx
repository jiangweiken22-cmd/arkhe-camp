import React, { useState } from 'react';
import type { StationNumber } from '@contracts/tutor-api';
import type { TrackStationConfig } from '@/config/tracks';
import { useI18n } from '@/i18n';
import type { MentorKidRow, StationProgress } from '@/types/domain';
import { getStationNumberLabel } from '@/services/tutorApi';

export interface MetroMapProps {
  view: 'kid' | 'mentor' | 'parent';
  orientation: 'vertical' | 'horizontal';
  trackStations: TrackStationConfig[];
  progressList: StationProgress[];
  currentStation: StationNumber;
  loopActive?: boolean;
  allowFreeJump?: boolean;
  showInsufficientBadge?: boolean;
  markers?: MentorKidRow[];
  onSelectStation?: (station: StationNumber) => void;
  onSelectKid?: (kidId: string) => void;
  onOpenFullMap?: () => void;
}

export const MetroMap: React.FC<MetroMapProps> = ({
  view,
  orientation,
  trackStations,
  progressList,
  currentStation,
  loopActive = false,
  allowFreeJump = true,
  showInsufficientBadge = true,
  markers = [],
  onSelectStation,
  onSelectKid,
  onOpenFullMap,
}) => {
  const { tr } = useI18n();
  const [expandedStation, setExpandedStation] = useState<number | null>(null);

  const progressMap = new Map(progressList.map((p) => [p.station, p]));

  // 横排收起态（探险模式顶部 56px 进度条）
  if (orientation === 'horizontal') {
    const activeCfg = trackStations.find((s) => s.station === currentStation) ?? trackStations[0];
    return (
      <button
        type="button"
        className="metro-bar"
        onClick={onOpenFullMap}
        aria-label="展开完整地铁线路图"
        data-testid="metro-horizontal-bar"
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <span className="num" style={{ fontWeight: 900 }}>
            {getStationNumberLabel(activeCfg.station)}
          </span>
          <strong style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {activeCfg.name}
          </strong>
        </div>
        <div className="metro-bar-dots" aria-hidden="true">
          {trackStations.map((st) => {
            const p = progressMap.get(st.station);
            const isCurrent = st.station === currentStation;
            const cls = isCurrent
              ? 'metro-dot is-current'
              : p?.status === 'passed'
                ? 'metro-dot is-passed'
                : p?.status === 'insufficient' && showInsufficientBadge
                  ? 'metro-dot is-insufficient'
                  : 'metro-dot';
            return <span key={st.station} className={cls} />;
          })}
        </div>
        <span className="xs muted" style={{ whiteSpace: 'nowrap' }}>
          {tr('路线图', 'Map')}
        </span>
      </button>
    );
  }

  // 竖排完整地铁线路图（含 ④ -> ②/③ 环线）
  const rowCount = trackStations.length;
  const rowStep = 88;
  const svgH = rowCount * rowStep;
  const lineX = 24;

  const yOf = (index: number) => index * rowStep + rowStep / 2;

  return (
    <div
      className="metro-svg-wrap"
      data-view={view}
      data-testid={`metro-vertical-${view}`}
    >
      <svg
        className="metro-track-overlay"
        viewBox={`0 0 64 ${svgH}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {/* 主线底轨 */}
        <line
          x1={lineX}
          y1={yOf(0)}
          x2={lineX}
          y2={yOf(rowCount - 1)}
          stroke="var(--rule)"
          strokeWidth={4}
          strokeLinecap="round"
        />
        {/* 已走过的主线（温润墨绿） */}
        {currentStation > 1 && (
          <line
            x1={lineX}
            y1={yOf(0)}
            x2={lineX}
            y2={yOf(currentStation - 1)}
            stroke="var(--evidence)"
            strokeWidth={4}
            strokeLinecap="round"
          />
        )}
        {/* ④ 验证失败绕回 ②③ 环线 */}
        <path
          d={`M ${lineX} ${yOf(3)} C 56 ${yOf(3)}, 56 ${yOf(1)}, ${lineX + 2} ${yOf(1)}`}
          fill="none"
          stroke={loopActive ? 'var(--ink)' : 'var(--rule)'}
          strokeWidth={loopActive ? 3 : 2}
          strokeDasharray={loopActive ? undefined : '4 4'}
          pathLength={1}
          className={loopActive ? 'loop-draw-anim' : undefined}
        />
        <path
          d={`M 51 ${(yOf(2) + yOf(3)) / 2} Q 46 ${yOf(2)} ${lineX + 2} ${yOf(2)}`}
          fill="none"
          stroke={loopActive ? 'var(--ink)' : 'var(--rule)'}
          strokeWidth={2}
          strokeDasharray={loopActive ? undefined : '4 4'}
        />

        {/* 六站圆点 */}
        {trackStations.map((st, idx) => {
          const p = progressMap.get(st.station);
          const cy = yOf(idx);
          const isCurrent = view === 'kid' && st.station === currentStation;
          const isPassed = p?.status === 'passed';
          const isInsufficient =
            showInsufficientBadge && p?.status === 'insufficient' && !isCurrent;
          const isLocked = view === 'kid' && !allowFreeJump && p?.status === 'locked' && !isCurrent;

          return (
            <g key={st.station}>
              {isCurrent && (
                <circle
                  cx={lineX}
                  cy={cy}
                  r={14}
                  fill="var(--signal-20)"
                  stroke="var(--signal-edge)"
                  strokeWidth={1.5}
                  className="station-breathe-halo"
                />
              )}
              {isInsufficient && (
                <circle
                  cx={lineX}
                  cy={cy}
                  r={12}
                  fill="none"
                  stroke="var(--caution)"
                  strokeWidth={2}
                  strokeDasharray="3 3"
                />
              )}
              <circle
                cx={lineX}
                cy={cy}
                r={8}
                fill={
                  isCurrent
                    ? 'var(--signal)'
                    : isPassed
                      ? 'var(--evidence)'
                      : isInsufficient
                        ? 'var(--caution-wash)'
                        : 'var(--surface)'
                }
                stroke={
                  isCurrent
                    ? 'var(--signal)'
                    : isPassed
                      ? 'var(--evidence)'
                      : isLocked
                        ? 'var(--rule-2)'
                        : 'var(--rule-2)'
                }
                strokeWidth={2.2}
                strokeDasharray={!isCurrent && !isPassed && !isInsufficient ? '3 2.5' : undefined}
              />
              {isPassed && !isCurrent && (
                <path
                  d={`M ${lineX - 3.5} ${cy} l 2.5 2.5 l 4.5 -4.5`}
                  fill="none"
                  stroke="var(--on-dark)"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
            </g>
          );
        })}
      </svg>

      <div className="metro-vertical">
        {trackStations.map((st) => {
          const p = progressMap.get(st.station);
          const isCurrent = view === 'kid' && st.station === currentStation;
          const isNext = view === 'kid' && st.station === currentStation + 1;
          const isLocked =
            view === 'kid' && !allowFreeJump && p?.status === 'locked' && !isCurrent;
          const isInsufficient =
            showInsufficientBadge && p?.status === 'insufficient' && !isCurrent;

          const stationKids =
            view === 'mentor' ? markers.filter((m) => m.current_station === st.station) : [];
          const isExpanded = expandedStation === st.station;
          const visibleKids = isExpanded ? stationKids : stationKids.slice(0, 6);
          const overflowCount = Math.max(0, stationKids.length - visibleKids.length);

          const rowInner = (
            <>
              <span aria-hidden="true" />
              <div className="metro-meta">
                <div className="metro-title">
                  <span className="num xs weak">{getStationNumberLabel(st.station)}</span>
                  <span>{st.name}</span>
                  {isInsufficient && (
                    <span className="chip chip-caution" style={{ padding: '1px 6px' }}>
                      {tr('证据还不够', 'More Evidence')}
                    </span>
                  )}
                </div>

                {view === 'kid' && (isCurrent || isNext) && (
                  <div className="metro-hint">{st.next_deliverable_hint}</div>
                )}

                {view === 'mentor' && (
                  <div className="mentor-markers">
                    {stationKids.length === 0 ? (
                      <span className="xs weak">暂无学生</span>
                    ) : (
                      <>
                        {visibleKids.map((kid) => {
                          const lvlCls =
                            kid.stuck_level === 'red'
                              ? 'kid-marker is-red'
                              : kid.stuck_level === 'orange'
                                ? 'kid-marker is-orange'
                                : 'kid-marker';
                          return (
                            <button
                              key={kid.kid_id}
                              type="button"
                              className={lvlCls}
                              title={`${kid.kid_name} · 卡住分 ${kid.stuck_score.toFixed(2)}`}
                              onClick={() => onSelectKid?.(kid.kid_id)}
                            >
                              {kid.kid_name.slice(0, 1)}
                            </button>
                          );
                        })}
                        {overflowCount > 0 && (
                          <button
                            type="button"
                            className="kid-marker kid-marker-more num"
                            onClick={() => setExpandedStation(st.station)}
                          >
                            +{overflowCount}
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}

                {view === 'parent' && (
                  <div style={{ marginTop: 4 }}>
                    {p?.status === 'passed' || p?.status === 'current' ? (
                      <div className="parent-thumb-card">
                        <span className="xs muted">
                          {p.status === 'passed' ? '已点亮' : '进行中'}
                        </span>
                        <span className="xs">{p.summary_note || st.next_deliverable_hint}</span>
                      </div>
                    ) : (
                      <span className="xs weak">尚未到达</span>
                    )}
                  </div>
                )}
              </div>
            </>
          );

          return (
            <div key={st.station} style={{ minHeight: `${rowStep}px`, display: 'flex', alignItems: 'center' }}>
              {view === 'mentor' ? (
                <div className="metro-row">{rowInner}</div>
              ) : (
                <button
                  type="button"
                  className={`metro-row ${isCurrent ? 'is-current-row' : ''}`}
                  disabled={view === 'parent' || isLocked}
                  onClick={() => onSelectStation?.(st.station)}
                  aria-current={isCurrent ? 'step' : undefined}
                  data-testid={`metro-station-btn-${st.station}`}
                >
                  {rowInner}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
