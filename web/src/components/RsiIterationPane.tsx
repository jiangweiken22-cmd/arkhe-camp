import React, { useEffect, useMemo, useState } from 'react';
import type { StationNumber } from '@contracts/tutor-api';
import { TRACK_CONFIGS } from '@/config/tracks';
import { fetchRsiTelemetry, runRsiHarvest } from '@/services/d6Api';
import type {
  ContentItemWrapper,
  RsiCoverageGapItem,
  RsiDataSourceEntry,
  RsiDataSourcesUsed,
  RsiHarvestCluster,
  RsiHarvestProposal,
  RsiHarvestResponse,
  RsiPrecisionBenchmark,
  RsiSourceCitation,
  RsiTelemetrySummary,
} from '@/types/domain';
import {
  IconBook,
  IconCheck,
  IconGrid,
  IconRadar,
  IconRefresh,
  IconShieldCheck,
  IconSpark,
  IconTarget,
} from '@/components/Icons';

export interface RsiIterationPaneProps {
  mentorName: string;
  contentItems?: ContentItemWrapper[];
  onAdoptProposal: (proposal: RsiHarvestProposal) => Promise<ContentItemWrapper>;
  onOpenContentReview: (contentId: string) => void;
}

const SEVERITY_MAP: Record<RsiHarvestCluster['severity'], { cls: string; label: string }> = {
  high: { cls: 'stuck-pill-red', label: '高频盲区' },
  medium: { cls: 'stuck-pill-orange', label: '中频卡点' },
  low: { cls: 'stuck-pill-green', label: '观察信号' },
};

const SIX_EXTERNAL_DIMENSIONS: Array<{
  id: string;
  pillarKey: string;
  label: string;
  example: string;
  matchKeys: string[];
}> = [
  {
    id: 'university_ai',
    pillarKey: 'university_ai_pedagogy',
    label: '高校 AI 教研',
    example: 'Wharton Mollick / CMU LearnLab / Stanford HAI',
    matchKeys: ['university_ai_pedagogy', 'university', 'mit', 'stanford', 'mollick', 'cmu', '高校'],
  },
  {
    id: 'biz_theory',
    pillarKey: 'biz_mgmt_theory',
    label: '经管创业理论',
    example: 'Christensen JTBD / Sarasvathy / Mom Test',
    matchKeys: ['biz_mgmt_theory', 'sarasvathy', 'christensen', 'jtbd', 'effectuation', '经管'],
  },
  {
    id: 'micro_cases',
    pillarKey: 'youth_venture_cases',
    label: '青少年微创业案例',
    example: 'NFTE / 校园真实败局与实证案例',
    matchKeys: ['youth_venture_cases', 'case', 'micro', 'nfte', '案例', '微创业'],
  },
  {
    id: 'ai_training',
    pillarKey: 'ai_literacy_training',
    label: 'AI 素养与实训资料',
    example: 'MIT RAISE / Stanford CRAFT / AI4K12 / Code.org',
    matchKeys: ['ai_literacy_training', 'training', 'raise', 'craft', 'ai4k12', 'unesco', '素养'],
  },
  {
    id: 'open_tutor',
    pillarKey: 'open_tutor_systems',
    label: '开源导师系统',
    example: 'OATutor / CS50 Duck / OpenMAIC / Scorpio',
    matchKeys: ['open_tutor_systems', 'oatutor', 'cs50', 'openmaic', 'scorpio', '开源导师'],
  },
  {
    id: 'agent_rsi',
    pillarKey: 'agent_rsi_evolution',
    label: '智能体 RSI 自迭代',
    example: 'Reflexion / DSPy MIPROv2 / TextGrad / Voyager',
    matchKeys: ['agent_rsi_evolution', 'dspy', 'reflexion', 'textgrad', 'voyager', 'rsi'],
  },
];

const SOURCE_KEY_LABELS: Record<string, { label: string; category: string }> = {
  pocketbase: { label: 'PocketBase 实时会话轨迹', category: '站内实时轨迹' },
  pocketbase_live: { label: 'PocketBase 实时会话轨迹', category: '站内实时轨迹' },
  live_sessions: { label: 'PocketBase 实时会话轨迹', category: '站内实时轨迹' },
  telemetry: { label: '实时遥测信号', category: '站内实时轨迹' },
  seed: { label: '种子基线与黄金评测集', category: '基线评测' },
  seed_fallback: { label: '种子基线与黄金评测集', category: '基线评测' },
  seed_baseline: { label: '种子基线与黄金评测集', category: '基线评测' },
  golden_baseline: { label: '种子基线与黄金评测集', category: '基线评测' },
  external_corpus: { label: '六维外部高校·经管·开源语料库', category: '外部全源补给' },
  external_corpus_augmented: { label: '六维外部高校·经管·开源语料库', category: '外部全源补给' },
  external_knowledge: { label: '六维外部高校·经管·开源语料库', category: '外部全源补给' },
  custom_request: { label: '导师定向采样信号', category: '定向补给' },
  web_search: { label: '全网教研与开源补充检索', category: '外部全源补给' },
};

interface NormalizedDataSource {
  id: string;
  label: string;
  category: string;
  statusLabel: string;
  tone: 'live' | 'ready' | 'standby';
  metricText: string;
  detail?: string;
}

interface NormalizedCitation {
  label: string;
  category?: string;
  detail?: string;
  url?: string;
}

interface NormalizedBenchmark {
  beforePct: number | null;
  afterPct: number | null;
  deltaPct: number | null;
  zeroRegression: boolean;
  regressionCount: number;
  goldenPassRatePct: number | null;
  anchorHitRatePct: number | null;
  sampleSize: number | null;
  metricLabel: string;
  summary?: string;
}

interface StationCoverageRow {
  station: StationNumber;
  name: string;
  cardCount: number;
  corpusAnchorCount: number;
  caseCount: number;
  rangeCount: number;
  clusterCount: number;
  highClusterCount: number;
  signalCount: number;
  coveragePct: number;
  isThin: boolean;
  fromBackend: boolean;
  gapReason?: string;
  missingTopics: string[];
  recommendedSources: string[];
}

function readDraftPreview(proposal: RsiHarvestProposal) {
  const d = proposal.draft_json || {};
  const title = typeof d.title === 'string' && d.title.trim() ? d.title : proposal.target_id;
  const summary = typeof d.summary === 'string' ? d.summary : '';
  const doItObj = d.do_it && typeof d.do_it === 'object' ? (d.do_it as Record<string, unknown>) : null;
  const checkItObj =
    d.check_it && typeof d.check_it === 'object' ? (d.check_it as Record<string, unknown>) : null;

  return {
    title,
    summary,
    doItText: typeof doItObj?.text === 'string' ? doItObj.text : '',
    checkItText: typeof checkItObj?.text === 'string' ? checkItObj.text : '',
    passSignal: typeof checkItObj?.pass_signal === 'string' ? checkItObj.pass_signal : '',
    brokenPrompt: typeof d.broken_prompt === 'string' ? d.broken_prompt : '',
    symptom: typeof d.symptom === 'string' ? d.symptom : '',
    passRule: typeof d.pass_rule === 'string' ? d.pass_rule : '',
  };
}

function toPercent(value: number): number {
  const scaled = Math.abs(value) <= 1 ? value * 100 : value;
  return Math.round(scaled * 10) / 10;
}

function formatPct(value: number): string {
  return Number.isInteger(value) ? `${value}%` : `${value.toFixed(1)}%`;
}

function normalizeDataSources(
  raw: RsiDataSourcesUsed | undefined,
  telemetry: RsiTelemetrySummary | null,
  harvest: RsiHarvestResponse | null,
): { sources: NormalizedDataSource[]; hasBackendSources: boolean; rawTokens: string } {
  const signalCount = harvest?.total_signals_analyzed ?? telemetry?.total_signals ?? 0;
  const goldenCount = telemetry?.golden_baseline?.total_cases;
  const cardInventory = telemetry?.content_inventory?.cards;

  if (raw) {
    const out: NormalizedDataSource[] = [];
    const tokens: string[] = [];

    const pushEntry = (key: string, entry: RsiDataSourceEntry | string | number | boolean) => {
      const mapped = SOURCE_KEY_LABELS[key.toLowerCase()];
      if (typeof entry === 'string') {
        const lowerEntry = entry.toLowerCase();
        const mappedStr = SOURCE_KEY_LABELS[lowerEntry];
        tokens.push(lowerEntry);
        const corpusTotal = telemetry?.corpus_inventory?.total_entries;
        let metricText = '本轮已参与分析';
        if (lowerEntry === 'external_corpus_augmented' && typeof corpusTotal === 'number') {
          metricText = `${corpusTotal} 条六维权威语料已激活`;
        } else if (lowerEntry === 'seed_fallback' && typeof goldenCount === 'number') {
          metricText = `${goldenCount} 条黄金集基线守卫`;
        } else if (lowerEntry === 'pocketbase_live') {
          metricText = `${signalCount} 条实时轨迹信号`;
        } else if (lowerEntry === 'custom_request') {
          metricText = `${signalCount} 条定向采样信号`;
        }
        out.push({
          id: `${key}-${entry}`,
          label: mappedStr?.label ?? entry,
          category: mappedStr?.category ?? '已启用信源',
          statusLabel: lowerEntry === 'seed_fallback' ? '基线融合' : '已接入',
          tone: lowerEntry === 'seed_fallback' ? 'ready' : 'live',
          metricText,
        });
        return;
      }
      if (typeof entry === 'number') {
        tokens.push(key.toLowerCase());
        out.push({
          id: key,
          label: mapped?.label ?? key,
          category: mapped?.category ?? '信源计数',
          statusLabel: entry > 0 ? '已接入' : '待补给',
          tone: entry > 0 ? 'live' : 'standby',
          metricText: `${entry} 条`,
        });
        return;
      }
      if (typeof entry === 'boolean') {
        tokens.push(key.toLowerCase());
        out.push({
          id: key,
          label: mapped?.label ?? key,
          category: mapped?.category ?? '信源状态',
          statusLabel: entry ? '已启用' : '待启用',
          tone: entry ? 'live' : 'standby',
          metricText: entry ? '实时同步中' : '暂未触发',
        });
        return;
      }
      if (entry && typeof entry === 'object') {
        const rawKey = String(entry.id || entry.kind || entry.name || key || 'source').toLowerCase();
        const mappedObj = SOURCE_KEY_LABELS[rawKey] ?? mapped;
        const label = entry.label || entry.name || mappedObj?.label || key;
        tokens.push(rawKey, label.toLowerCase(), String(entry.detail || '').toLowerCase());
        const st = String(entry.status || '').toLowerCase();
        const tone: 'live' | 'ready' | 'standby' =
          st === 'live' || st === 'active' || (typeof entry.count === 'number' && entry.count > 0)
            ? 'live'
            : st === 'ready' || st === 'fallback'
              ? 'ready'
              : 'standby';
        const statusLabel =
          st === 'live' || st === 'active'
            ? '实时活跃'
            : st === 'fallback'
              ? '基线兜底'
              : st === 'ready'
                ? '已就绪'
                : st === 'empty' || st === 'standby'
                  ? '待补给'
                  : tone === 'live'
                    ? '已接入'
                    : '待补给';
        out.push({
          id: entry.id || `${key}-${label}`,
          label,
          category: entry.kind || mappedObj?.category || '知识信源',
          statusLabel,
          tone,
          metricText: typeof entry.count === 'number' ? `${entry.count} 条记录` : statusLabel,
          detail: entry.detail,
        });
      }
    };

    if (Array.isArray(raw)) {
      raw.forEach((item, idx) => pushEntry(`src-${idx}`, item));
    } else if (typeof raw === 'object') {
      Object.entries(raw).forEach(([k, v]) => pushEntry(k, v));
    }

    if (out.length > 0) {
      return { sources: out, hasBackendSources: true, rawTokens: tokens.join(' ') };
    }
  }

  // v0.1 平滑默认态：不伪造不存在的后端数据，如实展示当前遥测连接与外部六维语料待命状态
  const defaultSources: NormalizedDataSource[] = [
    {
      id: 'default-pb-live',
      label: 'PocketBase 实时会话轨迹',
      category: '站内学员信号',
      statusLabel: telemetry?.ok ? '实时连通' : '等待连接',
      tone: telemetry?.ok ? 'live' : 'standby',
      metricText: `${signalCount} 条已采集信号`,
      detail: '聚合卡点 L3、陪练防备锁、试卖偏差与靶场失败轨迹',
    },
    {
      id: 'default-seed-golden',
      label: '种子基线与黄金评测集',
      category: '回归安全门禁',
      statusLabel: '基线守卫',
      tone: 'ready',
      metricText:
        typeof goldenCount === 'number'
          ? `${goldenCount} 条黄金集 · ${cardInventory ?? '-'} 张知识卡`
          : '黄金集零退化守卫就绪',
      detail: '作为冷启动对照基线与提案发布前零退化回归门禁',
    },
    {
      id: 'default-external-6d',
      label: '六维外部高校·经管·开源语料库',
      category: '全源知识补给',
      statusLabel: 'v2 补给待命',
      tone: 'standby',
      metricText: '6 维权威语料映射就绪',
      detail: '支持高校教研、经管理论、微创业案例与开源 Agent 框架定向补强',
    },
  ];
  return { sources: defaultSources, hasBackendSources: false, rawTokens: '' };
}

function normalizeCitations(proposal: RsiHarvestProposal): NormalizedCitation[] {
  const draft = proposal.draft_json || {};
  const rawList: RsiSourceCitation[] = [];

  if (Array.isArray(proposal.source_citations)) {
    rawList.push(...proposal.source_citations);
  }
  if (Array.isArray(draft.source_citations)) {
    rawList.push(...(draft.source_citations as RsiSourceCitation[]));
  }
  if (Array.isArray(draft.citations)) {
    rawList.push(...(draft.citations as RsiSourceCitation[]));
  }
  if (typeof draft.theory_anchor === 'string' && draft.theory_anchor.trim()) {
    rawList.push(draft.theory_anchor.trim());
  }

  const seen = new Set<string>();
  const result: NormalizedCitation[] = [];

  for (const item of rawList) {
    if (typeof item === 'string') {
      const text = item.trim();
      if (!text || seen.has(text)) continue;
      seen.add(text);
      result.push({ label: text });
    } else if (item && typeof item === 'object') {
      const primary =
        item.label ||
        item.title ||
        item.source ||
        [item.institution, item.author].filter(Boolean).join(' · ') ||
        '';
      const label = primary.trim();
      if (!label || seen.has(label)) continue;
      seen.add(label);
      const secondaryParts = [item.institution, item.author, item.note].filter(
        (p): p is string => Boolean(p && p.trim() && p.trim() !== label),
      );
      result.push({
        label,
        category: item.category,
        detail: secondaryParts.length > 0 ? secondaryParts.join(' · ') : undefined,
        url: item.url,
      });
    }
  }
  return result;
}

function normalizePrecisionBenchmark(
  bench?: RsiPrecisionBenchmark | null,
  draftJson?: Record<string, unknown>,
): NormalizedBenchmark | null {
  const candidate =
    bench ??
    (draftJson?.precision_benchmark && typeof draftJson.precision_benchmark === 'object'
      ? (draftJson.precision_benchmark as RsiPrecisionBenchmark)
      : null);

  if (!candidate || typeof candidate !== 'object') return null;

  const rawBefore =
    typeof candidate.baseline_precision === 'number'
      ? candidate.baseline_precision
      : typeof candidate.before_score === 'number'
        ? candidate.before_score
        : typeof candidate.before_precision === 'number'
          ? candidate.before_precision
          : null;
  const rawAfter =
    typeof candidate.augmented_precision === 'number'
      ? candidate.augmented_precision
      : typeof candidate.after_score === 'number'
        ? candidate.after_score
        : typeof candidate.after_precision === 'number'
          ? candidate.after_precision
          : null;

  const beforePct = rawBefore !== null ? toPercent(rawBefore) : null;
  const afterPct = rawAfter !== null ? toPercent(rawAfter) : null;

  let deltaPct: number | null = null;
  if (typeof candidate.delta_precision === 'number') {
    deltaPct = toPercent(candidate.delta_precision);
  } else if (typeof candidate.delta_pct === 'number') {
    deltaPct = Math.round(candidate.delta_pct * 10) / 10;
  } else if (typeof candidate.delta === 'number') {
    deltaPct = toPercent(candidate.delta);
  } else if (typeof candidate.net_gain === 'number') {
    deltaPct = toPercent(candidate.net_gain);
  } else if (beforePct !== null && afterPct !== null) {
    deltaPct = Math.round((afterPct - beforePct) * 10) / 10;
  }

  const goldenPassRatePct =
    typeof candidate.golden_pass_rate === 'number'
      ? toPercent(candidate.golden_pass_rate)
      : null;
  const anchorHitRatePct =
    typeof candidate.anchor_hit_rate === 'number'
      ? toPercent(candidate.anchor_hit_rate)
      : null;

  const backendZeroRegression =
    typeof candidate.benchmark_passed === 'boolean' || typeof candidate.golden_pass_rate === 'number'
      ? candidate.benchmark_passed !== false &&
        (candidate.golden_pass_rate === undefined || candidate.golden_pass_rate >= 1 || (goldenPassRatePct !== null && goldenPassRatePct >= 100))
      : null;

  const regressionCount =
    typeof candidate.golden_regression_count === 'number'
      ? candidate.golden_regression_count
      : candidate.golden_zero_regression === false || backendZeroRegression === false
        ? 1
        : 0;
  const zeroRegression =
    candidate.golden_zero_regression === false
      ? false
      : backendZeroRegression !== null
        ? backendZeroRegression && regressionCount === 0
        : regressionCount === 0;

  const sampleSize =
    typeof candidate.evaluated_cases === 'number'
      ? candidate.evaluated_cases
      : typeof candidate.sample_size === 'number'
        ? candidate.sample_size
        : null;

  if (
    beforePct === null &&
    afterPct === null &&
    deltaPct === null &&
    goldenPassRatePct === null &&
    anchorHitRatePct === null &&
    typeof candidate.golden_zero_regression !== 'boolean' &&
    typeof candidate.benchmark_passed !== 'boolean'
  ) {
    return null;
  }

  return {
    beforePct,
    afterPct,
    deltaPct,
    zeroRegression,
    regressionCount,
    goldenPassRatePct,
    anchorHitRatePct,
    sampleSize,
    metricLabel: candidate.metric_label || '回答精准度',
    summary: candidate.summary,
  };
}

function buildStationCoverageMatrix(
  backendGaps: RsiCoverageGapItem[] | undefined,
  contentItems: ContentItemWrapper[],
  clusters: RsiHarvestCluster[],
  signalsByStation?: Record<string, number>,
  corpusByStation?: Record<string, number>,
): StationCoverageRow[] {
  const gapsByStation = new Map<StationNumber, RsiCoverageGapItem[]>();
  if (Array.isArray(backendGaps)) {
    for (const g of backendGaps) {
      if (g && typeof g.station === 'number') {
        const st = g.station as StationNumber;
        const list = gapsByStation.get(st) ?? [];
        list.push(g);
        gapsByStation.set(st, list);
      }
    }
  }

  const cardCounts = new Map<StationNumber, number>();
  const rangeCounts = new Map<StationNumber, number>();
  for (const item of contentItems) {
    if (item.content_type === 'card') {
      for (const st of item.stations ?? []) {
        cardCounts.set(st, (cardCounts.get(st) ?? 0) + 1);
      }
    } else if (item.content_type === 'range') {
      for (const st of item.stations ?? []) {
        rangeCounts.set(st, (rangeCounts.get(st) ?? 0) + 1);
      }
    }
  }

  const stationsMeta = TRACK_CONFIGS.senior.stations;
  const countsArray = stationsMeta.map((s) => (cardCounts.get(s.station) ?? 0) + (rangeCounts.get(s.station) ?? 0));
  const maxLocalAssets = Math.max(4, ...countsArray);
  const avgLocalAssets =
    countsArray.reduce((sum, n) => sum + n, 0) / Math.max(1, countsArray.length);
  const hasLocalInventory = contentItems.length > 0;

  return stationsMeta.map((stMeta) => {
    const st = stMeta.station;
    const stationGaps = gapsByStation.get(st) ?? [];
    const primaryGap = stationGaps[0];
    const stClusters = clusters.filter((c) => c.station === st);
    const highClusterCount = stClusters.filter((c) => c.severity === 'high').length;
    const clusterSignals = stClusters.reduce((sum, c) => sum + (c.count || 0), 0);

    // 聚合同一站点双档（junior/senior）及多领域 coverage_gaps
    const backendContentCardsVals = stationGaps
      .map((g) => (typeof g.content_cards === 'number' ? g.content_cards : g.card_count))
      .filter((n): n is number => typeof n === 'number');
    const aggregatedGapCards =
      backendContentCardsVals.length > 0
        ? backendContentCardsVals.reduce((sum, n) => sum + n, 0)
        : null;
    const localCardCount = cardCounts.get(st) ?? 0;
    const cardCount =
      localCardCount > 0
        ? localCardCount
        : aggregatedGapCards !== null
          ? aggregatedGapCards
          : 0;

    const backendCorpusAnchorsVals = stationGaps
      .map((g) => g.corpus_anchors)
      .filter((n): n is number => typeof n === 'number');
    const corpusFromInventory =
      typeof corpusByStation?.[String(st)] === 'number' ? corpusByStation[String(st)] : 0;
    const corpusAnchorCount = Math.max(
      corpusFromInventory,
      ...(backendCorpusAnchorsVals.length > 0 ? backendCorpusAnchorsVals : [0]),
    );

    const caseCount = stationGaps.reduce((max, g) => Math.max(max, g.case_count ?? 0), 0);
    const rangeCount =
      typeof primaryGap?.range_count === 'number'
        ? primaryGap.range_count
        : rangeCounts.get(st) ?? 0;
    const signalCount =
      typeof primaryGap?.signal_count === 'number'
        ? primaryGap.signal_count
        : typeof signalsByStation?.[String(st)] === 'number'
          ? signalsByStation[String(st)]
          : clusterSignals;
    const clusterCount =
      typeof primaryGap?.cluster_count === 'number' ? primaryGap.cluster_count : stClusters.length;

    const densityScores = stationGaps
      .map((g) => g.density_score)
      .filter((n): n is number => typeof n === 'number');
    const legacyCoverageScores = stationGaps
      .map((g) => g.coverage_score)
      .filter((n): n is number => typeof n === 'number');

    let coveragePct: number;
    if (densityScores.length > 0) {
      const avgDensity = densityScores.reduce((sum, v) => sum + v, 0) / densityScores.length;
      coveragePct = Math.max(0, Math.min(100, Math.round(toPercent(avgDensity))));
    } else if (legacyCoverageScores.length > 0) {
      const avgLegacy = legacyCoverageScores.reduce((sum, v) => sum + v, 0) / legacyCoverageScores.length;
      coveragePct = Math.max(0, Math.min(100, Math.round(toPercent(avgLegacy))));
    } else if (hasLocalInventory || corpusAnchorCount > 0) {
      const rawRatio = (cardCount + rangeCount + caseCount) / maxLocalAssets;
      const corpusBonus = corpusAnchorCount >= 12 ? 12 : Math.round((corpusAnchorCount / 12) * 12);
      const pressurePenalty = Math.min(28, highClusterCount * 14 + Math.max(0, clusterCount - 1) * 7);
      coveragePct = Math.max(12, Math.min(100, Math.round(rawRatio * 88 + corpusBonus - pressurePenalty)));
    } else {
      coveragePct = Math.max(
        24,
        Math.min(92, 88 - highClusterCount * 24 - Math.max(0, clusterCount - highClusterCount) * 14),
      );
    }

    const hasSevereGap = stationGaps.some(
      (g) => g.severity === 'high' || g.severity === 'medium',
    );
    const hasLegacyThin = stationGaps.some((g) => {
      if (typeof g.is_thin === 'boolean') return g.is_thin;
      const s = String(g.status || '').toLowerCase();
      return s === 'thin' || s === 'gap' || s === 'weak' || s === 'critical';
    });
    const hasLegacyAdequate =
      stationGaps.length > 0 &&
      stationGaps.every((g) => {
        const s = String(g.status || '').toLowerCase();
        return s === 'adequate' || s === 'strong';
      });

    const isThin =
      hasSevereGap || hasLegacyThin
        ? true
        : hasLegacyAdequate
          ? false
          : densityScores.length > 0 || legacyCoverageScores.length > 0
            ? coveragePct < 65
            : hasLocalInventory
              ? cardCount + rangeCount < Math.max(2, avgLocalAssets * 0.75) ||
                (highClusterCount > 0 && coveragePct < 72)
              : highClusterCount > 0 || clusterCount >= 2;

    const topicSet = new Set<string>();
    for (const g of stationGaps) {
      if (typeof g.recommended_topic === 'string' && g.recommended_topic.trim()) {
        const trackTag = g.track ? `[${TRACK_CONFIGS[g.track]?.label ?? g.track}] ` : '';
        topicSet.add(`${trackTag}${g.recommended_topic.trim()}`);
      }
      if (Array.isArray(g.missing_topics)) {
        for (const t of g.missing_topics) {
          if (typeof t === 'string' && t.trim()) topicSet.add(t.trim());
        }
      }
    }
    const derivedTopics = stClusters.slice(0, 2).map((c) => c.label);
    const missingTopics = topicSet.size > 0 ? Array.from(topicSet) : derivedTopics;

    const highSeverityCount = stationGaps.filter((g) => g.severity === 'high').length;
    const gapReason =
      primaryGap?.gap_reason ||
      (stationGaps.length > 0 && isThin
        ? highSeverityCount > 0
          ? `探测到 ${stationGaps.length} 项跨档覆盖盲区（含 ${highSeverityCount} 项高优先级缺口），建议一键定向补给`
          : `探测到 ${stationGaps.length} 项待补强主题，建议定向触发外部语料收割`
        : isThin
          ? highClusterCount > 0
            ? `存在 ${highClusterCount} 项高频卡点盲区，亟需补强针对性案例与方法卡`
            : hasLocalInventory
              ? '当前站点知识卡与案例密度低于全站均值，建议定向外部补给'
              : '遥测显示本站卡点集中，建议定向触发 RSI 收割补强'
          : undefined);

    return {
      station: st,
      name: primaryGap?.station_name || stMeta.name,
      cardCount,
      corpusAnchorCount,
      caseCount,
      rangeCount,
      clusterCount,
      highClusterCount,
      signalCount,
      coveragePct,
      isThin,
      fromBackend: stationGaps.length > 0 || corpusFromInventory > 0,
      gapReason,
      missingTopics,
      recommendedSources: Array.from(
        new Set(stationGaps.flatMap((g) => (Array.isArray(g.recommended_sources) ? g.recommended_sources : []))),
      ),
    };
  });
}

export const RsiIterationPane: React.FC<RsiIterationPaneProps> = ({
  mentorName,
  contentItems = [],
  onAdoptProposal,
  onOpenContentReview,
}) => {
  const [telemetry, setTelemetry] = useState<RsiTelemetrySummary | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [harvest, setHarvest] = useState<RsiHarvestResponse | null>(null);
  const [harvestBusy, setHarvestBusy] = useState(false);
  const [scanningStation, setScanningStation] = useState<StationNumber | null>(null);
  const [activeTargetStation, setActiveTargetStation] = useState<StationNumber | null>(null);
  const [harvestError, setHarvestError] = useState<string | null>(null);
  const [adoptingId, setAdoptingId] = useState<string | null>(null);
  const [adoptedMap, setAdoptedMap] = useState<Record<string, string>>({});
  const [adoptNotice, setAdoptNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchRsiTelemetry()
      .then((res) => {
        if (!active) return;
        setTelemetry(res);
        setTelemetryError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setTelemetryError(err instanceof Error ? err.message : '无法读取 RSI 遥测摘要');
      });
    return () => {
      active = false;
    };
  }, []);

  const handleTriggerHarvest = async (targetStation?: StationNumber) => {
    setHarvestBusy(true);
    setScanningStation(targetStation ?? null);
    setHarvestError(null);
    setAdoptNotice(null);
    try {
      const stationGaps = (harvest?.coverage_gaps ?? telemetry?.coverage_gaps ?? []).filter(
        (g) => g.station === targetStation,
      );
      const targetedSamples = targetStation
        ? (stationGaps.length > 0 ? stationGaps.slice(0, 2) : [{ station: targetStation, track: 'senior' as const, recommended_topic: `第 0${targetStation} 站知识盲区定向补强` }]).map(
            (g) => ({
              kind: 'stuck_hint_l3' as const,
              station: targetStation,
              track: (g.track ?? 'senior') as 'junior' | 'senior',
              snippet: `第 0${targetStation} 站定向补给信号：围绕「${g.recommended_topic || '核心方法论与真人证据校验'}」出现卡点，需要权威教研与案例补强卡。`,
              gap_score: 0.65,
            }),
          )
        : undefined;
      const payload = targetStation
        ? {
            max_proposals: 6,
            samples: targetedSamples,
          }
        : { max_proposals: 6 };
      const res = await runRsiHarvest(payload);
      setHarvest(res);
      setActiveTargetStation(targetStation ?? null);
      setTelemetry((prev) => ({
        ...(prev ?? { ok: true }),
        engine_version: res.engine_version,
        total_signals: res.total_signals_analyzed,
        pending_clusters: res.clusters.length,
        safety_invariant: res.safety_invariant,
        data_sources_used: res.data_sources_used ?? prev?.data_sources_used,
        coverage_gaps: res.coverage_gaps ?? prev?.coverage_gaps,
        precision_benchmark: res.precision_benchmark ?? prev?.precision_benchmark,
      }));
    } catch (err) {
      setHarvestError(err instanceof Error ? err.message : '触发 RSI 教研自迭代失败');
    } finally {
      setHarvestBusy(false);
      setScanningStation(null);
    }
  };

  const handleAdopt = async (proposal: RsiHarvestProposal) => {
    setAdoptingId(proposal.proposal_id);
    setHarvestError(null);
    try {
      const created = await onAdoptProposal(proposal);
      setAdoptedMap((prev) => ({ ...prev, [proposal.proposal_id]: created.id }));
      setAdoptNotice(
        `已由 ${mentorName} 采纳提案「${created.title}」并写入待审内容库（status: draft，待真人导师审定），可前往「内容审定」完成终审发布。`,
      );
    } catch (err) {
      setHarvestError(err instanceof Error ? err.message : '采纳提案写入待审库失败');
    } finally {
      setAdoptingId(null);
    }
  };

  const safetyInvariant =
    harvest?.safety_invariant ||
    telemetry?.safety_invariant ||
    'Human-in-the-Loop：RSI 仅产出 draft/reviewed 候选教研资产，未经真人导师终审绝不自动发布至学生端。';

  const activeClusters = useMemo(
    () => harvest?.clusters ?? telemetry?.default_signal_snapshot?.clusters ?? [],
    [harvest?.clusters, telemetry?.default_signal_snapshot?.clusters],
  );

  const { sources: dataSources, hasBackendSources, rawTokens } = useMemo(
    () =>
      normalizeDataSources(
        harvest?.data_sources_used ?? telemetry?.data_sources_used,
        telemetry,
        harvest,
      ),
    [harvest, telemetry],
  );

  const coverageRows = useMemo(
    () =>
      buildStationCoverageMatrix(
        harvest?.coverage_gaps ?? telemetry?.coverage_gaps,
        contentItems,
        activeClusters,
        telemetry?.signals_by_station,
        telemetry?.corpus_inventory?.by_station,
      ),
    [
      harvest?.coverage_gaps,
      telemetry?.coverage_gaps,
      contentItems,
      activeClusters,
      telemetry?.signals_by_station,
      telemetry?.corpus_inventory?.by_station,
    ],
  );

  const thinStationCount = coverageRows.filter((r) => r.isThin).length;
  const hasBackendCoverage = coverageRows.some((r) => r.fromBackend);

  const globalBenchmark = useMemo(
    () => normalizePrecisionBenchmark(harvest?.precision_benchmark ?? telemetry?.precision_benchmark),
    [harvest?.precision_benchmark, telemetry?.precision_benchmark],
  );

  const orderedProposals = useMemo(() => {
    if (!harvest) return [];
    if (!activeTargetStation) return harvest.proposals;
    return [...harvest.proposals].sort((a, b) => {
      const aMatch = a.station === activeTargetStation ? 0 : 1;
      const bMatch = b.station === activeTargetStation ? 0 : 1;
      return aMatch - bMatch;
    });
  }, [harvest, activeTargetStation]);

  return (
    <div className="rsi-radar-shell" data-testid="rsi-iteration-pane">
      {/* 顶部控制、全局精准度摘要与安全护栏卡片 */}
      <section className="rsi-hero-card">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: 14,
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 320px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="chip">
                <IconRadar size={13} />
                RSI v2 全源进化工作台
              </span>
              {telemetry?.engine_version && (
                <span className="chip num">引擎 {telemetry.engine_version}</span>
              )}
              <span className="chip chip-evidence" data-testid="rsi-safety-invariant">
                <IconShieldCheck size={13} />
                Human-in-the-Loop 安全护栏生效
              </span>
              {globalBenchmark && globalBenchmark.deltaPct !== null && (
                <span className="chip chip-evidence num" data-testid="rsi-global-benchmark">
                  <IconSpark size={12} />
                  全站精准度 {globalBenchmark.deltaPct >= 0 ? `+${formatPct(globalBenchmark.deltaPct)}` : formatPct(globalBenchmark.deltaPct)}
                </span>
              )}
            </div>
            <h2 className="h2" style={{ marginTop: 8 }}>
              全源知识补给 · 六站盲区矩阵与候选教研提案
            </h2>
            <p className="small muted" style={{ marginTop: 4 }}>
              聚合 PocketBase 实时学员轨迹、种子黄金基线与六维外部高校/经管/开源语料，定位六站覆盖薄弱环节并通过 Reflexion 与 A/B 精准度评测生成候选补强提案，严守真人导师终审入库。
            </p>
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={harvestBusy}
              onClick={() => handleTriggerHarvest()}
              data-testid="rsi-harvest-btn"
            >
              <IconRefresh size={16} />
              {harvestBusy && !scanningStation ? '正在全源聚类分析…' : '触发 RSI 教研自迭代扫描'}
            </button>
          </div>
        </div>

        {/* 数据源与六维外部知识补给状态栏 */}
        <div className="rsi-sources-panel" data-testid="rsi-data-sources-bar">
          <div className="rsi-sources-head">
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <IconBook size={15} />
              <strong className="small">数据源与六维外部知识补给状态</strong>
            </div>
            <span className="xs muted">
              {hasBackendSources
                ? '已同步后端全源采集回执（data_sources_used）'
                : '默认态展示（兼容 v0.1 后端；升级 v0.2 后自动呈现实时全源计数）'}
            </span>
          </div>

          <div className="rsi-sources-grid">
            {dataSources.map((src) => (
              <div key={src.id} className={`rsi-source-card is-${src.tone}`}>
                <div className="rsi-source-card-top">
                  <span className="xs weak">{src.category}</span>
                  <span className={`rsi-source-pill is-${src.tone}`}>{src.statusLabel}</span>
                </div>
                <strong className="small">{src.label}</strong>
                <div className="xs num rsi-source-metric">{src.metricText}</div>
                {src.detail && <p className="xs muted">{src.detail}</p>}
              </div>
            ))}
          </div>

          <div className="rsi-dimensions-ribbon" aria-label="六维外部知识补给维度" data-testid="rsi-six-dimensions">
            <span className="xs muted" style={{ fontWeight: 700, whiteSpace: 'nowrap' }}>
              六维补给语料
              {typeof telemetry?.corpus_inventory?.total_entries === 'number'
                ? `（共 ${telemetry.corpus_inventory.total_entries} 条）：`
                : '：'}
            </span>
            <div className="rsi-dimensions-chips">
              {SIX_EXTERNAL_DIMENSIONS.map((dim) => {
                const pillarCount = telemetry?.corpus_inventory?.by_pillar?.[dim.pillarKey];
                const isActive =
                  (typeof pillarCount === 'number' && pillarCount > 0) ||
                  (hasBackendSources && dim.matchKeys.some((k) => rawTokens.includes(k)));
                return (
                  <span
                    key={dim.id}
                    className={`rsi-dim-chip ${isActive ? 'is-active' : ''}`}
                    title={dim.example}
                    data-testid={`rsi-dim-${dim.pillarKey}`}
                  >
                    <strong>{dim.label}</strong>
                    {typeof pillarCount === 'number' ? (
                      <span className="num">· {pillarCount} 条</span>
                    ) : (
                      <span className="weak">· {dim.example}</span>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 'var(--r-btn)',
            background: 'var(--paper)',
            border: '1px solid var(--rule)',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span className="xs muted">{safetyInvariant}</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <span className="chip num" data-testid="rsi-signals-count">
              已分析信号：{harvest?.total_signals_analyzed ?? telemetry?.total_signals ?? 0} 条
            </span>
            <span className="chip num">
              Golden 回归样本候选：{harvest?.golden_candidates?.length ?? 0} 条
            </span>
            {thinStationCount > 0 && (
              <span className="chip chip-caution num">
                待补给盲区站：{thinStationCount} / 6
              </span>
            )}
          </div>
        </div>

        {telemetryError && !harvest && (
          <div className="chip chip-caution" role="status" data-testid="rsi-offline-notice" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>
            {telemetryError}
          </div>
        )}

        {harvestError && (
          <div className="chip chip-caution" role="alert" data-testid="rsi-harvest-error" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>
            {harvestError}
          </div>
        )}

        {adoptNotice && (
          <div className="chip chip-evidence" role="status" data-testid="rsi-adopt-notice" style={{ whiteSpace: 'normal', alignSelf: 'flex-start' }}>
            <IconCheck size={14} />
            {adoptNotice}
          </div>
        )}
      </section>

      {/* 六站知识与案例覆盖盲区矩阵（Coverage & Gap Matrix） */}
      <section className="rsi-coverage-card" data-testid="rsi-coverage-matrix">
        <div className="rsi-coverage-header">
          <div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <IconGrid size={15} />
              <h3 className="h3">六站知识与案例覆盖盲区矩阵（Coverage &amp; Gap Matrix）</h3>
            </div>
            <p className="xs muted" style={{ marginTop: 2 }}>
              {hasBackendCoverage
                ? '已对接后端 coverage_gaps 实时诊断，可对偏薄站点一键发起定向外部语料收割与提案生成。'
                : '当前依据实时内容仓密度与遥测卡点聚类智能推导；对标注「语料偏薄·待补给」的站点可一键定向收割。'}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="chip chip-caution num">语料偏薄 {thinStationCount} 站</span>
            <span className="chip chip-evidence num">覆盖均衡 {6 - thinStationCount} 站</span>
          </div>
        </div>

        <div className="rsi-coverage-grid">
          {coverageRows.map((row) => {
            const isScanningThis = harvestBusy && scanningStation === row.station;
            const isSelectedTarget = activeTargetStation === row.station;
            return (
              <article
                key={row.station}
                className={`rsi-station-cell ${row.isThin ? 'is-thin' : 'is-balanced'} ${isSelectedTarget ? 'is-focused' : ''}`}
                data-testid={`rsi-coverage-station-${row.station}`}
              >
                <div className="rsi-station-cell-top">
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span className="rsi-station-no num">0{row.station}</span>
                    <strong className="small">{row.name}</strong>
                  </div>
                  <span className={`rsi-gap-badge ${row.isThin ? 'is-thin' : 'is-ok'}`}>
                    {row.isThin ? '语料偏薄·待补给' : '覆盖均衡'}
                  </span>
                </div>

                {/* 覆盖度进度条 */}
                <div className="rsi-coverage-meter">
                  <div className="rsi-coverage-meter-head xs">
                    <span className="muted">知识与案例覆盖度</span>
                    <strong className="num">{row.coveragePct}%</strong>
                  </div>
                  <div className="rsi-coverage-track" role="progressbar" aria-valuenow={row.coveragePct} aria-valuemin={0} aria-valuemax={100}>
                    <div
                      className={`rsi-coverage-fill ${row.isThin ? 'is-thin' : 'is-ok'}`}
                      style={{ width: `${row.coveragePct}%` }}
                    />
                  </div>
                </div>

                <div className="rsi-station-metrics xs num">
                  <span>知识卡 {row.cardCount}</span>
                  {row.corpusAnchorCount > 0 && <span>语料锚点 {row.corpusAnchorCount}</span>}
                  {row.caseCount > 0 && <span>案例 {row.caseCount}</span>}
                  {row.rangeCount > 0 && <span>靶场 {row.rangeCount}</span>}
                  <span>卡点聚类 {row.clusterCount}</span>
                  {row.signalCount > 0 && <span>信号 {row.signalCount}</span>}
                </div>

                {row.gapReason && <p className="xs muted rsi-station-reason">{row.gapReason}</p>}

                {row.missingTopics.length > 0 && (
                  <div className="rsi-station-topics">
                    {row.missingTopics.slice(0, 2).map((topic, idx) => (
                      <span key={`${row.station}-topic-${idx}`} className="rsi-topic-pill">
                        {topic}
                      </span>
                    ))}
                  </div>
                )}

                <div className="rsi-station-actions">
                  <button
                    type="button"
                    className={`btn btn-sm ${row.isThin ? 'btn-primary' : 'btn-outline'}`}
                    style={{ width: '100%' }}
                    disabled={harvestBusy}
                    onClick={() => handleTriggerHarvest(row.station)}
                    data-testid={`rsi-station-harvest-${row.station}`}
                  >
                    <IconTarget size={14} />
                    {isScanningThis
                      ? `正在收割第 0${row.station} 站…`
                      : row.isThin
                        ? `一键补给第 0${row.station} 站`
                        : `定向复核第 0${row.station} 站`}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* 未触发扫描前的引导空态 */}
      {!harvest ? (
        <section className="paper-sheet" style={{ padding: 28, alignItems: 'flex-start', gap: 12 }}>
          <h3 className="h3">尚未执行本次 RSI 教研自迭代扫描</h3>
          <p className="small muted">
            点击上方「触发 RSI 教研自迭代扫描」或任意缺口站点的「一键补给」按钮调用 <code>POST /rsi/harvest</code>，即可拉取学员卡点聚类榜、外部高校/经管/开源出处与 A/B 精准度净提升提案。
          </p>
        </section>
      ) : (
        <div className="rsi-grid">
          {/* 左列：全站学员高频卡点与反讨好盲区聚类榜 */}
          <section className="section-card" data-testid="rsi-clusters-list">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <h3 className="h3">高频卡点与反讨好盲区聚类榜</h3>
              <span className="chip num">{harvest.clusters.length} 个聚类</span>
            </div>

            {harvest.clusters.length === 0 ? (
              <p className="small muted">本轮未发现达到阈值的高频卡点聚类。</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {harvest.clusters.map((cluster, idx) => {
                  const sev = SEVERITY_MAP[cluster.severity] ?? SEVERITY_MAP.medium;
                  return (
                    <article
                      key={`${cluster.kind}-${cluster.station}-${idx}`}
                      className="rsi-cluster-card"
                      data-testid={`rsi-cluster-${idx}`}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span className="chip num">第 0{cluster.station} 站</span>
                          <span className="chip">{cluster.kind}</span>
                        </div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <span className={`chip ${sev.cls}`}>{sev.label}</span>
                          <span className="chip num">频次 {cluster.count}</span>
                        </div>
                      </div>
                      <strong className="small">{cluster.label}</strong>
                      {cluster.reflexion_note && (
                        <p className="xs muted">{cluster.reflexion_note}</p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* 右列：候选 draft 补强知识卡 / 故障靶场提案审阅卡 */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="rsi-proposals-list">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h3 className="h3">候选补强教研资产提案（待真人导师采纳审定）</h3>
                {activeTargetStation && (
                  <button
                    type="button"
                    className="chip chip-caution"
                    style={{ cursor: 'pointer' }}
                    onClick={() => setActiveTargetStation(null)}
                  >
                    优先展示第 0{activeTargetStation} 站 ×
                  </button>
                )}
              </div>
              <span className="chip num">{orderedProposals.length} 份提案</span>
            </div>

            {orderedProposals.length === 0 ? (
              <div className="section-card">
                <p className="small muted">本轮扫描暂无新增候选提案。</p>
              </div>
            ) : (
              orderedProposals.map((proposal) => {
                const preview = readDraftPreview(proposal);
                const adoptedContentId = adoptedMap[proposal.proposal_id];
                const isCard = proposal.asset_type === 'card';
                const citations = normalizeCitations(proposal);
                const benchmark = normalizePrecisionBenchmark(
                  proposal.precision_benchmark,
                  proposal.draft_json,
                );
                const isTargetHit =
                  activeTargetStation !== null && proposal.station === activeTargetStation;

                return (
                  <article
                    key={proposal.proposal_id}
                    className={`rsi-proposal-card ${isTargetHit ? 'is-target-hit' : ''}`}
                    data-testid={`rsi-proposal-${proposal.proposal_id}`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 8 }}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                        <span className="chip">
                          <IconSpark size={12} />
                          {isCard ? '补强知识卡 draft' : '故障靶场 draft'}
                        </span>
                        <span className="chip num">第 0{proposal.station} 站</span>
                        <span className="chip num">触发 {proposal.trigger_count} 次</span>
                        {isTargetHit && (
                          <span className="chip chip-evidence">命中缺口定向站</span>
                        )}
                        {proposal.tracks.map((tr) => (
                          <span key={tr} className="chip">
                            {TRACK_CONFIGS[tr]?.label ?? tr}
                          </span>
                        ))}
                      </div>
                      {proposal.human_gate_required && (
                        <span className="chip chip-caution">
                          <IconShieldCheck size={12} />
                          Human-in-the-Loop 必审
                        </span>
                      )}
                    </div>

                    <div>
                      <div className="xs muted num">
                        提案 {proposal.proposal_id} · 目标资产 {proposal.target_id} · 来源聚类：{proposal.cluster_label}
                      </div>
                      <h4 className="h3" style={{ marginTop: 4 }}>
                        {preview.title}
                      </h4>
                      {preview.summary && (
                        <p className="small muted" style={{ marginTop: 2 }}>
                          {preview.summary}
                        </p>
                      )}
                    </div>

                    {/* A/B 回答精准度净提升与黄金集零退化门禁徽章 */}
                    {benchmark && (
                      <div
                        className="rsi-benchmark-strip"
                        data-testid={`rsi-benchmark-${proposal.proposal_id}`}
                      >
                        <div className="rsi-benchmark-scores">
                          <span className="xs muted" style={{ fontWeight: 700 }}>
                            A/B 评测 · {benchmark.metricLabel}
                          </span>
                          <div className="rsi-benchmark-values num">
                            {benchmark.beforePct !== null && benchmark.afterPct !== null ? (
                              <>
                                <span className="muted">基线 {formatPct(benchmark.beforePct)}</span>
                                <span aria-hidden="true">→</span>
                                <strong>补强后 {formatPct(benchmark.afterPct)}</strong>
                              </>
                            ) : benchmark.afterPct !== null ? (
                              <strong>补强后 {formatPct(benchmark.afterPct)}</strong>
                            ) : null}
                            {benchmark.deltaPct !== null && (
                              <span
                                className={`rsi-benchmark-delta ${benchmark.deltaPct >= 0 ? 'is-gain' : 'is-drop'}`}
                              >
                                {benchmark.deltaPct >= 0
                                  ? `+${formatPct(benchmark.deltaPct)} 净提升`
                                  : `${formatPct(benchmark.deltaPct)} 变化`}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="rsi-benchmark-gates">
                          <span
                            className={`chip ${benchmark.zeroRegression ? 'chip-evidence' : 'chip-caution'}`}
                          >
                            <IconShieldCheck size={12} />
                            {benchmark.zeroRegression
                              ? '黄金集零退化门禁通过 (0 退化)'
                              : `黄金集检测到 ${benchmark.regressionCount} 项退化`}
                          </span>
                          {benchmark.goldenPassRatePct !== null && (
                            <span className="chip num">
                              黄金集通过率 {formatPct(benchmark.goldenPassRatePct)}
                            </span>
                          )}
                          {benchmark.anchorHitRatePct !== null && (
                            <span className="chip num">
                              锚点命中率 {formatPct(benchmark.anchorHitRatePct)}
                            </span>
                          )}
                          {benchmark.sampleSize !== null && (
                            <span className="chip num">评测样本 {benchmark.sampleSize} 题</span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* 权威高校 / 经管 / 开源出处标签 */}
                    {citations.length > 0 && (
                      <div
                        className="rsi-citations-strip"
                        data-testid={`rsi-citations-${proposal.proposal_id}`}
                      >
                        <div className="xs muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 700 }}>
                          <IconBook size={13} />
                          权威教研·经管·开源出处
                        </div>
                        <div className="rsi-citations-tags">
                          {citations.map((cite, idx) => (
                            <span
                              key={`${proposal.proposal_id}-cite-${idx}`}
                              className="rsi-citation-pill"
                              title={cite.detail || cite.label}
                            >
                              {cite.category && (
                                <span className="rsi-citation-cat">{cite.category}</span>
                              )}
                              <span>{cite.label}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="rsi-diagnosis-box">
                      <div className="xs muted" style={{ fontWeight: 700, marginBottom: 2 }}>
                        Reflexion 语言反思诊断
                      </div>
                      <div>{proposal.reflexion_diagnosis}</div>
                    </div>

                    {/* 做一做 / 验一验 或 故障靶场摘要 */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                      {preview.doItText && (
                        <div className="section-card" style={{ padding: 10 }}>
                          <span className="xs muted" style={{ fontWeight: 700 }}>做一做（do_it）</span>
                          <span className="xs">{preview.doItText}</span>
                        </div>
                      )}
                      {preview.checkItText && (
                        <div className="section-card" style={{ padding: 10 }}>
                          <span className="xs muted" style={{ fontWeight: 700 }}>验一验（check_it）</span>
                          <span className="xs">{preview.checkItText}</span>
                          {preview.passSignal && (
                            <span className="xs" style={{ color: 'var(--evidence-ink)' }}>
                              通过信号：{preview.passSignal}
                            </span>
                          )}
                        </div>
                      )}
                      {preview.brokenPrompt && (
                        <div className="section-card" style={{ padding: 10 }}>
                          <span className="xs muted" style={{ fontWeight: 700 }}>故障提示词（broken_prompt）</span>
                          <span className="xs">{preview.brokenPrompt}</span>
                        </div>
                      )}
                      {preview.passRule && (
                        <div className="section-card" style={{ padding: 10 }}>
                          <span className="xs muted" style={{ fontWeight: 700 }}>靶场过关线（pass_rule）</span>
                          <span className="xs" style={{ color: 'var(--evidence-ink)' }}>{preview.passRule}</span>
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 6, borderTop: '1px solid var(--rule)' }}>
                      {adoptedContentId ? (
                        <>
                          <span className="chip chip-evidence">
                            <IconCheck size={13} />
                            已写入待审库 (draft)
                          </span>
                          <button
                            type="button"
                            className="btn btn-ink btn-sm"
                            onClick={() => onOpenContentReview(adoptedContentId)}
                            data-testid={`rsi-goto-review-${proposal.proposal_id}`}
                          >
                            前往内容审定页签终审发布
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={adoptingId === proposal.proposal_id}
                          onClick={() => handleAdopt(proposal)}
                          data-testid={`rsi-adopt-btn-${proposal.proposal_id}`}
                        >
                          <IconCheck size={15} />
                          {adoptingId === proposal.proposal_id
                            ? '正在写入待审库…'
                            : '采纳写入待审库 (reviewed)'}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </section>
        </div>
      )}
    </div>
  );
};
