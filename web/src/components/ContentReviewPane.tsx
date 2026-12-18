import React, { useEffect, useMemo, useState } from 'react';
import type { ContentStatus, Track } from '@contracts/tutor-api';
import { TRACK_CONFIGS } from '@/config/tracks';
import { useI18n } from '@/i18n';
import {
  evaluatePublishGate,
  getContentTypeLabel,
  getLocalizedLectureView,
  getLocalizedRangeView,
  getLocalizedTemplateView,
} from '@/data/contentRegistry';
import type {
  ContentItemWrapper,
  D6ContentType,
  HintsData,
  KnowledgeCardData,
  LectureData,
  RangeData,
  RoleData,
  RubricData,
  TemplateData,
} from '@/types/domain';
import { KnowledgeCard } from '@/components/KnowledgeCard';

export interface ContentReviewPaneProps {
  items: ContentItemWrapper[];
  mentorName: string;
  initialSelectedId?: string | null;
  onUpdateStatus: (id: string, status: ContentStatus, reviewNote?: string) => void;
}

const STATUS_LABELS: Record<ContentStatus, string> = {
  draft: '待审初稿',
  reviewed: '已审结构',
  published: '已发布',
  archived: '已归档',
};

const TRACK_LIST = Object.values(TRACK_CONFIGS);

export const ContentReviewPane: React.FC<ContentReviewPaneProps> = ({
  items,
  mentorName,
  initialSelectedId = null,
  onUpdateStatus,
}) => {
  const { isEn } = useI18n();
  const [typeFilter, setTypeFilter] = useState<'all' | D6ContentType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ContentStatus>('all');
  const [selectedId, setSelectedId] = useState<string>(() => initialSelectedId || items[0]?.id || '');
  const [previewTrack, setPreviewTrack] = useState<Track>('senior');
  const [rejectReason, setRejectReason] = useState('');

  useEffect(() => {
    if (initialSelectedId) {
      setSelectedId(initialSelectedId);
      setTypeFilter('all');
      setStatusFilter('all');
    }
  }, [initialSelectedId]);

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        if (typeFilter !== 'all' && item.content_type !== typeFilter) return false;
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        return true;
      }),
    [items, typeFilter, statusFilter],
  );

  const selected = filtered.find((i) => i.id === selectedId) ?? filtered[0] ?? null;
  const gate = selected ? evaluatePublishGate(selected) : { ok: false, reasons: [] };
  const previewConfig = TRACK_CONFIGS[previewTrack];

  const renderPreview = (item: ContentItemWrapper) => {
    if (item.content_type === 'card') {
      return <KnowledgeCard card={item.payload as KnowledgeCardData} />;
    }
    if (item.content_type === 'template') {
      const tpl = item.payload as TemplateData;
      const tplView = getLocalizedTemplateView(tpl, isEn);
      return (
        <div className="kcard">
          <h3 className="h3">{tplView.title}</h3>
          <p className="small muted">{tplView.intro}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {tpl.sections.map((s) => (
              <div key={s.id} className="section-card">
                <div className="small" style={{ fontWeight: 700 }}>
                  {s.label} <span className="xs muted">({s.field_type})</span>
                </div>
                {s.help && <div className="xs muted">{s.help}</div>}
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (item.content_type === 'rubric') {
      const rub = item.payload as RubricData;
      return (
        <div className="kcard">
          <h3 className="h3">
            量规 · 及格线 <span className="num">{rub.pass_score}</span> 分
          </h3>
          {rub.dimensions.map((d) => (
            <div key={d.id} className="section-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong>{d.name}</strong>
                <span className="xs muted num">
                  权重 {Math.round(d.weight * 100)}% · 证据占比 {Math.round(d.evidence_weight * 100)}%
                </span>
              </div>
              <div className="xs muted">
                缺口提示（{previewConfig.label}）：{d.missing_hint[previewConfig.track]}
              </div>
            </div>
          ))}
        </div>
      );
    }
    if (item.content_type === 'hints') {
      const hints = item.payload as HintsData;
      return (
        <div className="kcard">
          <h3 className="h3">提示阶梯（{hints.stuck_points.length} 个卡点）</h3>
          {hints.stuck_points.map((sp) => (
            <div key={sp.id} className="section-card">
              <strong>{sp.label}</strong>
              {sp.levels.map((lv) => (
                <div key={lv.level} className="small">
                  <span className="chip num">L{lv.level}</span> {lv.text}
                </div>
              ))}
            </div>
          ))}
        </div>
      );
    }
    if (item.content_type === 'lecture') {
      const lec = item.payload as LectureData;
      const lecView = getLocalizedLectureView(lec, isEn);
      return (
        <div className="kcard" data-testid="review-preview-lecture">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <span className="chip">
              互动讲堂 · {previewConfig.d6_build_bench.lecture_style === 'blocks' ? '积木分镜态' : '工程链路态'}
            </span>
            <span className="xs muted num">{lec.acts.length} 幕（禁止自动连播）</span>
          </div>
          <h3 className="h3">{lecView.title}</h3>
          <p className="small muted">{lecView.summary}</p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {lecView.acts.map((act) => (
              <div key={act.act_no} className="section-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong className="small">
                    第 {act.act_no} 幕 · {act.displayTitle}
                  </strong>
                  <span className={`xs num ${act.narration.length > 120 ? 'stuck-pill-red' : 'muted'}`}>
                    {act.narration.length}/120 字
                  </span>
                </div>
                <p className="small">{act.displayNarration}</p>
                <div className="xs muted">好奇同学问：“{act.displayQuestion}”</div>
                <div className="xs" style={{ color: 'var(--evidence-ink)' }}>
                  必停动手（{act.do_step.target_zone}）：{act.displayDoInstruction}
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }
    if (item.content_type === 'range') {
      const rng = item.payload as RangeData;
      const rngView = getLocalizedRangeView(rng, isEn);
      return (
        <div className="kcard" data-testid="review-preview-range">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <span className="chip">故障靶场 · 靶子预览</span>
            <span className="xs muted">
              适用档位：{rng.tracks.join(' / ')} · 提示阶梯 {rng.hint_ladder_id}
            </span>
          </div>
          <h3 className="h3">{rngView.title}</h3>
          <p className="small muted">{rngView.summary}</p>
          <div className="section-card">
            <div className="xs muted">初始故障提示词（broken_prompt）</div>
            <div className="small">{rngView.brokenPrompt}</div>
          </div>
          <div className="chip chip-caution" style={{ whiteSpace: 'normal' }}>
            典型故障现象：{rngView.symptom}
          </div>
          <div className="xs" style={{ color: 'var(--evidence-ink)' }}>
            过关规则：{rngView.passRule}
          </div>
        </div>
      );
    }
    const role = item.payload as RoleData;
    return (
      <div className="practice-stage" style={{ minHeight: 'auto' }}>
        <div className="practice-banner">{previewConfig.copy.practice_banner}</div>
        <h3 className="h3">{role.name}</h3>
        <p className="small" style={{ color: 'var(--practice-ink-2)' }}>
          {role.public_profile.one_liner}
        </p>
        <div className="practice-bubble-role">
          {role.track_overrides?.[previewConfig.track]?.public_profile?.opening_line ??
            role.public_profile.opening_line}
        </div>
      </div>
    );
  };

  return (
    <div className="mentor-layout" data-testid="content-review-pane">
      {/* 左侧筛选与条目列表 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--rule)',
            borderRadius: 'var(--r-card)',
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {(['all', 'card', 'lecture', 'range', 'rubric', 'template', 'hints', 'role'] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`btn btn-sm ${typeFilter === t ? 'btn-ink' : 'btn-outline'}`}
                onClick={() => setTypeFilter(t)}
                data-testid={`content-filter-${t}`}
              >
                {t === 'all' ? '全部类型' : getContentTypeLabel(t)}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {(['all', 'draft', 'reviewed', 'published'] as const).map((st) => (
              <button
                key={st}
                type="button"
                className={`btn btn-sm ${statusFilter === st ? 'btn-ink' : 'btn-outline'}`}
                onClick={() => setStatusFilter(st)}
              >
                {st === 'all' ? '全部状态' : STATUS_LABELS[st]}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 560, overflowY: 'auto' }}>
          {filtered.map((item) => {
            const itemGate = evaluatePublishGate(item);
            return (
              <button
                key={item.id}
                type="button"
                className={`queue-row ${selected?.id === item.id ? 'is-selected' : ''}`}
                onClick={() => setSelectedId(item.id)}
                data-testid={`content-item-${item.id}`}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className="chip">{getContentTypeLabel(item.content_type)}</span>
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    {!itemGate.ok && (
                      <span className="chip stuck-pill-red">未过发布门槛</span>
                    )}
                    <span className="chip">{STATUS_LABELS[item.status]}</span>
                  </div>
                </div>
                <strong className="small">{item.title}</strong>
                <span className="xs muted">{item.summary}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 右侧实时预览与发布门槛校验 */}
      <div
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--rule)',
          borderRadius: 'var(--r-card)',
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
        }}
      >
        {!selected ? (
          <p className="muted">当前筛选条件下暂无内容条目。</p>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <div>
                <div className="xs muted num">
                  {selected.id} · 作者：{selected.authors.join(', ')} · 更新于 {selected.updated_at}
                </div>
                <h2 className="h2" style={{ marginTop: 2 }}>
                  {selected.title}
                </h2>
              </div>

              {/* 一键切换 junior / senior 预览效果 */}
              <div style={{ display: 'inline-flex', gap: 6 }}>
                {TRACK_LIST.map((cfg) => (
                  <button
                    key={cfg.track}
                    type="button"
                    className={`btn btn-sm ${previewTrack === cfg.track ? 'btn-ink' : 'btn-outline'}`}
                    onClick={() => setPreviewTrack(cfg.track)}
                    data-testid={`preview-track-${cfg.track}`}
                  >
                    预览：{cfg.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 按目标档位令牌实时预览孩子端效果 */}
            <div
              data-track={previewConfig.layout.typography_scale}
              style={{
                padding: 14,
                borderRadius: 'var(--r-card)',
                background: 'var(--paper)',
                border: '1px solid var(--rule)',
              }}
            >
              {renderPreview(selected)}
            </div>

            {/* 发布门槛检查区 */}
            {!gate.ok && (
              <div className="gate-blocked-box" role="alert" data-testid="publish-gate-blocked">
                <strong>发布已拦截：该条目未满足教研发布门槛</strong>
                <ul style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {gate.reasons.map((reason, idx) => (
                    <li key={idx}>• {reason}</li>
                  ))}
                </ul>
              </div>
            )}

            {selected.review_note && (
              <div className="chip">
                最近审定备注（{selected.reviewed_by || mentorName}）：{selected.review_note}
              </div>
            )}

            {/* 审定操作栏 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 10, borderTop: '1px solid var(--rule)' }}>
              <input
                type="text"
                className="field-input"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="退回修改原因（点击退回时必填）……"
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => {
                    const note =
                      rejectReason.trim() ||
                      (gate.reasons.length > 0 ? gate.reasons.join('；') : '请按教研规范补充后重提');
                    onUpdateStatus(selected.id, 'draft', note);
                    setRejectReason('');
                  }}
                >
                  退回修改
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!gate.ok || selected.status === 'published'}
                  onClick={() => onUpdateStatus(selected.id, 'published', '真人导师审定通过并发布')}
                  data-testid="publish-content-btn"
                >
                  {selected.status === 'published'
                    ? '已发布'
                    : gate.ok
                      ? '审定并发布'
                      : '不满足门槛（发布已禁用）'}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
