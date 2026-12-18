import React from 'react';
import { useI18n } from '@/i18n';
import { IconSpark } from '@/components/Icons';

export interface ObservableDimensionScore {
  id: string;
  labelZh: string;
  labelEn: string;
  level: 1 | 2 | 3 | 4 | 5;
  evidenceNoteZh: string;
  evidenceNoteEn: string;
}

export const GROWTH_LEVEL_META: Record<
  1 | 2 | 3 | 4 | 5,
  { tagZh: string; tagEn: string; descZh: string; descEn: string }
> = {
  1: {
    tagZh: 'L1 · 需协助',
    tagEn: 'L1 · Guided',
    descZh: '能在步骤提示和同伴/导师协助下完成观察与记录',
    descEn: 'Completes observations and records with step-by-step guidance',
  },
  2: {
    tagZh: 'L2 · 能模仿',
    tagEn: 'L2 · Modeled',
    descZh: '能参照样例独立完成单次访谈、实验或原型操作',
    descEn: 'Reproduces interviews, labs, or prototypes independently from examples',
  },
  3: {
    tagZh: 'L3 · 独立做',
    tagEn: 'L3 · Independent',
    descZh: '能无代写完成站点实证闭环并根据反馈自主修订',
    descEn: 'Executes evidence loops without ghostwriting and iterates on feedback',
  },
  4: {
    tagZh: 'L4 · 跨场景迁移',
    tagEn: 'L4 · Transferable',
    descZh: '能把 AI 原理、边界考卷与止损思维迁移到陌生新问题',
    descEn: 'Transfers AI principles, edge-case evals, and stop-loss discipline to novel problems',
  },
  5: {
    tagZh: 'L5 · 能教同伴',
    tagEn: 'L5 · Peer Mentor',
    descZh: '能清晰拆解底层原理、帮同伴排障并带领团队复盘',
    descEn: 'Explains mechanisms clearly, debugs peer work, and leads structured reviews',
  },
};

export interface GrowthMirrorCardProps {
  dimensions: ObservableDimensionScore[];
  title?: string;
  editable?: boolean;
  onChangeLevel?: (id: string, nextLevel: 1 | 2 | 3 | 4 | 5) => void;
}

export const GrowthMirrorCard: React.FC<GrowthMirrorCardProps> = ({
  dimensions,
  title,
  editable = false,
  onChangeLevel,
}) => {
  const { isEn, tr } = useI18n();
  const cx = 120;
  const cy = 115;
  const maxR = 78;
  const n = Math.max(3, dimensions.length);

  const pointAt = (index: number, level: number) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / n;
    const r = (level / 5) * maxR;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  const polygonPoints = dimensions
    .map((d, i) => {
      const pt = pointAt(i, d.level);
      return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <section className="section-card" data-testid="growth-mirror-card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <span className="chip chip-evidence">
            <IconSpark size={13} />
            {tr('5 级可观察能力成长镜子（L1–L5 · 去百分制焦虑）', '5-Level Observable Growth Mirror (L1–L5 · No Percentage Anxiety)')}
          </span>
          <h3 className="h2" style={{ marginTop: 6 }}>
            {title || tr('可观察行为成长镜子', 'Observable Capability Growth Mirror')}
          </h3>
        </div>
        <span className="xs muted">
          {tr('L1 需协助 → L3 独立做 → L5 能教同伴', 'L1 Guided → L3 Independent → L5 Peer Mentor')}
        </span>
      </div>

      <div className="d12-growth-mirror-layout">
        {/* 五维 SVG 成长雷达 */}
        <svg
          viewBox="0 0 240 230"
          style={{ width: '100%', maxWidth: 240, height: 'auto', margin: '0 auto', display: 'block' }}
          role="img"
          aria-label={tr('五级能力成长镜子雷达图', '5-Level Growth Mirror Radar')}
        >
          {[1, 2, 3, 4, 5].map((ring) => (
            <polygon
              key={ring}
              points={dimensions
                .map((_, i) => {
                  const pt = pointAt(i, ring);
                  return `${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
                })
                .join(' ')}
              fill="none"
              stroke="var(--rule)"
              strokeDasharray={ring === 5 ? undefined : '2 2'}
            />
          ))}
          {dimensions.map((d, i) => {
            const outer = pointAt(i, 5);
            const lbl = pointAt(i, 6.1);
            return (
              <g key={d.id}>
                <line x1={cx} y1={cy} x2={outer.x} y2={outer.y} stroke="var(--rule)" />
                <text
                  x={lbl.x}
                  y={lbl.y}
                  textAnchor="middle"
                  fontSize={9}
                  fill="var(--ink-2)"
                  fontWeight={600}
                >
                  {(isEn ? d.labelEn : d.labelZh).slice(0, 10)}
                </text>
              </g>
            );
          })}
          <polygon
            points={polygonPoints}
            fill="rgba(27, 127, 86, 0.18)"
            stroke="var(--evidence)"
            strokeWidth={2}
          />
          {dimensions.map((d, i) => {
            const pt = pointAt(i, d.level);
            return <circle key={d.id} cx={pt.x} cy={pt.y} r={3.5} fill="var(--signal)" />;
          })}
        </svg>

        {/* 行为描述卡片列表 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
          {dimensions.map((d) => {
            const meta = GROWTH_LEVEL_META[d.level];
            return (
              <div
                key={d.id}
                style={{
                  padding: '8px 12px',
                  borderRadius: 'var(--r-sm)',
                  background: 'var(--paper)',
                  border: '1px solid var(--rule)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong className="small">{isEn ? d.labelEn : d.labelZh}</strong>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span className="chip chip-evidence">{isEn ? meta.tagEn : meta.tagZh}</span>
                    {editable && onChangeLevel && (
                      <select
                        className="select-compact"
                        value={d.level}
                        onChange={(e) => onChangeLevel(d.id, Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                        aria-label={isEn ? d.labelEn : d.labelZh}
                      >
                        {([1, 2, 3, 4, 5] as const).map((lv) => (
                          <option key={lv} value={lv}>
                            L{lv}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
                <div className="xs muted">{isEn ? meta.descEn : meta.descZh}</div>
                <div className="xs" style={{ color: 'var(--evidence-ink)' }}>
                  {isEn ? d.evidenceNoteEn : d.evidenceNoteZh}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
