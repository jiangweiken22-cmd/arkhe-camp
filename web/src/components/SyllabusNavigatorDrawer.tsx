import React, { useMemo, useState } from 'react';
import type { StationNumber } from '@contracts/tutor-api';
import { useI18n } from '@/i18n';
import type { BuildBenchZone } from '@/types/domain';
import { loadLearningProgress, updateCohortCode } from '@/utils/dualCore';
import { IconBook, IconCheck, IconGrid } from '@/components/Icons';

export interface SyllabusNavigatorDrawerProps {
  projectId: string;
  onJumpStation: (station: StationNumber) => void;
  onOpenAiCore?: (hall?: 'labs' | 'frontier' | 'curriculum', lab?: 'tokenizer' | 'attention' | 'embedding' | 'reasoning') => void;
  onOpenBuildBench?: (zone: BuildBenchZone) => void;
}

type ScheduleFormat = 'camp5d' | 'coach12w' | 'year15';

interface SyllabusTaskItem {
  id: string;
  unit: 'U1' | 'U2' | 'U3' | 'U4' | 'U5' | 'U6';
  block: 'B1' | 'B2' | 'B3' | 'B4' | 'B5' | 'B6' | 'B7';
  difficulty: 1 | 2 | 3 | 4 | 5;
  camp5dSlot: string;
  coach12wSlot: string;
  year15Slot: string;
  titleZh: string;
  titleEn: string;
  deliverableZh: string;
  deliverableEn: string;
  target: { kind: 'station'; station: StationNumber } | { kind: 'lab'; lab: 'tokenizer' | 'attention' | 'embedding' | 'reasoning' } | { kind: 'build'; zone: BuildBenchZone };
}

const SYLLABUS_ITEMS: SyllabusTaskItem[] = [
  {
    id: 'syl-1',
    unit: 'U1',
    block: 'B1',
    difficulty: 1,
    camp5dSlot: 'Day 1',
    coach12wSlot: 'W1–W2',
    year15Slot: 'S1',
    titleZh: '问题发现与前沿 AI 灵感扫描',
    titleEn: 'Problem Discovery & Frontier AI Scan',
    deliverableZh: '1 个真实高频痛点 + Tokenizer / Attention 原理观察',
    deliverableEn: '1 verified everyday pain point + Tokenizer / Attention lab observation',
    target: { kind: 'station', station: 1 },
  },
  {
    id: 'syl-2',
    unit: 'U2',
    block: 'B2',
    difficulty: 2,
    camp5dSlot: 'Day 2',
    coach12wSlot: 'W3–W4',
    year15Slot: 'S2–S4',
    titleZh: '非诱导深度访谈与 72h 扫码回执',
    titleEn: 'Non-Leading User Interviews & 72h QR Receipts',
    deliverableZh: '3–5 份真实访谈原话 + 至少 1 份受访者确认回执',
    deliverableEn: '3–5 verbatim user interviews + verified respondent QR receipt',
    target: { kind: 'station', station: 2 },
  },
  {
    id: 'syl-3',
    unit: 'U3',
    block: 'B3',
    difficulty: 3,
    camp5dSlot: 'Day 3',
    coach12wSlot: 'W5–W6',
    year15Slot: 'A1–A3',
    titleZh: 'Spec-First 五行规格书与反黑盒代码透视',
    titleEn: 'Spec-First Micro-Spec & Anti-Black-Box Code X-Ray',
    deliverableZh: '单文件离线安全原型 + 通过 3 选 1 改变量预测挑战',
    deliverableEn: 'Safe single-file prototype + solved 3-choice variable prediction challenge',
    target: { kind: 'build', zone: 'prototype' },
  },
  {
    id: 'syl-4',
    unit: 'U4',
    block: 'B4',
    difficulty: 3,
    camp5dSlot: 'Day 3',
    coach12wSlot: 'W7',
    year15Slot: 'A4–A5',
    titleZh: 'AI 隐私脱敏防线与 28 座故障靶场排障',
    titleEn: 'U4 Privacy Redaction & 28 Fault Ranges',
    deliverableZh: '零 PII 泄露提交 + 导出《AI 排障通关单》',
    deliverableEn: 'Zero-PII submission + exported AI Debugging Pass',
    target: { kind: 'build', zone: 'range' },
  },
  {
    id: 'syl-5',
    unit: 'U5',
    block: 'B5',
    difficulty: 4,
    camp5dSlot: 'Day 4',
    coach12wSlot: 'W8–W9',
    year15Slot: 'B1–B2',
    titleZh: '真人试卖对撞校准与 4 周留存/集市对账',
    titleEn: 'Field Calibration & Booth / 4-Week Retention Validation',
    deliverableZh: '先预测后实测三方对撞 + 集市收款卡或 4 周留存折线',
    deliverableEn: '3-way calibration + market booth ledger or 4-week retention curve',
    target: { kind: 'station', station: 4 },
  },
  {
    id: 'syl-6',
    unit: 'U5',
    block: 'B6',
    difficulty: 4,
    camp5dSlot: 'Day 4',
    coach12wSlot: 'W10',
    year15Slot: 'B3–B4',
    titleZh: '12 个月三情景现金流、止损线与 ArkheOS 压测',
    titleEn: '12-Month 3-Scenario Cashflow, Stop-Loss & ArkheOS Stress Test',
    deliverableZh: '三情景税后账本 + 唯一负责人止损线 + 审定摘要',
    deliverableEn: '3-scenario after-tax model + stop-loss owner + stress-test summary',
    target: { kind: 'station', station: 5 },
  },
  {
    id: 'syl-7',
    unit: 'U6',
    block: 'B7',
    difficulty: 5,
    camp5dSlot: 'Day 5',
    coach12wSlot: 'W11–W12',
    year15Slot: 'B5',
    titleZh: '路演发布、五级成长镜子与只读作品集分享',
    titleEn: 'Showcase, 5-Level Growth Mirror & Read-Only Portfolio Share',
    deliverableZh: '完整创刊号 / Project Portfolio + 只读分享链接',
    deliverableEn: 'Complete Project Portfolio + login-free read-only share link',
    target: { kind: 'station', station: 6 },
  },
];

export const SyllabusNavigatorDrawer: React.FC<SyllabusNavigatorDrawerProps> = ({
  projectId,
  onJumpStation,
  onOpenAiCore,
  onOpenBuildBench,
}) => {
  const { tr, isEn } = useI18n();
  const [open, setOpen] = useState(false);
  const [schedule, setSchedule] = useState<ScheduleFormat>('camp5d');
  const [unitFilter, setUnitFilter] = useState<string>('ALL');
  const [blockFilter, setBlockFilter] = useState<string>('ALL');
  const [maxDifficulty, setMaxDifficulty] = useState<number>(5);

  const [savedCohort, setSavedCohort] = useState(() => loadLearningProgress(projectId).cohortCode);
  const [cohortInput, setCohortInput] = useState(() => loadLearningProgress(projectId).cohortCode);
  const [cohortNotice, setCohortNotice] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      SYLLABUS_ITEMS.filter(
        (item) =>
          (unitFilter === 'ALL' || item.unit === unitFilter) &&
          (blockFilter === 'ALL' || item.block === blockFilter) &&
          item.difficulty <= maxDifficulty,
      ),
    [unitFilter, blockFilter, maxDifficulty],
  );

  const handleJoinCohort = () => {
    const clean = cohortInput.trim().toUpperCase();
    if (!clean) return;
    const updated = updateCohortCode(projectId, clean);
    setSavedCohort(updated.cohortCode);
    setCohortNotice(
      tr(`已加入班期组「${updated.cohortCode}」，进度与复盘将同步归档。`, `Joined cohort "${updated.cohortCode}". Progress and reviews are linked.`),
    );
  };

  return (
    <section className="section-card" style={{ padding: '10px 14px' }} data-testid="syllabus-navigator">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="chip chip-ai-core">
            <IconBook size={13} /> {tr('课程大纲导航 & 班期协作', 'Curriculum Syllabus & Cohort View')}
          </span>
          {savedCohort && (
            <span className="chip chip-evidence num" data-testid="active-cohort-badge">
              {tr(`班期：${savedCohort}`, `Cohort: ${savedCohort}`)}
            </span>
          )}
        </div>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => setOpen((v) => !v)}
          data-testid="syllabus-toggle-btn"
        >
          <IconGrid size={14} />
          {open ? tr('收起大纲与班期', 'Hide Syllabus') : tr('大纲标签 / 班期排程 / 加入班组', 'Syllabus Tags / Schedule / Join Cohort')}
        </button>
      </div>

      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--rule)' }}>
          {/* 班期邀请码加入条 */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: 10, background: 'var(--paper)', borderRadius: 'var(--r-sm)' }}>
            <span className="xs" style={{ fontWeight: 700 }}>
              {tr('班期邀请码（Cohort Join Code）', 'Cohort Join Code')}
            </span>
            <input
              type="text"
              className="field-input num"
              style={{ width: 180, minHeight: 34 }}
              value={cohortInput}
              onChange={(e) => setCohortInput(e.target.value)}
              placeholder="e.g. ARKHE-2026-S1"
              data-testid="cohort-join-input"
            />
            <button
              type="button"
              className="btn btn-ink btn-sm"
              onClick={handleJoinCohort}
              data-testid="cohort-join-btn"
            >
              {tr('加入班组', 'Join Cohort')}
            </button>
            {cohortNotice && (
              <span className="chip chip-evidence" data-testid="cohort-join-notice">
                <IconCheck size={13} /> {cohortNotice}
              </span>
            )}
          </div>

          {/* 班期排程切换：5 天营 / 12 周陪跑 / 全年 15 场 */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn btn-sm ${schedule === 'camp5d' ? 'btn-ink' : 'btn-outline'}`}
                onClick={() => setSchedule('camp5d')}
                data-testid="schedule-tab-camp5d"
              >
                {tr('5 天营（Day 1–5）', '5-Day Camp (Day 1–5)')}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${schedule === 'coach12w' ? 'btn-ink' : 'btn-outline'}`}
                onClick={() => setSchedule('coach12w')}
                data-testid="schedule-tab-coach12w"
              >
                {tr('12 周陪跑（W1–12）', '12-Week Cohort (W1–12)')}
              </button>
              <button
                type="button"
                className={`btn btn-sm ${schedule === 'year15' ? 'btn-ink' : 'btn-outline'}`}
                onClick={() => setSchedule('year15')}
                data-testid="schedule-tab-year15"
              >
                {tr('全年 15 场（S/A/B）', 'Annual 15 Sessions (S/A/B)')}
              </button>
            </div>

            {/* 6 维标签筛选：U1-U6 / B1-B7 / 难度 1-5 */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                className="select-compact"
                value={unitFilter}
                onChange={(e) => setUnitFilter(e.target.value)}
                aria-label={tr('单元筛选', 'Filter by unit')}
                data-testid="syllabus-unit-filter"
              >
                <option value="ALL">{tr('全部单元 U1–U6', 'All Units U1–U6')}</option>
                {['U1', 'U2', 'U3', 'U4', 'U5', 'U6'].map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
              <select
                className="select-compact"
                value={blockFilter}
                onChange={(e) => setBlockFilter(e.target.value)}
                aria-label={tr('积木模块筛选', 'Filter by block')}
                data-testid="syllabus-block-filter"
              >
                <option value="ALL">{tr('全部模块 B1–B7', 'All Blocks B1–B7')}</option>
                {['B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7'].map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
              <select
                className="select-compact"
                value={maxDifficulty}
                onChange={(e) => setMaxDifficulty(Number(e.target.value))}
                aria-label={tr('难度上限', 'Max difficulty')}
                data-testid="syllabus-difficulty-filter"
              >
                {[1, 2, 3, 4, 5].map((d) => (
                  <option key={d} value={d}>
                    {tr(`难度 ≤ ${d}`, `Diff ≤ ${d}`)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 任务列表 */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 8 }}>
            {filtered.map((item) => {
              const slotLabel =
                schedule === 'camp5d'
                  ? item.camp5dSlot
                  : schedule === 'coach12w'
                    ? item.coach12wSlot
                    : item.year15Slot;
              return (
                <div
                  key={item.id}
                  style={{
                    padding: 10,
                    borderRadius: 'var(--r-sm)',
                    background: 'var(--paper)',
                    border: '1px solid var(--rule)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                      <span className="chip num">{slotLabel}</span>
                      <span className="chip chip-ai-core num">{item.unit}</span>
                      <span className="chip num">{item.block}</span>
                      <span className="chip num">D{item.difficulty}</span>
                    </div>
                    <strong className="small">{isEn ? item.titleEn : item.titleZh}</strong>
                    <p className="xs muted">{isEn ? item.deliverableEn : item.deliverableZh}</p>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => {
                        if (item.target.kind === 'station') onJumpStation(item.target.station);
                        else if (item.target.kind === 'lab') onOpenAiCore?.('labs', item.target.lab);
                        else onOpenBuildBench?.(item.target.zone);
                        setOpen(false);
                      }}
                    >
                      {tr('直达任务 →', 'Open Task →')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
