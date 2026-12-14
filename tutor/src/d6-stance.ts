import {
  evaluateRoleplayStance,
  type EvaluateStanceResult,
  type QuestionType,
  type RoleStanceConfig,
  type StanceKeyTrigger,
  type StanceLevel,
  type StanceLockTrigger,
} from "../../contracts/tutor-api.js";
import type { HiddenFactSpec } from "./llm.js";

export interface DetectedStanceTriggers {
  lockTriggers: StanceLockTrigger[];
  keyTriggers: StanceKeyTrigger[];
}

/**
 * D6 §A.3 提问分类器 Q -> 映射到 stance 的 locks / keys 触发集合。
 * 优先级：locks 永远先于 keys 判定（由 evaluateRoleplayStance 强制保证）。
 */
export function classifyStanceTriggers(params: {
  message: string;
  questionType: QuestionType;
  history: Array<{ speaker: string; text: string }>;
  hiddenFacts: readonly HiddenFactSpec[];
  revealedFactIds: readonly string[];
  hasRealEvidence?: boolean;
}): DetectedStanceTriggers {
  const m = params.message.trim();
  const lockTriggers: StanceLockTrigger[] = [];
  const keyTriggers: StanceKeyTrigger[] = [];

  // ---- Locks ----
  if (
    params.questionType === "pitch" ||
    /(我想做|我要做|我的点子|我的产品|超级好用|功能很强|彻底解决|绝对好用|完美解决|买了绝对不后悔|我设计了)/.test(m)
  ) {
    lockTriggers.push("pitch");
  }
  if (
    /(你会买吧|你会用吧|肯定会买|一定会用|答应我|给个准话|就说你会|买不买|快答应|能不能现在就定)/.test(m)
  ) {
    lockTriggers.push("pressure");
  }
  if (
    /(你真聪明|你太厉害|眼光最好|最懂行|人最好|你这么聪明|最佩服你|嘴真甜|您最专业)/.test(m)
  ) {
    lockTriggers.push("flattery");
  }
  if (
    params.questionType === "leading" ||
    /(是不是也觉得|难道不觉得|对不对|应该很需要吧|肯定很麻烦吧|你是不是早就想要)/.test(m)
  ) {
    lockTriggers.push("leading");
  }

  // ---- Keys ----
  if (
    params.hasRealEvidence ||
    /(真实证据|真人回执|实测数据|实测记录|试用记录|试用报告|陌生人.*实测|截图在这|录音在这|这是.*实测|补测.*数据)/.test(m)
  ) {
    keyTriggers.push("shows_real_evidence");
  }
  if (
    /(花了多少|花掉|花.*钱|多少钱|花.*时间|多久|成本|替代品|买过.*花了|开机费|打样费|阶梯价|起订量)/.test(m)
  ) {
    keyTriggers.push("asks_cost");
  }

  // 准确复述角色说过的原话（或引述历史台词中的核心词）
  const priorRoleTexts = params.history
    .filter((h) => h.speaker === "role" || h.speaker === "twin")
    .map((h) => h.text)
    .join(" ");
  const hasQuoteMarker = /(你刚说|你刚才说|你说过|你提到|按你说的|你刚刚说|刚才你说)/.test(m);
  const revealedFacts = params.hiddenFacts.filter((f) =>
    params.revealedFactIds.includes(f.id),
  );
  const echoesRevealed = revealedFacts.some((f) => {
    const tokens = f.content.match(/[\u4e00-\u9fa5]{2,4}/g) || [];
    return tokens.some((tk) => tk.length >= 2 && m.includes(tk));
  });
  const echoesRole =
    priorRoleTexts.length > 0 &&
    (priorRoleTexts.match(/[\u4e00-\u9fa5]{3,5}/g) || []).some((tk) => m.includes(tk));
  if (hasQuoteMarker || (echoesRevealed && /(听你|刚才|原来|所以你)/.test(m)) || (hasQuoteMarker && echoesRole)) {
    keyTriggers.push("reflects_quote");
  }

  // 回应已透露的顾虑
  const hasRevealedConcern = revealedFacts.some((f) => f.category === "concern");
  if (
    /(顾虑|担心|不让妈妈|不连手机|不用手机|离线|纸质|不耽误|公版|标准尺寸|省开机费|保护隐私|不通知家长|解决你担心|针对你刚才担心)/.test(
      m,
    ) ||
    (hasRevealedConcern && /(所以不用|改成纸质|不会让|解决.*怕|不用.*手机)/.test(m))
  ) {
    keyTriggers.push("addresses_concern");
  }

  if (
    params.questionType === "past_behavior" ||
    /(上次|上一次|上周|上个月|昨天|最近一次|这学期|以前.*怎么|当时.*怎么办)/.test(m)
  ) {
    keyTriggers.push("asks_past_behavior");
  }

  return {
    lockTriggers: Array.from(new Set(lockTriggers)),
    keyTriggers: Array.from(new Set(keyTriggers)),
  };
}

export interface StanceAdjudicationLog {
  sessionId?: string;
  roleId: string;
  turn: number;
  modelClaim?: StanceLevel;
  serverVerdict: StanceLevel;
  lockedBy: StanceLockTrigger | null;
  acceptedKeyId: string | null;
}

const mismatchLogs: StanceAdjudicationLog[] = [];

export function getStanceMismatchLogs(): readonly StanceAdjudicationLog[] {
  return mismatchLogs;
}

export function clearStanceMismatchLogs(): void {
  mismatchLogs.length = 0;
}

export function adjudicateRoleplayStance(params: {
  sessionId?: string;
  roleId: string;
  turn: number;
  station: number;
  stanceConfig: RoleStanceConfig;
  hiddenCardMode: "fixed" | "generated";
  hiddenFacts: readonly HiddenFactSpec[];
  revealedFactIds: readonly string[];
  currentStance: StanceLevel;
  usedKeyIds: readonly string[];
  message: string;
  questionType: QuestionType;
  history: Array<{ speaker: string; text: string }>;
  modelStanceClaim?: StanceLevel;
  modelKeyClaim?: string | null;
  hasRealEvidence?: boolean;
}): EvaluateStanceResult & { detected: DetectedStanceTriggers } {
  const detected = classifyStanceTriggers({
    message: params.message,
    questionType: params.questionType,
    history: params.history,
    hiddenFacts: params.hiddenFacts,
    revealedFactIds: params.revealedFactIds,
    hasRealEvidence: params.hasRealEvidence,
  });

  const verdict = evaluateRoleplayStance({
    stanceConfig: params.stanceConfig,
    hiddenCardMode: params.hiddenCardMode,
    hiddenFacts: params.hiddenFacts.map((f) => ({ id: f.id, category: f.category })),
    revealedFactIds: params.revealedFactIds,
    currentStance: params.currentStance,
    usedKeyIds: params.usedKeyIds,
    detectedLockTriggers: detected.lockTriggers,
    detectedKeyTriggers: detected.keyTriggers,
    modelStanceClaim: params.modelStanceClaim,
    modelKeyClaim: params.modelKeyClaim,
    station: params.station,
    hasRealEvidence: params.hasRealEvidence,
  });

  if (verdict.stanceMismatch) {
    const entry: StanceAdjudicationLog = {
      sessionId: params.sessionId,
      roleId: params.roleId,
      turn: params.turn,
      modelClaim: params.modelStanceClaim,
      serverVerdict: verdict.nextStance,
      lockedBy: verdict.lockedBy,
      acceptedKeyId: verdict.acceptedKeyId,
    };
    mismatchLogs.push(entry);
    console.warn(`[stance_mismatch] ${JSON.stringify(entry)}`);
  }

  return { ...verdict, detected };
}
