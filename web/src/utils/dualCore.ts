import type { StationNumber } from '@contracts/tutor-api';
import type { KnowledgeCardData } from '@/types/domain';

export type DualCoreKind = 'ai' | 'biz';

export function isAiCoreCard(card: Pick<KnowledgeCardData, 'strand' | 'domain'>): boolean {
  return (
    card.strand === 'ai_thread' ||
    card.domain === 'ai' ||
    card.domain === 'ai_tools' ||
    card.domain === 'vision'
  );
}

export function getCardCoreKind(card: Pick<KnowledgeCardData, 'strand' | 'domain'>): DualCoreKind {
  return isAiCoreCard(card) ? 'ai' : 'biz';
}

export function getCardCoreLabel(card: Pick<KnowledgeCardData, 'strand' | 'domain'>): string {
  return isAiCoreCard(card) ? 'AI 与 Vibe 核心' : '商业逻辑核心';
}

const BOX_BREAKER_KEY = 'yuandian:d11:box_breaker:v1';

export interface BoxBreakerProgress {
  solvedIds: string[];
  labsVisited: string[];
  updatedAt: string;
}

export function loadBoxBreakerProgress(projectId: string): BoxBreakerProgress {
  try {
    const raw = localStorage.getItem(`${BOX_BREAKER_KEY}:${projectId}`);
    if (!raw) return { solvedIds: [], labsVisited: [], updatedAt: '' };
    const parsed = JSON.parse(raw) as Partial<BoxBreakerProgress>;
    return {
      solvedIds: Array.isArray(parsed.solvedIds) ? parsed.solvedIds : [],
      labsVisited: Array.isArray(parsed.labsVisited) ? parsed.labsVisited : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return { solvedIds: [], labsVisited: [], updatedAt: '' };
  }
}

export function markBoxBreakerSolved(projectId: string, challengeId: string): BoxBreakerProgress {
  const cur = loadBoxBreakerProgress(projectId);
  if (!cur.solvedIds.includes(challengeId)) {
    cur.solvedIds = [...cur.solvedIds, challengeId];
    cur.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(`${BOX_BREAKER_KEY}:${projectId}`, JSON.stringify(cur));
    } catch {
      // ignore storage quota errors
    }
  }
  return cur;
}

export function markAiLabVisited(projectId: string, labId: string): BoxBreakerProgress {
  const cur = loadBoxBreakerProgress(projectId);
  if (!cur.labsVisited.includes(labId)) {
    cur.labsVisited = [...cur.labsVisited, labId];
    cur.updatedAt = new Date().toISOString();
    try {
      localStorage.setItem(`${BOX_BREAKER_KEY}:${projectId}`, JSON.stringify(cur));
    } catch {
      // ignore
    }
  }
  return cur;
}

export const STATION_DUAL_CORE_MILESTONES: Record<
  StationNumber,
  { aiAction: string; bizAction: string }
> = {
  1: {
    aiAction: '逛 20 大前沿 AI 灵感画廊，体验切词与注意力实验',
    bizAction: '锁定 1 个身边真实高频烦恼，不做拍脑袋伪需求',
  },
  2: {
    aiAction: '用资料切块检索原理区分“原文依据”与“AI 编造”',
    bizAction: '外出访谈真实用户，收回 72h 一次性扫码确认回执',
  },
  3: {
    aiAction: '写 5 行规格书造安全原型，并用代码透视镜破除黑盒',
    bizAction: '围绕真实痛点做出最小可试用物，先用试卖沙盘挑刺',
  },
  4: {
    aiAction: '用 3 选 1 预测挑战与边界考卷抓出幻觉和异常漏洞',
    bizAction: '带实物给真人上手试用，完成先预测后实测对撞校准',
  },
  5: {
    aiAction: '用慢思考分步验算与工具卡核对固定/变动成本账目',
    bizAction: '填清商业模式假设画布、可承受损失底线与真实询价',
  },
  6: {
    aiAction: '汇总破盒架构师与 AI 原理实操轨迹进双核作品集',
    bizAction: '携全部真人原话回执与迭代对比完成创刊号路演发布',
  },
};
