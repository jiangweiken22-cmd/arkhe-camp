import React, { useMemo, useState } from 'react';
import { ARKHESIM_SCENARIOS, type ArkheSimScenario } from '@/data/curriculumCatalog';

export interface ArkheSimLabProps {
  lang: 'zh' | 'en';
  initialScenarioId?: string;
  onLaunchClassroom?: (sourceType: string, sourceId: string) => void;
}

type SimPhase = 'round1' | 'debrief' | 'round2';
type ScenarioKey =
  | 'sim-01-compute-auction'
  | 'sim-02-supply-chain-bullwhip'
  | 'sim-03-marketplace-liquidity'
  | 'sim-04-startup-runway-crisis';

interface TurnSnapshot {
  turn: number;
  label: string;
  playerMetric: number;
  rivalMetric: number;
  score: number;
  kpi1: string;
  kpi2: string;
  kpi3: string;
  kpi4: string;
  eventZh: string;
  eventEn: string;
  warningFlag?: string;
}

interface SimEngineState {
  turn: number;
  maxTurns: number;
  finished: boolean;
  insolvent: boolean;
  // Sim 1: Compute Auction
  cash: number;
  rivalCash: number;
  pendingPayout: number;
  rivalPending: number;
  contractsWon: number;
  rivalContracts: number;
  consecutiveWins: number;
  currentSignal: number;
  overbidCount: number;
  // Sim 2: Bullwhip
  inventory: number;
  backlog: number;
  pipeline: [number, number];
  cumCost: number;
  rivalCumCost: number;
  posShared: boolean;
  orderHistory: number[];
  retailDemandHistory: number[];
  // Sim 3: Marketplace
  buyers: number;
  sellers: number;
  rivalBuyers: number;
  rivalSellers: number;
  lastSubsidy: number;
  lastMatchRate: number;
  lastOrganicGmv: number;
  rivalScore: number;
  cliffHitCount: number;
  // Sim 4: Startup Runway
  clients: number;
  rivalClients: number;
  monthlyBurn: number;
  cogsPct: number;
  churnPct: number;
  cumRd: number;
  cumEval: number;
  negCashStreak: number;
  trimmed: boolean;
  q4ShockHit: boolean;
  runwayCliffHit: boolean;
  // History
  history: TurnSnapshot[];
  finalScore: number;
}

interface LeverDraft {
  // Sim 1
  bid: number;
  audit: boolean;
  passRound: boolean;
  // Sim 2
  orderQty: number;
  enablePos: boolean;
  // Sim 3
  spendBuyers: number;
  spendSellers: number;
  takeRate: number;
  subsidy: number;
  // Sim 4
  budgetRd: number;
  budgetGrowth: number;
  budgetEval: number;
  stopLossTrim: boolean;
}

interface ScenarioSession {
  phase: SimPhase;
  round1: SimEngineState;
  round2: SimEngineState;
  reflections: Record<number, string>;
}

// Deterministic market sequences so Round 1 and Round 2 share identical underlying shocks
const SIM1_TRUE_VALUES = [285, 315, 270, 340, 295, 325];
const SIM1_PLAYER_NOISE = [72, 58, -35, 84, 61, 49];
const SIM1_RIVAL_BIDS = [330, 355, 290, 395, 340, 350];

const SIM2_RETAIL_DEMAND = [20, 20, 32, 32, 32, 32];
const SIM2_DOWNSTREAM_NOISE = [20, 22, 42, 54, 46, 36];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function defaultLeversFor(scenarioId: string): LeverDraft {
  if (scenarioId === 'sim-02-supply-chain-bullwhip') {
    return {
      bid: 260,
      audit: false,
      passRound: false,
      orderQty: 24,
      enablePos: false,
      spendBuyers: 200,
      spendSellers: 200,
      takeRate: 15,
      subsidy: 5,
      budgetRd: 80,
      budgetGrowth: 120,
      budgetEval: 40,
      stopLossTrim: false,
    };
  }
  if (scenarioId === 'sim-03-marketplace-liquidity') {
    return {
      bid: 260,
      audit: false,
      passRound: false,
      orderQty: 24,
      enablePos: false,
      spendBuyers: 220,
      spendSellers: 220,
      takeRate: 15,
      subsidy: 6,
      budgetRd: 80,
      budgetGrowth: 120,
      budgetEval: 40,
      stopLossTrim: false,
    };
  }
  if (scenarioId === 'sim-04-startup-runway-crisis') {
    return {
      bid: 260,
      audit: false,
      passRound: false,
      orderQty: 24,
      enablePos: false,
      spendBuyers: 200,
      spendSellers: 200,
      takeRate: 15,
      subsidy: 5,
      budgetRd: 80,
      budgetGrowth: 140,
      budgetEval: 40,
      stopLossTrim: false,
    };
  }
  return {
    bid: 280,
    audit: false,
    passRound: false,
    orderQty: 24,
    enablePos: false,
    spendBuyers: 200,
    spendSellers: 200,
    takeRate: 15,
    subsidy: 5,
    budgetRd: 80,
    budgetGrowth: 120,
    budgetEval: 40,
    stopLossTrim: false,
  };
}

function createInitialEngine(scenarioId: string): SimEngineState {
  if (scenarioId === 'sim-02-supply-chain-bullwhip') {
    return {
      turn: 0,
      maxTurns: 6,
      finished: false,
      insolvent: false,
      cash: 1500,
      rivalCash: 1500,
      pendingPayout: 0,
      rivalPending: 0,
      contractsWon: 0,
      rivalContracts: 0,
      consecutiveWins: 0,
      currentSignal: 20,
      overbidCount: 0,
      inventory: 24,
      backlog: 0,
      pipeline: [20, 20],
      cumCost: 0,
      rivalCumCost: 0,
      posShared: false,
      orderHistory: [],
      retailDemandHistory: [],
      buyers: 0,
      sellers: 0,
      rivalBuyers: 0,
      rivalSellers: 0,
      lastSubsidy: 0,
      lastMatchRate: 0,
      lastOrganicGmv: 0,
      rivalScore: 1500,
      cliffHitCount: 0,
      clients: 0,
      rivalClients: 0,
      monthlyBurn: 0,
      cogsPct: 0,
      churnPct: 0,
      cumRd: 0,
      cumEval: 0,
      negCashStreak: 0,
      trimmed: false,
      q4ShockHit: false,
      runwayCliffHit: false,
      history: [
        {
          turn: 0,
          label: 'W0',
          playerMetric: 1500,
          rivalMetric: 1500,
          score: 1500,
          kpi1: '24',
          kpi2: '0',
          kpi3: '1.0x',
          kpi4: '0',
          eventZh: '稳态开局：每级库存 24 件，每周终端销量 20 件。',
          eventEn: 'Steady state: 24 units in stock, 20 units/week retail demand.',
        },
      ],
      finalScore: 1500,
    };
  }

  if (scenarioId === 'sim-03-marketplace-liquidity') {
    return {
      turn: 0,
      maxTurns: 6,
      finished: false,
      insolvent: false,
      cash: 2000,
      rivalCash: 2000,
      pendingPayout: 0,
      rivalPending: 0,
      contractsWon: 0,
      rivalContracts: 0,
      consecutiveWins: 0,
      currentSignal: 0,
      overbidCount: 0,
      inventory: 0,
      backlog: 0,
      pipeline: [0, 0],
      cumCost: 0,
      rivalCumCost: 0,
      posShared: false,
      orderHistory: [],
      retailDemandHistory: [],
      buyers: 45,
      sellers: 12,
      rivalBuyers: 45,
      rivalSellers: 12,
      lastSubsidy: 0,
      lastMatchRate: 0.22,
      lastOrganicGmv: 500,
      rivalScore: 2250,
      cliffHitCount: 0,
      clients: 0,
      rivalClients: 0,
      monthlyBurn: 0,
      cogsPct: 0,
      churnPct: 0,
      cumRd: 0,
      cumEval: 0,
      negCashStreak: 0,
      trimmed: false,
      q4ShockHit: false,
      runwayCliffHit: false,
      history: [
        {
          turn: 0,
          label: 'R0',
          playerMetric: 2250,
          rivalMetric: 2250,
          score: 2250,
          kpi1: '2000',
          kpi2: '22%',
          kpi3: '12 / 45',
          kpi4: '500',
          eventZh: '开局资金 2,000 点，初始买家 45 人、优质供给 12 家。',
          eventEn: 'Starting with 2,000 credits, 45 buyers, and 12 quality sellers.',
        },
      ],
      finalScore: 2250,
    };
  }

  if (scenarioId === 'sim-04-startup-runway-crisis') {
    return {
      turn: 0,
      maxTurns: 6,
      finished: false,
      insolvent: false,
      cash: 1200,
      rivalCash: 1200,
      pendingPayout: 0,
      rivalPending: 0,
      contractsWon: 0,
      rivalContracts: 0,
      consecutiveWins: 0,
      currentSignal: 0,
      overbidCount: 0,
      inventory: 0,
      backlog: 0,
      pipeline: [0, 0],
      cumCost: 0,
      rivalCumCost: 0,
      posShared: false,
      orderHistory: [],
      retailDemandHistory: [],
      buyers: 0,
      sellers: 0,
      rivalBuyers: 0,
      rivalSellers: 0,
      lastSubsidy: 0,
      lastMatchRate: 0,
      lastOrganicGmv: 0,
      rivalScore: 1200,
      cliffHitCount: 0,
      clients: 150,
      rivalClients: 150,
      monthlyBurn: 140,
      cogsPct: 45,
      churnPct: 18,
      cumRd: 0,
      cumEval: 0,
      negCashStreak: 0,
      trimmed: false,
      q4ShockHit: false,
      runwayCliffHit: false,
      history: [
        {
          turn: 0,
          label: 'Q0',
          playerMetric: 1200,
          rivalMetric: 1200,
          score: 1200,
          kpi1: '1200k',
          kpi2: '55%',
          kpi3: '18%',
          kpi4: '8.6m',
          eventZh: '启动现金 1,200k，150 个种子席位，初始 Token 成本 45%，季流失 18%。',
          eventEn: 'Opening bank 1,200k, 150 seed seats, 45% token COGS, 18% quarterly churn.',
        },
      ],
      finalScore: 1200,
    };
  }

  // Default: Sim 1 Compute Bazaar Auction
  const sig0 = SIM1_TRUE_VALUES[0] + SIM1_PLAYER_NOISE[0];
  return {
    turn: 0,
    maxTurns: 6,
    finished: false,
    insolvent: false,
    cash: 1000,
    rivalCash: 1000,
    pendingPayout: 0,
    rivalPending: 0,
    contractsWon: 0,
    rivalContracts: 0,
    consecutiveWins: 0,
    currentSignal: sig0,
    overbidCount: 0,
    inventory: 0,
    backlog: 0,
    pipeline: [0, 0],
    cumCost: 0,
    rivalCumCost: 0,
    posShared: false,
    orderHistory: [],
    retailDemandHistory: [],
    buyers: 0,
    sellers: 0,
    rivalBuyers: 0,
    rivalSellers: 0,
    lastSubsidy: 0,
    lastMatchRate: 0,
    lastOrganicGmv: 0,
    rivalScore: 1000,
    cliffHitCount: 0,
    clients: 0,
    rivalClients: 0,
    monthlyBurn: 0,
    cogsPct: 0,
    churnPct: 0,
    cumRd: 0,
    cumEval: 0,
    negCashStreak: 0,
    trimmed: false,
    q4ShockHit: false,
    runwayCliffHit: false,
    history: [
      {
        turn: 0,
        label: 'R0',
        playerMetric: 1000,
        rivalMetric: 1000,
        score: 1000,
        kpi1: '1000',
        kpi2: '0',
        kpi3: '0',
        kpi4: `${sig0}`,
        eventZh: '4 支工作室各持 1,000 点现金开拍，每轮固定开销 45 点。',
        eventEn: '4 studios start with 1,000 credits; fixed ops burn is 45 credits/round.',
      },
    ],
    finalScore: 1000,
  };
}

function stepSimulation(
  scenarioId: string,
  prev: SimEngineState,
  levers: LeverDraft,
  isRound2: boolean,
): SimEngineState {
  if (prev.finished) return prev;
  const nextTurn = prev.turn + 1;
  const idx = nextTurn - 1;

  // ==================== SIM 1: COMPUTE BAZAAR AUCTION ====================
  if (scenarioId === 'sim-01-compute-auction') {
    const trueVal = SIM1_TRUE_VALUES[idx] ?? 300;
    const rawNoise = SIM1_PLAYER_NOISE[idx] ?? 50;
    const effectiveSignal = Math.round(trueVal + (levers.audit ? rawNoise * 0.5 : rawNoise));
    const fixedBurn = 45;
    const auditCost = levers.audit ? 25 : 0;

    // Prior round settlement arrives now (Hidden Rule 2: 1-round lag)
    const cashAfterSettlement = prev.cash + prev.pendingPayout - fixedBurn - auditCost;
    const rivalAfterSettlement = prev.rivalCash + prev.rivalPending - fixedBurn;

    const playerBid = levers.passRound ? 0 : clamp(Math.round(levers.bid), 0, Math.max(0, cashAfterSettlement));
    // Simulated top rival shades bid moderately (~295..345)
    const rivalBid = Math.min(Math.max(0, rivalAfterSettlement), SIM1_RIVAL_BIDS[idx] ?? 320);

    const playerWins = playerBid > 0 && playerBid >= rivalBid;
    const rivalWins = !playerWins && rivalBid > 0;

    const nextConsecutive = playerWins ? prev.consecutiveWins + 1 : 0;
    const synergyBonus = playerWins && nextConsecutive >= 2 ? 55 : 0;
    const realizedPayout = playerWins ? trueVal + synergyBonus : 0;
    const rivalRealized = rivalWins ? trueVal : 0;

    const nextCash = cashAfterSettlement - (playerWins ? playerBid : 0);
    const nextRivalCash = rivalAfterSettlement - (rivalWins ? rivalBid : 0);
    const nextContracts = prev.contractsWon + (playerWins ? 1 : 0);
    const nextRivalContracts = prev.rivalContracts + (rivalWins ? 1 : 0);

    const overbid = playerWins && playerBid > trueVal;
    const overbidCount = prev.overbidCount + (overbid ? 1 : 0);
    const insolvent = nextCash <= 0;
    const finished = insolvent || nextTurn >= prev.maxTurns;

    // On final turn, add pending receivables into final net worth score
    const finalLiquidCash = finished ? nextCash + realizedPayout : nextCash;
    const score = insolvent ? -500 : Math.round(finalLiquidCash + 150 * nextContracts);
    const rivalScore = Math.round(
      (finished ? nextRivalCash + rivalRealized : nextRivalCash) + 150 * nextRivalContracts,
    );

    const nextSignalIdx = Math.min(SIM1_TRUE_VALUES.length - 1, nextTurn);
    const nextRawSignal = SIM1_TRUE_VALUES[nextSignalIdx] + SIM1_PLAYER_NOISE[nextSignalIdx];

    const eventZh = insolvent
      ? `第 ${nextTurn} 轮现金跌破 0（剩余 ${nextCash}），提前断流爆仓！真实产出 ${trueVal}。`
      : playerWins
        ? `第 ${nextTurn} 轮你以 ${playerBid} 中标（对手最高 ${rivalBid}）！真实营收 ${trueVal}${
            synergyBonus > 0 ? ` + 连胜协同 ${synergyBonus}` : ''
          } 将于下轮回款。${overbid ? '警惕：报价高于真实产出。' : '健康正毛利中标。'}`
        : `第 ${nextTurn} 轮对手以 ${rivalBid} 拿走合同（真实产出 ${trueVal}），你成功保住现金。`;
    const eventEn = insolvent
      ? `Round ${nextTurn}: cash fell to ${nextCash} (insolvent)! True contract value was ${trueVal}.`
      : playerWins
        ? `Round ${nextTurn}: you won at ${playerBid} (rival ${rivalBid}). Realized payout ${trueVal}${
            synergyBonus > 0 ? ` + ${synergyBonus} streak synergy` : ''
          } settles next round.${overbid ? ' Warning: overpaid vs true value.' : ' Healthy positive margin.'}`
        : `Round ${nextTurn}: rival won at ${rivalBid} (true value ${trueVal}); you preserved liquidity.`;

    const snap: TurnSnapshot = {
      turn: nextTurn,
      label: `R${nextTurn}`,
      playerMetric: Math.round(nextCash),
      rivalMetric: Math.round(nextRivalCash),
      score,
      kpi1: `${Math.round(nextCash)}`,
      kpi2: `${realizedPayout}`,
      kpi3: `${nextContracts}`,
      kpi4: `${effectiveSignal} / ${trueVal}`,
      eventZh,
      eventEn,
      warningFlag: insolvent
        ? 'insolvent'
        : overbid
          ? 'overbid'
          : undefined,
    };

    return {
      ...prev,
      turn: nextTurn,
      finished,
      insolvent,
      cash: nextCash,
      rivalCash: nextRivalCash,
      pendingPayout: realizedPayout,
      rivalPending: rivalRealized,
      contractsWon: nextContracts,
      rivalContracts: nextRivalContracts,
      consecutiveWins: nextConsecutive,
      currentSignal: nextRawSignal,
      overbidCount,
      rivalScore,
      finalScore: score,
      history: [...prev.history, snap],
    };
  }

  // ==================== SIM 2: SUPPLY-CHAIN BULLWHIP ====================
  if (scenarioId === 'sim-02-supply-chain-bullwhip') {
    const retailDemand = SIM2_RETAIL_DEMAND[idx] ?? 32;
    const enablePosNow = isRound2 && levers.enablePos && !prev.posShared;
    const posActive = prev.posShared || enablePosNow;
    const setupFee = enablePosNow ? 40 : 0;

    // Without POS sharing, downstream retailer exaggerates week 3-5 demand
    const incomingOrder = posActive ? retailDemand : (SIM2_DOWNSTREAM_NOISE[idx] ?? 36);
    const arrivingShipment = prev.pipeline[0];
    const orderPlaced = clamp(Math.round(levers.orderQty), 0, 120);
    const nextPipeline: [number, number] = [prev.pipeline[1], orderPlaced];

    const available = prev.inventory + arrivingShipment;
    const demandToFill = incomingOrder + prev.backlog;
    const endingInventory = Math.max(0, available - demandToFill);
    const endingBacklog = Math.max(0, demandToFill - available);
    const weekCost = endingInventory * 2 + endingBacklog * 6 + setupFee;
    const nextCumCost = prev.cumCost + weekCost;

    // Rival panic chain accrues classic bullwhip cost wave
    const rivalWeekCosts = [12, 18, 84, 156, 178, 144];
    const nextRivalCumCost = prev.rivalCumCost + (rivalWeekCosts[idx] ?? 120);

    const nextOrders = [...prev.orderHistory, orderPlaced];
    const nextDemands = [...prev.retailDemandHistory, retailDemand];
    const meanOrd = nextOrders.reduce((a, b) => a + b, 0) / nextOrders.length;
    const varOrd =
      nextOrders.reduce((acc, x) => acc + (x - meanOrd) ** 2, 0) / Math.max(1, nextOrders.length);
    const meanDem = nextDemands.reduce((a, b) => a + b, 0) / nextDemands.length;
    const varDem =
      nextDemands.reduce((acc, x) => acc + (x - meanDem) ** 2, 0) / Math.max(1, nextDemands.length);
    const bullwhipRatio = Number((Math.sqrt(varOrd) / Math.max(2, Math.sqrt(varDem))).toFixed(2));

    const playerEff = Math.max(0, Math.round(1500 - nextCumCost));
    const rivalEff = Math.max(0, Math.round(1500 - nextRivalCumCost));
    const finished = nextTurn >= prev.maxTurns;

    const eventZh = `第 ${nextTurn} 周：到货 ${arrivingShipment} 件，收到下游订单 ${incomingOrder} 件，下单 ${orderPlaced} 件 -> 期末库存 ${endingInventory} / 欠货 ${endingBacklog}，本周成本 ${weekCost}。`;
    const eventEn = `Week ${nextTurn}: arrived ${arrivingShipment}, incoming order ${incomingOrder}, ordered ${orderPlaced} -> stock ${endingInventory}, backlog ${endingBacklog}, cost ${weekCost}.`;

    const snap: TurnSnapshot = {
      turn: nextTurn,
      label: `W${nextTurn}`,
      playerMetric: playerEff,
      rivalMetric: rivalEff,
      score: playerEff,
      kpi1: `${endingInventory}`,
      kpi2: `${endingBacklog}`,
      kpi3: `${bullwhipRatio}x`,
      kpi4: `${nextCumCost}`,
      eventZh,
      eventEn,
      warningFlag: endingBacklog > 15 || endingInventory > 60 ? 'bullwhip' : undefined,
    };

    return {
      ...prev,
      turn: nextTurn,
      finished,
      inventory: endingInventory,
      backlog: endingBacklog,
      pipeline: nextPipeline,
      cumCost: nextCumCost,
      rivalCumCost: nextRivalCumCost,
      posShared: posActive,
      orderHistory: nextOrders,
      retailDemandHistory: nextDemands,
      currentSignal: incomingOrder,
      rivalScore: rivalEff,
      finalScore: playerEff,
      history: [...prev.history, snap],
    };
  }

  // ==================== SIM 3: TWO-SIDED MARKETPLACE LIQUIDITY ====================
  if (scenarioId === 'sim-03-marketplace-liquidity') {
    const spendB = clamp(Math.round(levers.spendBuyers), 0, Math.max(0, prev.cash));
    const spendS = clamp(
      Math.round(levers.spendSellers),
      0,
      Math.max(0, prev.cash - spendB),
    );
    const takeRate = clamp(Math.round(levers.takeRate), 0, 25);
    const subsidy = clamp(Math.round(levers.subsidy), 0, 20);

    // Acquire new buyers (12 credits/buyer) & scarce quality sellers (35 credits/seller)
    const newBuyers = Math.floor(spendB / 12);
    const newSellers = Math.floor(spendS / 35);
    let activeBuyers = Math.min(400, prev.buyers + newBuyers);
    let activeSellers = Math.min(100, prev.sellers + newSellers);

    // Hidden Rule 1 & 2 exact formulas
    const takePenalty = 1 - Math.max(0, takeRate - 15) * 0.025;
    const rawMatchRate = Math.min(0.92, Math.pow(activeSellers / 35, 1.4) * Math.max(0.4, takePenalty));
    const bypassFactor = takeRate > 18 ? 0.65 : 1.0;
    const effectiveMatchRate = rawMatchRate * bypassFactor;

    const orders = Math.floor(activeBuyers * effectiveMatchRate * (1 + subsidy * 0.03));
    const gmv = orders * 50;
    const organicOrders = Math.floor(activeBuyers * effectiveMatchRate);
    const organicGmv = organicOrders * 50;
    const netPlatformRev = Math.round(gmv * (takeRate / 100) - orders * subsidy);

    const nextCash = Math.round(prev.cash - spendB - spendS + netPlatformRev);

    // Next-round organic retention (45% liquidity cliff + subsidy churn)
    let buyerRet = rawMatchRate >= 0.45 ? 0.82 : 0.30;
    if (prev.lastSubsidy > 10) {
      buyerRet = Math.max(0.15, buyerRet - 0.25);
    }
    const sellerRet = takeRate > 18 ? 0.65 : 0.92;
    activeBuyers = Math.max(10, Math.floor(activeBuyers * buyerRet));
    activeSellers = Math.max(6, Math.floor(activeSellers * sellerRet));

    // Rival marketplace baseline (naive 50/50 split with high coupons)
    const rivalScores = [2080, 1990, 2120, 2240, 2360, 2490];
    const rivalScore = rivalScores[idx] ?? 2400;

    const score = Math.round(nextCash + 0.5 * organicGmv);
    const cliffHit = rawMatchRate < 0.45;
    const insolvent = nextCash < -200;
    const finished = insolvent || nextTurn >= prev.maxTurns;

    const eventZh = `第 ${nextTurn} 轮：撮合率 ${Math.round(rawMatchRate * 100)}%，成交 ${orders} 单（有机 GMV ${organicGmv}），净平台收入 ${netPlatformRev}，剩余现金 ${nextCash}。${
      cliffHit ? '注意：撮合率偏低导致大量买家扑空流失。' : '流动性跨越拐点，买家留存显著抬升。'
    }`;
    const eventEn = `Round ${nextTurn}: match rate ${Math.round(rawMatchRate * 100)}%, ${orders} orders (organic GMV ${organicGmv}), net rev ${netPlatformRev}, cash ${nextCash}.${
      cliffHit ? ' Warning: low liquidity triggered heavy buyer churn.' : ' Healthy match density sustaining retention.'
    }`;

    const snap: TurnSnapshot = {
      turn: nextTurn,
      label: `R${nextTurn}`,
      playerMetric: score,
      rivalMetric: rivalScore,
      score,
      kpi1: `${nextCash}`,
      kpi2: `${Math.round(rawMatchRate * 100)}%`,
      kpi3: `${activeSellers} / ${activeBuyers}`,
      kpi4: `${organicGmv}`,
      eventZh,
      eventEn,
      warningFlag: cliffHit || takeRate > 18 || subsidy > 10 ? 'liquidity' : undefined,
    };

    return {
      ...prev,
      turn: nextTurn,
      finished,
      insolvent,
      cash: nextCash,
      buyers: activeBuyers,
      sellers: activeSellers,
      lastSubsidy: subsidy,
      lastMatchRate: rawMatchRate,
      lastOrganicGmv: organicGmv,
      rivalScore,
      cliffHitCount: prev.cliffHitCount + (cliffHit ? 1 : 0),
      finalScore: score,
      history: [...prev.history, snap],
    };
  }

  // ==================== SIM 4: STARTUP RUNWAY CRISIS ====================
  const trimNow = levers.stopLossTrim && !prev.trimmed;
  const monthlyBurn = trimNow ? Math.round(prev.monthlyBurn * 0.7) : prev.monthlyBurn;
  const rdSpend = clamp(Math.round(levers.budgetRd), 0, 300);
  const evalSpend = clamp(Math.round(levers.budgetEval), 0, 200);
  const growthSpend = trimNow ? 0 : clamp(Math.round(levers.budgetGrowth), 0, 400);

  const nextCumRd = prev.cumRd + rdSpend;
  const nextCumEval = prev.cumEval + evalSpend;

  // Improve churn via R&D (>=80k cuts 5% per quarter toward 5% floor)
  let churn = prev.churnPct;
  if (rdSpend >= 80) churn = Math.max(5, churn - 5);
  else if (rdSpend >= 40) churn = Math.max(6, churn - 2);

  // Improve token COGS via Eval/Routing (>=40k cuts 8% toward 20% floor)
  let cogs = prev.cogsPct;
  if (evalSpend >= 40) cogs = Math.max(20, cogs - 8);
  else if (evalSpend >= 20) cogs = Math.max(22, cogs - 3);

  // Hidden Rule 1: Q4 Native Model Shock + CoT Token Inflation
  let q4ShockHit = prev.q4ShockHit;
  let shockNoteZh = '';
  let shockNoteEn = '';
  if (nextTurn === 4) {
    if (nextCumRd < 240) {
      churn = Math.min(42, churn + 14);
      q4ShockHit = true;
      shockNoteZh += ' Q4 原生模型免费冲击击穿薄壳（流失 +14%）！';
      shockNoteEn += ' Q4 native model shock hit shallow workflow (churn +14%)!';
    }
    if (nextCumEval < 120) {
      cogs = Math.min(78, cogs + 22);
      q4ShockHit = true;
      shockNoteZh += ' 推理链膨胀推高算力成本（COGS +22%）！';
      shockNoteEn += ' Reasoning token inflation spiked COGS (+22%)!';
    }
  }

  // Hidden Rule 2: 6-Month Runway Cliff + Nonlinear CAC Wall above 200k
  const preRunwayMonths = prev.cash / Math.max(1, monthlyBurn);
  let runwayCliffHit = prev.runwayCliffHit;
  if (preRunwayMonths < 6) {
    churn = Math.min(45, churn + 8);
    runwayCliffHit = true;
  }

  const quadPenalty = growthSpend > 200 ? Math.pow((growthSpend - 200) / 80, 2) * 3.0 : 0;
  const effectiveCac = 4.5 * (1 + growthSpend / 250) + quadPenalty;

  const revQ = prev.clients * 3.0;
  const gpQ = revQ * (1 - cogs / 100);
  const fixedQ = 3 * monthlyBurn;
  const opProfitQ = gpQ - fixedQ;
  const deltaCash = Math.round(opProfitQ - rdSpend - growthSpend - evalSpend);
  const nextCash = prev.cash + deltaCash;

  const retainedClients = Math.floor(prev.clients * (1 - churn / 100));
  const addedClients = Math.floor(growthSpend / effectiveCac);
  const nextClients = Math.max(5, retainedClients + addedClients);
  const runwayMonths = Number((Math.max(0, nextCash) / Math.max(1, monthlyBurn)).toFixed(1));

  const nextNegStreak = nextCash < 0 ? prev.negCashStreak + 1 : 0;
  const insolvent = nextNegStreak >= 2;
  const finished = insolvent || nextTurn >= prev.maxTurns;

  // Rival HyperGrow AI trajectory (crashes hard in Q4-Q6)
  const rivalCashPath = [920, 640, 410, 120, -180, -420];
  const nextRivalCash = rivalCashPath[idx] ?? -400;

  const score = insolvent ? -500 : Math.round(nextCash + 4 * Math.max(0, opProfitQ));
  const rivalScore = nextRivalCash < 0 ? -500 : nextRivalCash;

  const eventZh = `Q${nextTurn}：营收 ${Math.round(revQ)}k，毛利 ${Math.round(gpQ)}k（毛利率 ${Math.round(
    100 - cogs,
  )}%），净现金变化 ${deltaCash >= 0 ? '+' : ''}${deltaCash}k -> 余额 ${nextCash}k，客户 ${nextClients} 席。${shockNoteZh}`;
  const eventEn = `Q${nextTurn}: rev ${Math.round(revQ)}k, GP ${Math.round(gpQ)}k (${Math.round(
    100 - cogs,
  )}% GM), cash delta ${deltaCash >= 0 ? '+' : ''}${deltaCash}k -> bank ${nextCash}k, seats ${nextClients}.${shockNoteEn}`;

  const snap: TurnSnapshot = {
    turn: nextTurn,
    label: `Q${nextTurn}`,
    playerMetric: nextCash,
    rivalMetric: nextRivalCash,
    score,
    kpi1: `${nextCash}k`,
    kpi2: `${Math.round(100 - cogs)}%`,
    kpi3: `${Math.round(churn)}%`,
    kpi4: `${runwayMonths}m`,
    eventZh,
    eventEn,
    warningFlag: insolvent || q4ShockHit || preRunwayMonths < 6 ? 'runway' : undefined,
  };

  return {
    ...prev,
    turn: nextTurn,
    finished,
    insolvent,
    cash: nextCash,
    rivalCash: nextRivalCash,
    clients: nextClients,
    monthlyBurn,
    cogsPct: cogs,
    churnPct: churn,
    cumRd: nextCumRd,
    cumEval: nextCumEval,
    negCashStreak: nextNegStreak,
    trimmed: prev.trimmed || trimNow,
    q4ShockHit,
    runwayCliffHit,
    rivalScore,
    finalScore: score,
    history: [...prev.history, snap],
  };
}

function buildDiagnosticSummary(
  scenarioId: string,
  r1: SimEngineState,
  lang: 'zh' | 'en',
): string {
  const isZh = lang === 'zh';
  if (scenarioId === 'sim-01-compute-auction') {
    if (r1.insolvent) {
      return isZh
        ? `诊断：第 1 局触发现金断流！1 轮回款延迟规则叠加过高出价，在应收款到账前击穿了流动性安全垫。`
        : `Diagnosis: Game 1 hit insolvency! The 1-round settlement lag combined with aggressive bids exhausted cash before receivables arrived.`;
    }
    if (r1.overbidCount > 0) {
      return isZh
        ? `诊断：第 1 局有 ${r1.overbidCount} 轮落入“赢家诅咒”（中标报价高于真实产出）。第 2 局请对私密估价主动打折 15%-22% 或在关键轮购买 25 点审计。`
        : `Diagnosis: Winner's Curse triggered on ${r1.overbidCount} round(s) where winning bids exceeded true value. Apply 15%-22% bid shading in Round 2.`;
    }
    return isZh
      ? `诊断：第 1 局成功保住了现金底线，第 2 局可结合“连胜 2 轮 +55 集群协同红利”与 1 轮回款节奏规划精准两连拍。`
      : `Diagnosis: You preserved cash cleanly in Round 1. In Round 2, combine bid shading with the +55 consecutive-win synergy bonus.`;
  }

  if (scenarioId === 'sim-02-supply-chain-bullwhip') {
    return isZh
      ? `诊断：第 1 局累计供应链成本 ${r1.cumCost} 点（对手恐慌链 ${r1.rivalCumCost} 点）。因 2 周物流延迟与第 3 周一次性台阶跃迁（20->32），未扣除在途库存的补货单会被逐级放大。第 2 局解锁实时 POS 共享并按在途量平稳下单。`
      : `Diagnosis: Round 1 chain cost totaled ${r1.cumCost} (rival panic chain ${r1.rivalCumCost}). The 2-week pipeline lag plus Week-3 step shift (20 to 32) amplified orders. Unlock POS sharing in Round 2.`;
  }

  if (scenarioId === 'sim-03-marketplace-liquidity') {
    return isZh
      ? `诊断：第 1 局有 ${r1.cliffHitCount} 轮跌落在 45% 撮合流动性悬崖下方，导致买家高流失。第 2 局前 2 轮优先集中预算拉升优质供给跨过 21+ 门槛，抽佣锁定 12%-16% 且避免高额羊毛补贴。`
      : `Diagnosis: Round 1 spent ${r1.cliffHitCount} round(s) below the 45% match-liquidity cliff. In Round 2, concentrate early spend on quality supply first, keep take rate at 12%-16%, and avoid >10 coupons.`;
  }

  return isZh
    ? `诊断：第 1 局${r1.q4ShockHit ? '在第 4 季度遭遇原生模型冲击（研发或路由投入未达防线）' : '成功扛住了第 4 季度冲击'}，${
        r1.runwayCliffHit ? '并曾跌破 6 个月跑道预警线导致续约受损。' : '跑道控制较为稳健。'
      } 第 2 局请在前 3 季补齐 240k 研发与 120k Eval 路由护盾，必要时果断止损瘦身。`
    : `Diagnosis: In Round 1 you ${
        r1.q4ShockHit
          ? 'took damage from the Q4 native shock (R&D or Eval shield incomplete)'
          : 'survived the Q4 native shock'
      } and ${
        r1.runwayCliffHit
          ? 'dipped under the 6-month runway cliff.'
          : 'maintained healthy runway discipline.'
      } In Round 2, hit 240k R&D and 120k Eval before Q4.`;
}

// Crisp Editorial SVG Curve Chart (supports Round 1 vs Round 2 Overlay + Rival Line)
interface SimCurveSvgProps {
  lang: 'zh' | 'en';
  metricLabel: string;
  primaryHistory: TurnSnapshot[];
  overlayRound1?: TurnSnapshot[];
  primaryLabel: string;
  rivalLabel: string;
  overlayLabel?: string;
}

const SimCurveSvg: React.FC<SimCurveSvgProps> = ({
  lang,
  metricLabel,
  primaryHistory,
  overlayRound1,
  primaryLabel,
  rivalLabel,
  overlayLabel,
}) => {
  const isZh = lang === 'zh';
  const width = 620;
  const height = 220;
  const padL = 52;
  const padR = 24;
  const padT = 22;
  const padB = 32;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const allValues: number[] = [];
  for (const h of primaryHistory) {
    allValues.push(h.playerMetric, h.rivalMetric);
  }
  if (overlayRound1) {
    for (const h of overlayRound1) {
      allValues.push(h.playerMetric);
    }
  }
  const rawMin = Math.min(...allValues, 0);
  const rawMax = Math.max(...allValues, 100);
  const span = Math.max(100, rawMax - rawMin);
  const minY = Math.floor(rawMin - span * 0.08);
  const maxY = Math.ceil(rawMax + span * 0.12);
  const maxTurns = Math.max(
    6,
    primaryHistory[primaryHistory.length - 1]?.turn ?? 6,
    overlayRound1?.[overlayRound1.length - 1]?.turn ?? 0,
  );

  const toX = (turn: number) => padL + (turn / maxTurns) * plotW;
  const toY = (val: number) => padT + ((maxY - val) / Math.max(1, maxY - minY)) * plotH;

  const buildPath = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');

  const playerPts = primaryHistory.map((h) => ({ x: toX(h.turn), y: toY(h.playerMetric) }));
  const rivalPts = primaryHistory.map((h) => ({ x: toX(h.turn), y: toY(h.rivalMetric) }));
  const r1Pts = overlayRound1?.map((h) => ({ x: toX(h.turn), y: toY(h.playerMetric) })) ?? [];

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(minY + t * (maxY - minY)));

  return (
    <div className="ark-sim-chart-box">
      <div className="ark-sim-chart-head">
        <strong>{metricLabel}</strong>
        <div className="ark-sim-legend">
          <span className="ark-sim-leg-item">
            <i style={{ background: '#c84b15' }} />
            {primaryLabel}
          </span>
          {overlayRound1 && overlayLabel && (
            <span className="ark-sim-leg-item">
              <i style={{ background: '#71717a', borderStyle: 'dashed' }} />
              {overlayLabel}
            </span>
          )}
          <span className="ark-sim-leg-item">
            <i style={{ background: '#0f5c66' }} />
            {rivalLabel}
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="ark-sim-svg"
        role="img"
        aria-label={isZh ? `${metricLabel} 曲线图` : `${metricLabel} Curve`}
      >
        {/* Horizontal Grid & Y Labels */}
        {yTicks.map((tick, i) => {
          const y = toY(tick);
          return (
            <g key={`yt-${i}`}>
              <line x1={padL} y1={y} x2={width - padR} y2={y} stroke="#e6e0d5" strokeWidth="1" />
              <text
                x={padL - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="10"
                fill="#71717a"
                fontFamily="Inter, sans-serif"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Zero baseline if range crosses 0 */}
        {minY < 0 && maxY > 0 && (
          <line
            x1={padL}
            y1={toY(0)}
            x2={width - padR}
            y2={toY(0)}
            stroke="#c84b15"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.5"
          />
        )}

        {/* X Axis Turn Labels */}
        {Array.from({ length: maxTurns + 1 }).map((_, t) => (
          <text
            key={`xt-${t}`}
            x={toX(t)}
            y={height - 10}
            textAnchor="middle"
            fontSize="10"
            fill="#71717a"
            fontFamily="Inter, sans-serif"
          >
            T{t}
          </text>
        ))}

        {/* Round 1 Overlay Line (in Round 2 Comparison) */}
        {r1Pts.length > 1 && (
          <path
            d={buildPath(r1Pts)}
            fill="none"
            stroke="#71717a"
            strokeWidth="2"
            strokeDasharray="5 4"
            opacity="0.85"
          />
        )}

        {/* Rival Benchmark Line */}
        {rivalPts.length > 1 && (
          <path
            d={buildPath(rivalPts)}
            fill="none"
            stroke="#0f5c66"
            strokeWidth="2"
            strokeDasharray="3 3"
          />
        )}

        {/* Primary Player Curve */}
        {playerPts.length > 1 && (
          <path
            d={buildPath(playerPts)}
            fill="none"
            stroke="#c84b15"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Data Point Markers */}
        {playerPts.map((pt, i) => (
          <g key={`pt-${i}`}>
            <circle cx={pt.x} cy={pt.y} r="4.5" fill="#ffffff" stroke="#c84b15" strokeWidth="2.5" />
            <text
              x={pt.x}
              y={pt.y - 9}
              textAnchor="middle"
              fontSize="10"
              fontWeight="700"
              fill="#18181b"
              fontFamily="Inter, sans-serif"
            >
              {primaryHistory[i]?.playerMetric}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
};

export const ArkheSimLab: React.FC<ArkheSimLabProps> = ({
  lang,
  initialScenarioId,
  onLaunchClassroom,
}) => {
  const isZh = lang === 'zh';
  const [selectedId, setSelectedId] = useState<string>(
    initialScenarioId && ARKHESIM_SCENARIOS.some((s) => s.id === initialScenarioId)
      ? initialScenarioId
      : ARKHESIM_SCENARIOS[0].id,
  );
  const activeScenario: ArkheSimScenario =
    ARKHESIM_SCENARIOS.find((s) => s.id === selectedId) ?? ARKHESIM_SCENARIOS[0];
  const scenarioKey = activeScenario.id as ScenarioKey;

  const [sessions, setSessions] = useState<Record<string, ScenarioSession>>(() => {
    const init: Record<string, ScenarioSession> = {};
    for (const sc of ARKHESIM_SCENARIOS) {
      init[sc.id] = {
        phase: 'round1',
        round1: createInitialEngine(sc.id),
        round2: createInitialEngine(sc.id),
        reflections: {},
      };
    }
    return init;
  });

  const [leversBySim, setLeversBySim] = useState<Record<string, LeverDraft>>(() => {
    const init: Record<string, LeverDraft> = {};
    for (const sc of ARKHESIM_SCENARIOS) {
      init[sc.id] = defaultLeversFor(sc.id);
    }
    return init;
  });

  const session = sessions[activeScenario.id];
  const levers = leversBySim[activeScenario.id];
  const isRound2 = session.phase === 'round2';
  const currentEngine = isRound2 ? session.round2 : session.round1;
  const latestSnap = currentEngine.history[currentEngine.history.length - 1];

  const updateLevers = (patch: Partial<LeverDraft>) => {
    setLeversBySim((prev) => ({
      ...prev,
      [activeScenario.id]: { ...prev[activeScenario.id], ...patch },
    }));
  };

  const handleRunTurn = () => {
    setSessions((prev) => {
      const cur = prev[activeScenario.id];
      if (cur.phase === 'round1') {
        return {
          ...prev,
          [activeScenario.id]: {
            ...cur,
            round1: stepSimulation(activeScenario.id, cur.round1, levers, false),
          },
        };
      }
      if (cur.phase === 'round2') {
        return {
          ...prev,
          [activeScenario.id]: {
            ...cur,
            round2: stepSimulation(activeScenario.id, cur.round2, levers, true),
          },
        };
      }
      return prev;
    });
  };

  const handleResetCurrentRound = () => {
    setSessions((prev) => {
      const cur = prev[activeScenario.id];
      if (cur.phase === 'round2') {
        return {
          ...prev,
          [activeScenario.id]: {
            ...cur,
            round2: createInitialEngine(activeScenario.id),
          },
        };
      }
      return {
        ...prev,
        [activeScenario.id]: {
          ...cur,
          round1: createInitialEngine(activeScenario.id),
        },
      };
    });
  };

  const setPhase = (phase: SimPhase) => {
    setSessions((prev) => ({
      ...prev,
      [activeScenario.id]: { ...prev[activeScenario.id], phase },
    }));
  };

  const kpiLabels = useMemo(() => {
    if (scenarioKey === 'sim-02-supply-chain-bullwhip') {
      return isZh
        ? ['期末库存', '欠货违约', '牛鞭系数', '累计总成本', '供应链效率分']
        : ['Inventory', 'Backlog', 'Bullwhip Ratio', 'Cumul. Cost', 'Efficiency Score'];
    }
    if (scenarioKey === 'sim-03-marketplace-liquidity') {
      return isZh
        ? ['剩余现金', '撮合流动性', '卖家 / 买家', '有机 GMV', '平台综合分 (现金 + 0.5x 有机 GMV)']
        : ['Cash', 'Match Rate', 'Sellers / Buyers', 'Organic GMV', 'Platform Score (Cash + 0.5x GMV)'];
    }
    if (scenarioKey === 'sim-04-startup-runway-crisis') {
      return isZh
        ? ['账上现金', '产品毛利率', '季度流失率', '现金跑道', '创业现金曲线 (k)']
        : ['Bank Cash', 'Gross Margin', 'Qtr Churn', 'Runway', 'Bank Cash Trajectory (k)'];
    }
    return isZh
      ? ['可用现金', '待回款应收', '已中标合同', '信号 / 真实值', '工作室现金轨迹 (credits)']
      : ['Liquid Cash', 'Pending Payout', 'Contracts Won', 'Signal / True', 'Studio Cash Curve (credits)'];
  }, [scenarioKey, isZh]);

  const strategyDelta = session.round2.finalScore - session.round1.finalScore;
  const strategyImproved = session.round2.finished && strategyDelta > 0;

  return (
    <section className="ark-sim-root" data-testid="arkhesim-lab-page">
      <style>{SIM_STYLES}</style>

      {/* Editorial Header */}
      <header className="ark-sim-header">
        <div>
          <div className="ark-sim-eyebrow">
            <span>{isZh ? '支柱 4 · ArkheSim 复杂系统微模拟实验室' : 'Pillar 4 · ArkheSim Complex-Systems Lab'}</span>
            <span className="ark-sim-mit-pill">MIT Original · Synthesis Protocol</span>
          </div>
          <h2 className="ark-sim-title">
            {isZh
              ? '隐藏规则盲玩 · 机制揭晓复盘 · 全透明策略重赛与曲线叠加'
              : 'Blind Play With Hidden Rules · Reveal & Socratic Debrief · Strategy Replay Overlay'}
          </h2>
        </div>

        {onLaunchClassroom && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onLaunchClassroom('simulation', activeScenario.id)}
          >
            {isZh ? '启动 6 场景模拟课堂' : 'Launch 6-Scene Classroom'}
          </button>
        )}
      </header>

      {/* 4 Scenario Selector Cards */}
      <div className="ark-sim-selector-grid">
        {ARKHESIM_SCENARIOS.map((sc, idx) => {
          const active = sc.id === activeScenario.id;
          const st = sessions[sc.id];
          return (
            <button
              key={sc.id}
              type="button"
              className={`ark-sim-sc-card ${active ? 'is-active' : ''}`}
              onClick={() => setSelectedId(sc.id)}
            >
              <div className="ark-sim-sc-top">
                <span className="ark-sim-sc-code num">SIM-0{idx + 1}</span>
                <span className="ark-sim-sc-players num">
                  {sc.player_count}P · {sc.duration_minutes}m
                </span>
              </div>
              <strong>{isZh ? sc.title_zh : sc.title_en}</strong>
              <p>{isZh ? sc.summary_zh : sc.summary_en}</p>
              <div className="ark-sim-sc-foot">
                <span className="ark-sim-sc-phase">
                  {st.round2.finished
                    ? isZh
                      ? '双局完成'
                      : 'Replay Done'
                    : st.round1.finished
                      ? isZh
                        ? '待复盘重赛'
                        : 'Ready for Debrief'
                      : isZh
                        ? `第 1 局 ${st.round1.turn}/${st.round1.maxTurns}`
                        : `R1 Turn ${st.round1.turn}/${st.round1.maxTurns}`}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 3-Phase Synthesis Loop Stepper */}
      <div className="ark-sim-phase-bar">
        <button
          type="button"
          className={`ark-sim-phase-step ${session.phase === 'round1' ? 'is-active' : ''} ${
            session.round1.finished ? 'is-done' : ''
          }`}
          onClick={() => setPhase('round1')}
        >
          <span className="num">1</span>
          <div>
            <strong>{isZh ? '阶段 1 · 第 1 局盲玩博弈' : 'Phase 1 · Round 1 Play'}</strong>
            <span>
              {isZh ? '隐藏 2 条底层规则，凭数据逆向推理' : '2 hidden rules withheld; infer from KPIs'}
            </span>
          </div>
        </button>

        <button
          type="button"
          disabled={!session.round1.finished}
          className={`ark-sim-phase-step ${session.phase === 'debrief' ? 'is-active' : ''} ${
            session.phase === 'round2' ? 'is-done' : ''
          }`}
          onClick={() => setPhase('debrief')}
        >
          <span className="num">2</span>
          <div>
            <strong>{isZh ? '阶段 2 · 揭晓隐藏规则与复盘' : 'Phase 2 · Reveal & Debrief'}</strong>
            <span>
              {isZh ? '解锁 2 条系统公式 + 4 道苏格拉底反思' : 'Unlock 2 hidden rules + 4 Socratic prompts'}
            </span>
          </div>
        </button>

        <button
          type="button"
          disabled={!session.round1.finished}
          className={`ark-sim-phase-step ${session.phase === 'round2' ? 'is-active' : ''} ${
            session.round2.finished ? 'is-done' : ''
          }`}
          onClick={() => setPhase('round2')}
        >
          <span className="num">3</span>
          <div>
            <strong>{isZh ? '阶段 3 · 第 2 局策略重赛' : 'Phase 3 · Round 2 Replay'}</strong>
            <span>
              {isZh ? '规则全公开 + R1/R2 曲线叠加对比' : 'Full rule guardrails + R1 vs R2 SVG overlay'}
            </span>
          </div>
        </button>
      </div>

      {/* ==================== PHASE 1 & PHASE 3: INTERACTIVE SIMULATION ==================== */}
      {(session.phase === 'round1' || session.phase === 'round2') && (
        <div className="ark-sim-play-grid">
          {/* Left: Briefing + Controls + Guardrails */}
          <div className="ark-sim-card">
            <div className="ark-sim-card-head">
              <div>
                <span className={`ark-sim-pill ${isRound2 ? 'is-ev' : 'is-warn'}`}>
                  {isRound2
                    ? isZh
                      ? '第 2 局 · 隐藏规则已全公开'
                      : 'Round 2 · All Rules Visible'
                    : isZh
                      ? '第 1 局 · 2 条隐藏规则未揭晓'
                      : 'Round 1 · 2 Hidden Rules Active'}
                </span>
                <h3>{isZh ? activeScenario.title_zh : activeScenario.title_en}</h3>
              </div>
              <span className="ark-sim-turn-badge num">
                {isZh ? `回合 ${currentEngine.turn}/${currentEngine.maxTurns}` : `Turn ${currentEngine.turn}/${currentEngine.maxTurns}`}
              </span>
            </div>

            <p className="ark-sim-brief">
              {isRound2
                ? isZh
                  ? activeScenario.replay_challenge_zh
                  : activeScenario.replay_challenge_en
                : isZh
                  ? activeScenario.briefing_zh
                  : activeScenario.briefing_en}
            </p>

            {/* Hidden Rules Lock Banner (Round 1) vs Live Guardrail HUD (Round 2) */}
            {!isRound2 ? (
              <div className="ark-sim-sealed-box">
                <strong>
                  {isZh
                    ? '2 条系统隐藏规则运行中（完成第 1 局后自动揭晓）'
                    : '2 Hidden System Mechanics Active (Unlocks After Round 1)'}
                </strong>
                <span>
                  {isZh
                    ? '请紧盯右侧曲线与每轮现金/库存波动，判断系统到底暗藏了什么机制。'
                    : 'Watch the live SVG curve and turn telemetry closely to reverse-engineer what drives unexpected swings.'}
                </span>
              </div>
            ) : (
              <div className="ark-sim-guardrail-box">
                <strong>{isZh ? '第 2 局已解锁规则护栏（实时监控）' : 'Round 2 Live System Guardrails'}</strong>
                {activeScenario.hidden_rule_specs.map((hr) => (
                  <div key={hr.rule_id} className="ark-sim-hr-mini">
                    <span>{isZh ? hr.title_zh : hr.title_en}</span>
                    <code>{hr.mechanic_formula}</code>
                  </div>
                ))}
                {scenarioKey === 'sim-04-startup-runway-crisis' && (
                  <div className="ark-sim-shield-meter num">
                    <span>
                      R&D Shield: {currentEngine.cumRd}/240k · Eval Shield: {currentEngine.cumEval}
                      /120k
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Scenario-Specific Interactive Control Deck */}
            <div className="ark-sim-controls">
              {scenarioKey === 'sim-01-compute-auction' && (
                <>
                  <div className="ark-sim-signal-callout">
                    <span>
                      {isZh ? '本轮私密市场需求估计信号：' : 'Current Private Demand Estimate:'}
                    </span>
                    <strong className="num">
                      {currentEngine.currentSignal} credits
                      {isRound2 && (
                        <em>
                          {' '}
                          ({isZh ? '建议折价后约' : 'Shaded est.'}{' '}
                          {Math.round(currentEngine.currentSignal * 0.82)})
                        </em>
                      )}
                    </strong>
                  </div>
                  <label className="ark-sim-lever">
                    <div className="ark-sim-lever-head">
                      <span>{isZh ? '密封报价 (Bid)' : 'Sealed Bid (credits)'}</span>
                      <strong className="num">{levers.passRound ? 0 : levers.bid}</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={600}
                      step={5}
                      disabled={levers.passRound || currentEngine.finished}
                      value={levers.bid}
                      onChange={(e) => updateLevers({ bid: Number(e.target.value) })}
                    />
                  </label>
                  <div className="ark-sim-toggles">
                    <label className="ark-sim-check">
                      <input
                        type="checkbox"
                        disabled={currentEngine.finished}
                        checked={levers.audit}
                        onChange={(e) => updateLevers({ audit: e.target.checked })}
                      />
                      <span>
                        {isZh
                          ? '支付 25 点购买需求审计（估价误差减半）'
                          : 'Pay 25 credits for Demand Audit (halves noise)'}
                      </span>
                    </label>
                    <label className="ark-sim-check">
                      <input
                        type="checkbox"
                        disabled={currentEngine.finished}
                        checked={levers.passRound}
                        onChange={(e) => updateLevers({ passRound: e.target.checked })}
                      />
                      <span>{isZh ? '本轮弃拍保现金' : 'Pass Round to Preserve Cash'}</span>
                    </label>
                  </div>
                </>
              )}

              {scenarioKey === 'sim-02-supply-chain-bullwhip' && (
                <>
                  <div className="ark-sim-signal-callout">
                    <span>
                      {isZh ? '上轮下游发来订单 / 当前在途管道：' : 'Last Downstream Order / Pipeline:'}
                    </span>
                    <strong className="num">
                      {currentEngine.currentSignal} {isZh ? '件' : 'units'}
                      {(isRound2 || currentEngine.posShared) && (
                        <em>
                          {' '}
                          ({isZh ? '在途' : 'In-Transit'}: {currentEngine.pipeline[0]} +{' '}
                          {currentEngine.pipeline[1]})
                        </em>
                      )}
                    </strong>
                  </div>
                  <label className="ark-sim-lever">
                    <div className="ark-sim-lever-head">
                      <span>{isZh ? '本周向上游补货下单量' : 'Weekly Replenishment Order'}</span>
                      <strong className="num">{levers.orderQty} units</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={110}
                      step={2}
                      disabled={currentEngine.finished}
                      value={levers.orderQty}
                      onChange={(e) => updateLevers({ orderQty: Number(e.target.value) })}
                    />
                  </label>
                  {isRound2 && (
                    <label className="ark-sim-check">
                      <input
                        type="checkbox"
                        disabled={currentEngine.finished || currentEngine.posShared}
                        checked={levers.enablePos || currentEngine.posShared}
                        onChange={(e) => updateLevers({ enablePos: e.target.checked })}
                      />
                      <span>
                        {isZh
                          ? '开启全链实时 POS 终端销量共享（一次性费用 40 点，消除下游恐慌放大）'
                          : 'Enable Real-Time POS Sharing (flat 40 credits, stops downstream panic amplification)'}
                      </span>
                    </label>
                  )}
                </>
              )}

              {scenarioKey === 'sim-03-marketplace-liquidity' && (
                <>
                  <label className="ark-sim-lever">
                    <div className="ark-sim-lever-head">
                      <span>{isZh ? '买家获客预算' : 'Buyer Acquisition Spend'}</span>
                      <strong className="num">{levers.spendBuyers}</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={600}
                      step={20}
                      disabled={currentEngine.finished}
                      value={levers.spendBuyers}
                      onChange={(e) => updateLevers({ spendBuyers: Number(e.target.value) })}
                    />
                  </label>
                  <label className="ark-sim-lever">
                    <div className="ark-sim-lever-head">
                      <span>{isZh ? '稀缺优质供给招募预算' : 'Quality Supply Spend'}</span>
                      <strong className="num">{levers.spendSellers}</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={600}
                      step={20}
                      disabled={currentEngine.finished}
                      value={levers.spendSellers}
                      onChange={(e) => updateLevers({ spendSellers: Number(e.target.value) })}
                    />
                  </label>
                  <label className="ark-sim-lever">
                    <div className="ark-sim-lever-head">
                      <span>{isZh ? '平台抽佣比例 (%)' : 'Platform Take Rate (%)'}</span>
                      <strong className="num">{levers.takeRate}%</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={25}
                      step={1}
                      disabled={currentEngine.finished}
                      value={levers.takeRate}
                      onChange={(e) => updateLevers({ takeRate: Number(e.target.value) })}
                    />
                  </label>
                  <label className="ark-sim-lever">
                    <div className="ark-sim-lever-head">
                      <span>{isZh ? '单笔交易补贴券' : 'Per-Order Subsidy Coupon'}</span>
                      <strong className="num">{levers.subsidy}</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={20}
                      step={1}
                      disabled={currentEngine.finished}
                      value={levers.subsidy}
                      onChange={(e) => updateLevers({ subsidy: Number(e.target.value) })}
                    />
                  </label>
                </>
              )}

              {scenarioKey === 'sim-04-startup-runway-crisis' && (
                <>
                  <label className="ark-sim-lever">
                    <div className="ark-sim-lever-head">
                      <span>{isZh ? '本季产品与留存研发 (k)' : 'Quarterly Product R&D (k)'}</span>
                      <strong className="num">{levers.budgetRd}k</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={240}
                      step={20}
                      disabled={currentEngine.finished}
                      value={levers.budgetRd}
                      onChange={(e) => updateLevers({ budgetRd: Number(e.target.value) })}
                    />
                  </label>
                  <label className="ark-sim-lever">
                    <div className="ark-sim-lever-head">
                      <span>{isZh ? '本季营销获客投放 (k)' : 'Quarterly Growth Spend (k)'}</span>
                      <strong className="num">{levers.stopLossTrim && !currentEngine.trimmed ? 0 : levers.budgetGrowth}k</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={320}
                      step={20}
                      disabled={currentEngine.finished || (levers.stopLossTrim && !currentEngine.trimmed)}
                      value={levers.budgetGrowth}
                      onChange={(e) => updateLevers({ budgetGrowth: Number(e.target.value) })}
                    />
                  </label>
                  <label className="ark-sim-lever">
                    <div className="ark-sim-lever-head">
                      <span>{isZh ? '本季 Eval 与路由降本 (k)' : 'Quarterly Eval & Routing (k)'}</span>
                      <strong className="num">{levers.budgetEval}k</strong>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={160}
                      step={20}
                      disabled={currentEngine.finished}
                      value={levers.budgetEval}
                      onChange={(e) => updateLevers({ budgetEval: Number(e.target.value) })}
                    />
                  </label>
                  <label className="ark-sim-check">
                    <input
                      type="checkbox"
                      disabled={currentEngine.finished || currentEngine.trimmed}
                      checked={levers.stopLossTrim || currentEngine.trimmed}
                      onChange={(e) => updateLevers({ stopLossTrim: e.target.checked })}
                    />
                    <span>
                      {currentEngine.trimmed
                        ? isZh
                          ? '已完成止损瘦身（固定月烧钱已永久下调 30%）'
                          : 'Stop-Loss Trim Active (fixed burn permanently cut 30%)'
                        : isZh
                          ? '触发止损瘦身（固定月烧钱降 30%，本季暂停扩张）'
                          : 'Trigger Stop-Loss Trim (cuts fixed burn 30%, pauses growth this quarter)'}
                    </span>
                  </label>
                </>
              )}
            </div>

            {/* Action Buttons */}
            <div className="ark-sim-actions">
              {!currentEngine.finished ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  data-testid="sim-run-turn-btn"
                  onClick={handleRunTurn}
                >
                  {isZh
                    ? `执行第 ${currentEngine.turn + 1} 回合决策`
                    : `Execute Turn ${currentEngine.turn + 1}`}
                </button>
              ) : !isRound2 ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  data-testid="sim-reveal-rules-btn"
                  onClick={() => setPhase('debrief')}
                >
                  {isZh ? '揭晓 2 条隐藏规则并进入复盘' : 'Reveal 2 Hidden Rules & Debrief'}
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={handleResetCurrentRound}
                >
                  {isZh ? '再试一局第 2 局策略' : 'Replay Round 2 Again'}
                </button>
              )}

              <button
                type="button"
                className="btn btn-outline"
                onClick={handleResetCurrentRound}
              >
                {isZh ? '重置本局' : 'Reset Round'}
              </button>
            </div>
          </div>

          {/* Right: Live KPIs + SVG Outcome Curve + Turn Log */}
          <div className="ark-sim-stage-col">
            {/* 4 Live KPI Tiles */}
            <div className="ark-sim-kpi-grid">
              <div className="ark-sim-kpi">
                <span>{kpiLabels[0]}</span>
                <strong className="num">{latestSnap.kpi1}</strong>
              </div>
              <div className="ark-sim-kpi">
                <span>{kpiLabels[1]}</span>
                <strong className="num">{latestSnap.kpi2}</strong>
              </div>
              <div className="ark-sim-kpi">
                <span>{kpiLabels[2]}</span>
                <strong className="num">{latestSnap.kpi3}</strong>
              </div>
              <div className="ark-sim-kpi">
                <span>{kpiLabels[3]}</span>
                <strong className="num">{latestSnap.kpi4}</strong>
              </div>
            </div>

            {/* Round 2 Strategy Delta Comparison Card */}
            {isRound2 && (
              <div
                className={`ark-sim-delta-card ${strategyImproved ? 'is-improved' : ''}`}
                data-testid="sim-strategy-delta"
              >
                <div>
                  <span className="ark-sim-muted">
                    {isZh ? '第 1 局最终分' : 'Round 1 Score'}
                  </span>
                  <strong className="num">{session.round1.finalScore}</strong>
                </div>
                <div className="ark-sim-delta-arrow">→</div>
                <div>
                  <span className="ark-sim-muted">
                    {isZh ? '第 2 局实时分' : 'Round 2 Score'}
                  </span>
                  <strong className="num">{session.round2.finalScore}</strong>
                </div>
                <div className="ark-sim-delta-pill num">
                  {strategyDelta >= 0 ? `+${strategyDelta}` : strategyDelta}{' '}
                  {isZh ? '策略净增益' : 'Strategy Delta'}
                </div>
              </div>
            )}

            {/* Live SVG Outcome Curve (with Round 1 Overlay in Round 2!) */}
            <SimCurveSvg
              lang={lang}
              metricLabel={kpiLabels[4]}
              primaryHistory={currentEngine.history}
              overlayRound1={isRound2 ? session.round1.history : undefined}
              primaryLabel={
                isRound2
                  ? isZh
                    ? '第 2 局（策略重赛）'
                    : 'Round 2 (Strategy)'
                  : isZh
                    ? '第 1 局（我的操作）'
                    : 'Round 1 (Player)'
              }
              overlayLabel={isZh ? '第 1 局基线（虚线）' : 'Round 1 Baseline'}
              rivalLabel={isZh ? '模拟对手基准' : 'Simulated Rival'}
            />

            {/* Turn-by-Turn Event Feed */}
            <div className="ark-sim-card ark-sim-log-card">
              <div className="ark-sim-card-head">
                <h4>{isZh ? '逐回合博弈实况日志' : 'Turn-by-Turn Simulation Log'}</h4>
                <span className="ark-sim-muted num">
                  {isZh ? `综合分 ${currentEngine.finalScore} vs 对手 ${currentEngine.rivalScore}` : `Score ${currentEngine.finalScore} vs Rival ${currentEngine.rivalScore}`}
                </span>
              </div>
              <div className="ark-sim-log-list">
                {[...currentEngine.history].reverse().map((h) => (
                  <div
                    key={`log-${h.turn}`}
                    className={`ark-sim-log-row ${h.warningFlag ? 'is-warn' : ''}`}
                  >
                    <span className="ark-sim-log-tag num">{h.label}</span>
                    <span>{isZh ? h.eventZh : h.eventEn}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PHASE 2: HIDDEN RULE REVEAL & SOCRATIC DEBRIEF ==================== */}
      {session.phase === 'debrief' && (
        <div className="ark-sim-debrief-wrap" data-testid="sim-debrief-panel">
          <div className="ark-sim-card">
            <div className="ark-sim-card-head">
              <div>
                <span className="ark-sim-pill is-ev">
                  {isZh ? '第 1 局诊断复盘 · 机制解密' : 'Phase 2 · Hidden Mechanics Unlocked'}
                </span>
                <h3>
                  {isZh
                    ? '刚刚暗中主导第 1 局的 2 条隐藏系统规则'
                    : 'The 2 Hidden System Rules Governing Round 1'}
                </h3>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setPhase('round2')}
              >
                {isZh ? '开启第 2 局全透明策略重赛' : 'Start Round 2 Strategy Replay'}
              </button>
            </div>

            <div className="ark-sim-diag-banner">
              {buildDiagnosticSummary(activeScenario.id, session.round1, lang)}
            </div>

            <div className="ark-sim-hr-grid">
              {activeScenario.hidden_rule_specs.map((hr) => (
                <div key={hr.rule_id} className="ark-sim-hr-card">
                  <div className="ark-sim-hr-top">
                    <span className="ark-sim-sc-code num">{hr.rule_id}</span>
                    <strong>{isZh ? hr.title_zh : hr.title_en}</strong>
                  </div>
                  <code className="ark-sim-formula">{hr.mechanic_formula}</code>
                  <p>{isZh ? hr.real_world_lesson_zh : hr.real_world_lesson_en}</p>
                </div>
              ))}
            </div>

            {/* 4 Socratic Debrief Questions */}
            <div className="ark-sim-socratic-block">
              <h4>{isZh ? '4 道苏格拉底诊断复盘问题' : '4 Socratic Debrief Questions'}</h4>
              <div className="ark-sim-q-grid">
                {activeScenario.socratic_debrief_questions.map((q, idx) => (
                  <div key={`dq-${idx}`} className="ark-sim-q-card">
                    <label className="ark-sim-q-label">
                      <span className="num">Q{idx + 1}</span>
                      <span>{isZh ? q.zh : q.en}</span>
                    </label>
                    <textarea
                      rows={2}
                      className="ark-sim-textarea"
                      value={session.reflections[idx] ?? ''}
                      placeholder={
                        isZh
                          ? '结合第 1 局数据写下你的归因与第 2 局调整策略...'
                          : 'Log your Round 1 diagnosis and Round 2 adjustment...'
                      }
                      onChange={(e) =>
                        setSessions((prev) => ({
                          ...prev,
                          [activeScenario.id]: {
                            ...prev[activeScenario.id],
                            reflections: {
                              ...prev[activeScenario.id].reflections,
                              [idx]: e.target.value,
                            },
                          },
                        }))
                      }
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Replay Challenge Banner */}
            <div className="ark-sim-challenge-foot">
              <div>
                <strong>{isZh ? '第 2 局策略重赛目标' : 'Round 2 Replay Challenge'}</strong>
                <p>
                  {isZh ? activeScenario.replay_challenge_zh : activeScenario.replay_challenge_en}
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setPhase('round2')}
              >
                {isZh ? '进入第 2 局策略重赛 →' : 'Launch Round 2 Replay →'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

const SIM_STYLES = `
.ark-sim-root {
  display: flex;
  flex-direction: column;
  gap: 18px;
  color: var(--ink, #18181b);
}
.ark-sim-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
  padding: 20px 22px;
  background: var(--surface, #ffffff);
  border: 1px solid var(--rule, #e6e0d5);
  border-radius: var(--r-card, 14px);
  box-shadow: var(--shadow);
}
.ark-sim-eyebrow {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--ai-core, #0f5c66);
  margin-bottom: 6px;
}
.ark-sim-mit-pill {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--evidence-wash, #edf7f2);
  color: var(--evidence-ink, #146343);
  border: 1px solid var(--evidence-edge, #b7dfc9);
  font-size: 11px;
  text-transform: none;
}
.ark-sim-title {
  font-size: 20px;
  font-weight: 800;
  line-height: 1.3;
}
.ark-sim-selector-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
}
.ark-sim-sc-card {
  text-align: left;
  padding: 14px;
  border-radius: 12px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--surface, #ffffff);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: border-color 140ms ease, background-color 140ms ease;
}
.ark-sim-sc-card:hover {
  border-color: var(--rule-2, #cdc5b7);
  background: var(--paper, #faf8f5);
}
.ark-sim-sc-card.is-active {
  border-color: var(--signal, #c84b15);
  background: var(--signal-20, #fff4ed);
  box-shadow: 0 0 0 1px var(--signal, #c84b15);
}
.ark-sim-sc-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
}
.ark-sim-sc-code {
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--ai-core-wash, #eaf5f6);
  color: var(--ai-core-ink, #0b4951);
  font-weight: 800;
}
.ark-sim-sc-players {
  color: var(--ink-3, #71717a);
}
.ark-sim-sc-card strong {
  font-size: 13px;
  line-height: 1.35;
}
.ark-sim-sc-card p {
  font-size: 12px;
  color: var(--ink-2, #52525b);
  line-height: 1.45;
  flex: 1;
}
.ark-sim-sc-foot {
  padding-top: 4px;
}
.ark-sim-sc-phase {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--paper-2, #f3efe8);
  color: var(--ink-2, #52525b);
  font-size: 11px;
  font-weight: 700;
}
.ark-sim-phase-bar {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.ark-sim-phase-step {
  display: flex;
  align-items: center;
  gap: 12px;
  text-align: left;
  padding: 12px 14px;
  border-radius: 12px;
  border: 1px solid var(--rule, #e6e0d5);
  background: var(--surface, #ffffff);
  cursor: pointer;
}
.ark-sim-phase-step:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.ark-sim-phase-step > span.num {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--paper-2, #f3efe8);
  font-weight: 800;
  flex-shrink: 0;
}
.ark-sim-phase-step > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ark-sim-phase-step strong {
  font-size: 13px;
}
.ark-sim-phase-step > div span {
  font-size: 12px;
  color: var(--ink-2, #52525b);
}
.ark-sim-phase-step.is-active {
  border-color: var(--signal, #c84b15);
  background: var(--signal-20, #fff4ed);
}
.ark-sim-phase-step.is-active > span.num {
  background: var(--signal, #c84b15);
  color: #ffffff;
}
.ark-sim-phase-step.is-done {
  border-color: var(--evidence-edge, #b7dfc9);
}
.ark-sim-phase-step.is-done > span.num {
  background: var(--evidence, #1b7f56);
  color: #ffffff;
}
.ark-sim-play-grid {
  display: grid;
  grid-template-columns: minmax(320px, 1fr) minmax(0, 1.35fr);
  gap: 16px;
  align-items: start;
}
.ark-sim-card {
  background: var(--surface, #ffffff);
  border: 1px solid var(--rule, #e6e0d5);
  border-radius: var(--r-card, 14px);
  padding: 18px 20px;
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.ark-sim-card-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
  flex-wrap: wrap;
}
.ark-sim-card-head h3,
.ark-sim-card-head h4 {
  font-size: 16px;
  font-weight: 800;
  line-height: 1.35;
}
.ark-sim-pill {
  display: inline-block;
  padding: 2px 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  margin-bottom: 5px;
}
.ark-sim-pill.is-warn {
  background: var(--caution-wash, #fef6e7);
  color: var(--caution-ink, #8c5308);
  border: 1px solid var(--caution-edge, #efd097);
}
.ark-sim-pill.is-ev {
  background: var(--evidence-wash, #edf7f2);
  color: var(--evidence-ink, #146343);
  border: 1px solid var(--evidence-edge, #b7dfc9);
}
.ark-sim-turn-badge {
  padding: 4px 10px;
  border-radius: 8px;
  background: var(--ink, #18181b);
  color: #ffffff;
  font-size: 12px;
  font-weight: 800;
}
.ark-sim-brief {
  font-size: 13px;
  line-height: 1.6;
  color: var(--ink-2, #52525b);
}
.ark-sim-sealed-box {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--caution-wash, #fef6e7);
  border: 1px dashed var(--caution, #d98c16);
  color: var(--caution-ink, #8c5308);
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
}
.ark-sim-guardrail-box {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--evidence-wash, #edf7f2);
  border: 1px solid var(--evidence-edge, #b7dfc9);
  color: var(--evidence-ink, #146343);
  display: flex;
  flex-direction: column;
  gap: 8px;
  font-size: 12px;
}
.ark-sim-hr-mini {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 7px 9px;
  border-radius: 7px;
  background: rgba(255, 255, 255, 0.8);
}
.ark-sim-hr-mini code {
  font-family: var(--font-mono, monospace);
  font-size: 11px;
  color: var(--ink, #18181b);
}
.ark-sim-shield-meter {
  padding: 5px 8px;
  border-radius: 6px;
  background: var(--surface, #ffffff);
  font-weight: 700;
}
.ark-sim-controls {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px;
  border-radius: 12px;
  background: var(--paper, #faf8f5);
  border: 1px solid var(--rule, #e6e0d5);
}
.ark-sim-signal-callout {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 9px 11px;
  border-radius: 9px;
  background: var(--ai-core-wash, #eaf5f6);
  color: var(--ai-core-ink, #0b4951);
  font-size: 12px;
}
.ark-sim-signal-callout em {
  font-style: normal;
  color: var(--evidence-ink, #146343);
}
.ark-sim-lever {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.ark-sim-lever-head {
  display: flex;
  justify-content: space-between;
  font-size: 13px;
}
.ark-sim-lever input[type='range'] {
  width: 100%;
  accent-color: var(--signal, #c84b15);
}
.ark-sim-toggles {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ark-sim-check {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 13px;
  cursor: pointer;
}
.ark-sim-check input {
  margin-top: 3px;
  accent-color: var(--ai-core, #0f5c66);
}
.ark-sim-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.ark-sim-stage-col {
  display: flex;
  flex-direction: column;
  gap: 14px;
  min-width: 0;
}
.ark-sim-kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.ark-sim-kpi {
  padding: 12px 14px;
  border-radius: 12px;
  background: var(--surface, #ffffff);
  border: 1px solid var(--rule, #e6e0d5);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.ark-sim-kpi span {
  font-size: 11px;
  color: var(--ink-3, #71717a);
  font-weight: 600;
}
.ark-sim-kpi strong {
  font-size: 20px;
  font-weight: 800;
}
.ark-sim-delta-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 16px;
  border-radius: 12px;
  background: var(--paper, #faf8f5);
  border: 1px solid var(--rule, #e6e0d5);
}
.ark-sim-delta-card.is-improved {
  background: var(--evidence-wash, #edf7f2);
  border-color: var(--evidence, #1b7f56);
}
.ark-sim-delta-card > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.ark-sim-delta-card strong {
  font-size: 20px;
}
.ark-sim-delta-arrow {
  font-size: 20px;
  font-weight: 800;
  color: var(--signal, #c84b15);
}
.ark-sim-delta-pill {
  padding: 5px 12px;
  border-radius: 999px;
  background: var(--surface, #ffffff);
  border: 1px solid var(--rule-2, #cdc5b7);
  font-size: 13px;
  font-weight: 800;
}
.ark-sim-delta-card.is-improved .ark-sim-delta-pill {
  color: var(--evidence-ink, #146343);
  border-color: var(--evidence, #1b7f56);
}
.ark-sim-chart-box {
  background: var(--surface, #ffffff);
  border: 1px solid var(--rule, #e6e0d5);
  border-radius: var(--r-card, 14px);
  padding: 16px 18px;
  box-shadow: var(--shadow);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.ark-sim-chart-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  font-size: 14px;
}
.ark-sim-legend {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--ink-2, #52525b);
}
.ark-sim-leg-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.ark-sim-leg-item i {
  display: inline-block;
  width: 12px;
  height: 3px;
  border-radius: 2px;
}
.ark-sim-svg {
  width: 100%;
  height: auto;
  display: block;
}
.ark-sim-log-card {
  padding: 16px 18px;
}
.ark-sim-log-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 240px;
  overflow-y: auto;
}
.ark-sim-log-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--paper, #faf8f5);
  font-size: 13px;
  line-height: 1.5;
}
.ark-sim-log-row.is-warn {
  background: var(--caution-wash, #fef6e7);
  color: var(--caution-ink, #8c5308);
}
.ark-sim-log-tag {
  padding: 1px 7px;
  border-radius: 6px;
  background: var(--surface, #ffffff);
  border: 1px solid var(--rule, #e6e0d5);
  font-size: 11px;
  font-weight: 800;
  flex-shrink: 0;
}
.ark-sim-muted {
  font-size: 12px;
  color: var(--ink-2, #52525b);
}
.ark-sim-debrief-wrap {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.ark-sim-diag-banner {
  padding: 14px 16px;
  border-radius: 10px;
  background: var(--ai-core-wash, #eaf5f6);
  border-left: 4px solid var(--ai-core, #0f5c66);
  color: var(--ai-core-ink, #0b4951);
  font-size: 14px;
  line-height: 1.6;
  font-weight: 600;
}
.ark-sim-hr-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}
.ark-sim-hr-card {
  padding: 16px;
  border-radius: 12px;
  background: var(--paper, #faf8f5);
  border: 1px solid var(--signal-edge, #f3c8b2);
  border-top: 4px solid var(--signal, #c84b15);
  display: flex;
  flex-direction: column;
  gap: 10px;
  font-size: 13px;
  line-height: 1.6;
}
.ark-sim-hr-top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.ark-sim-formula {
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--surface, #ffffff);
  border: 1px solid var(--rule, #e6e0d5);
  font-family: var(--font-mono, monospace);
  font-size: 12px;
  color: var(--ink, #18181b);
  word-break: break-word;
}
.ark-sim-socratic-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--rule, #e6e0d5);
}
.ark-sim-socratic-block h4 {
  font-size: 15px;
  font-weight: 800;
}
.ark-sim-q-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.ark-sim-q-card {
  padding: 12px;
  border-radius: 10px;
  background: var(--paper, #faf8f5);
  border: 1px solid var(--rule, #e6e0d5);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.ark-sim-q-label {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.45;
}
.ark-sim-q-label span.num {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--ink, #18181b);
  color: #ffffff;
  font-size: 11px;
  flex-shrink: 0;
}
.ark-sim-textarea {
  width: 100%;
  border: 1px solid var(--rule-2, #cdc5b7);
  border-radius: 8px;
  background: var(--surface, #ffffff);
  padding: 8px 10px;
  font-size: 13px;
  line-height: 1.5;
}
.ark-sim-challenge-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--evidence-wash, #edf7f2);
  border: 1px solid var(--evidence-edge, #b7dfc9);
  color: var(--evidence-ink, #146343);
  font-size: 13px;
}
.ark-sim-challenge-foot p {
  margin-top: 4px;
  max-width: 68ch;
}
@media (max-width: 1080px) {
  .ark-sim-selector-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .ark-sim-play-grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 720px) {
  .ark-sim-selector-grid,
  .ark-sim-phase-bar,
  .ark-sim-kpi-grid,
  .ark-sim-hr-grid,
  .ark-sim-q-grid {
    grid-template-columns: 1fr;
  }
}
`;

export default ArkheSimLab;
