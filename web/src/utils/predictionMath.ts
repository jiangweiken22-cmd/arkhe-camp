import type {
  PredictionActualItem,
  PredictionItem,
  PredictionRecord,
  PredictionScore,
} from '@/types/domain';

/**
 * D6 §C.4 预言准确度纯函数：
 * - stuck_point / pay：Brier 分数 brier = (confidence - outcome)^2，accuracy = 1 - avg(brier)
 * - want：误差 = |pred - actual| / 4，accuracy = 1 - error
 * - quote_guess：不计分，仅作并排反思
 * - overconfidence：confidence 平均值 - 实际命中率（为正表示过度自信）
 */
export function computePredictionScore(
  items: readonly PredictionItem[],
  actuals: readonly PredictionActualItem[],
): PredictionScore {
  const actualById = new Map(actuals.map((a) => [a.item_id, a]));
  const brierValues: number[] = [];
  const accuracyParts: number[] = [];
  const confidences: number[] = [];
  let hitCount = 0;
  let scoredCount = 0;

  for (const item of items) {
    const act = actualById.get(item.id);
    if (!act) continue;

    if (item.type === 'stuck_point' || item.type === 'pay') {
      if (typeof act.happened !== 'boolean') continue;
      const expectedBool = item.type === 'pay' ? Boolean(item.predicted_pay ?? true) : true;
      const hit = act.happened === expectedBool ? 1 : 0;
      const brier = (item.confidence - hit) ** 2;
      brierValues.push(brier);
      accuracyParts.push(1 - brier);
      confidences.push(item.confidence);
      hitCount += hit;
      scoredCount += 1;
    } else if (item.type === 'want') {
      if (typeof act.actual_want !== 'number' || typeof item.predicted_want !== 'number') continue;
      const diff = Math.abs(item.predicted_want - act.actual_want);
      const err = Math.min(1, diff / 4);
      accuracyParts.push(1 - err);
      confidences.push(item.confidence);
      if (diff <= 1) hitCount += 1;
      scoredCount += 1;
    }
    // quote_guess 不计分，避免语义打分不确定性
  }

  if (scoredCount === 0) {
    return {
      accuracy: 0,
      brier_avg: null,
      overconfidence: 0,
      scored_count: 0,
      hit_count: 0,
    };
  }

  const avgAccuracy = accuracyParts.reduce((s, v) => s + v, 0) / accuracyParts.length;
  const brierAvg =
    brierValues.length > 0
      ? Number((brierValues.reduce((s, v) => s + v, 0) / brierValues.length).toFixed(4))
      : null;
  const avgConfidence = confidences.reduce((s, v) => s + v, 0) / confidences.length;
  const hitRate = hitCount / scoredCount;
  const overconfidence = Number((avgConfidence - hitRate).toFixed(3));

  return {
    accuracy: Math.max(0, Math.min(100, Math.round(avgAccuracy * 100))),
    brier_avg: brierAvg,
    overconfidence,
    scored_count: scoredCount,
    hit_count: hitCount,
  };
}

export interface CalibrationPoint {
  round: number;
  label: string;
  accuracy: number;
  overconfidence: number;
  date: string;
}

export function extractCalibrationSeries(
  predictions: readonly PredictionRecord[],
): CalibrationPoint[] {
  return predictions
    .filter((p) => p.score && p.score.scored_count > 0)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((p, idx) => ({
      round: idx + 1,
      label: `R${idx + 1} · ${p.twin_label}`,
      accuracy: p.score!.accuracy,
      overconfidence: p.score!.overconfidence,
      date: p.unsealed_at || p.created_at,
    }));
}
