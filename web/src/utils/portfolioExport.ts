import type { Domain } from '@contracts/tutor-api';
import { DOMAIN_LABELS, PORTFOLIO_DOMAINS_ORDER } from '@/data/contentRegistry';

export interface LongImageStationSummary {
  station: number;
  name: string;
  headline: string;
  quotes: Array<{ speaker: string; text: string }>;
  evidenceCount: number;
}

export interface LongImagePayload {
  issueNo: string;
  projectTitle: string;
  vision: string;
  authorName: string;
  trackLabel: string;
  mentorName: string;
  dateLabel: string;
  litStations: number[];
  stations: LongImageStationSummary[];
  domainCounts: Partial<Record<Domain, number>>;
  predictionSummary?: {
    rounds: number;
    latestAccuracy: number;
    overconfidence: number;
    samplePair?: { predicted: string; actual: string };
  };
}

export interface LongImageExportResult {
  width: number;
  height: number;
  dataUrl: string;
}

function wrapChineseLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const ch of text) {
    if (ch === '\n') {
      lines.push(line);
      line = '';
      continue;
    }
    const test = line + ch;
    if (ctx.measureText(test).width > maxWidth && line.length > 0) {
      lines.push(line);
      line = ch;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * 矢量 Canvas 生成精确宽度 1080px 的竖版创刊号长图 PNG
 * 所有字号 ≥28px（遵循 docs/visual-direction.md §6.2）
 */
export function renderPortfolioLongImage(payload: LongImagePayload): LongImageExportResult {
  const WIDTH = 1080;
  const PAD = 72;
  const CONTENT_W = WIDTH - PAD * 2;
  const SANS = '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
  const SERIF = '"Noto Serif SC", "Songti SC", "STSong", serif';

  // 先创建临时画布计算总高度
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = WIDTH;
  measureCanvas.height = 100;
  const mctx = measureCanvas.getContext('2d')!;

  const coverHeight = 1440;
  let totalHeight = coverHeight + 48;

  const stationLayouts = payload.stations.map((st) => {
    mctx.font = `400 30px ${SANS}`;
    const headLines = wrapChineseLines(mctx, st.headline, CONTENT_W - 40);
    mctx.font = `400 32px ${SERIF}`;
    const quoteBlocks = st.quotes.slice(0, 3).map((q) => ({
      speaker: q.speaker,
      lines: wrapChineseLines(mctx, `“${q.text}”`, CONTENT_W - 64),
    }));
    const quotesHeight = quoteBlocks.reduce(
      (sum, qb) => sum + 40 + qb.lines.length * 46 + 24,
      0,
    );
    const blockH = 180 + headLines.length * 44 + quotesHeight + 70;
    totalHeight += blockH + 40;
    return { st, headLines, quoteBlocks, blockH };
  });

  const calibrationBlockH = payload.predictionSummary ? 320 : 0;
  const radarBlockH = 740;
  const footerH = 220;
  totalHeight += (calibrationBlockH ? calibrationBlockH + 40 : 0) + radarBlockH + footerH + 64;

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d')!;

  // 整体暖白纸底
  ctx.fillStyle = '#F7F5F0';
  ctx.fillRect(0, 0, WIDTH, totalHeight);

  // ── 1. 封面块（1080 × 1440） ───────────────────────────
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, WIDTH, coverHeight);
  // 左边缘唯一强调色源点橙竖条
  ctx.fillStyle = '#FF5B1F';
  ctx.fillRect(0, 0, 18, coverHeight);

  // 刊头
  ctx.fillStyle = '#5A5B62';
  ctx.font = `700 28px ${SANS}`;
  ctx.fillText(`源点少年 · 创刊号 ${payload.issueNo}`, PAD, 96);
  ctx.textAlign = 'right';
  ctx.fillText(`已点亮 ${payload.litStations.length} / 6 站`, WIDTH - PAD, 96);
  ctx.textAlign = 'left';

  ctx.strokeStyle = '#E3E0D8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, 128);
  ctx.lineTo(WIDTH - PAD, 128);
  ctx.stroke();

  // 项目大标题（900字重，左对齐）
  ctx.fillStyle = '#16161A';
  ctx.font = `900 92px ${SANS}`;
  const titleLines = wrapChineseLines(ctx, payload.projectTitle, CONTENT_W);
  let y = 420;
  for (const tl of titleLines.slice(0, 2)) {
    ctx.fillText(tl, PAD, y);
    y += 116;
  }

  // 一句话愿景（宋体）
  y += 28;
  ctx.font = `400 38px ${SERIF}`;
  ctx.fillStyle = '#16161A';
  const visionLines = wrapChineseLines(ctx, `“${payload.vision}”`, CONTENT_W);
  for (const vl of visionLines) {
    ctx.fillText(vl, PAD, y);
    y += 58;
  }

  // 六站点亮方格
  y += 54;
  const boxGap = 14;
  const boxW = (CONTENT_W - boxGap * 5) / 6;
  for (let i = 1; i <= 6; i++) {
    const bx = PAD + (i - 1) * (boxW + boxGap);
    const lit = payload.litStations.includes(i);
    ctx.fillStyle = lit ? '#16161A' : '#FFFFFF';
    ctx.fillRect(bx, y, boxW, 68);
    ctx.strokeStyle = '#16161A';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, y, boxW, 68);
    ctx.fillStyle = lit ? '#FFFFFF' : '#5A5B62';
    ctx.font = `700 30px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(i).padStart(2, '0'), bx + boxW / 2, y + 45);
  }
  ctx.textAlign = 'left';

  // 封面底部 12 列元数据
  const metaY = coverHeight - 160;
  ctx.strokeStyle = '#16161A';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(PAD, metaY);
  ctx.lineTo(WIDTH - PAD, metaY);
  ctx.stroke();

  ctx.fillStyle = '#5A5B62';
  ctx.font = `400 28px ${SANS}`;
  ctx.fillText('主创', PAD, metaY + 52);
  ctx.fillText('档位与导师', PAD + 360, metaY + 52);
  ctx.textAlign = 'right';
  ctx.fillText('刊期', WIDTH - PAD, metaY + 52);

  ctx.fillStyle = '#16161A';
  ctx.font = `700 32px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText(payload.authorName, PAD, metaY + 104);
  ctx.fillText(`${payload.trackLabel} · ${payload.mentorName}`, PAD + 360, metaY + 104);
  ctx.textAlign = 'right';
  ctx.fillText(payload.dateLabel, WIDTH - PAD, metaY + 104);
  ctx.textAlign = 'left';

  // ── 2. 每站精华模块 ─────────────────────────────────────
  let cursorY = coverHeight + 48;
  for (const item of stationLayouts) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(PAD - 24, cursorY, WIDTH - (PAD - 24) * 2, item.blockH);
    ctx.strokeStyle = '#E3E0D8';
    ctx.lineWidth = 2;
    ctx.strokeRect(PAD - 24, cursorY, WIDTH - (PAD - 24) * 2, item.blockH);

    // 站号与站名
    ctx.fillStyle = '#16161A';
    ctx.font = `900 72px ${SANS}`;
    ctx.fillText(String(item.st.station).padStart(2, '0'), PAD + 8, cursorY + 86);
    ctx.font = `700 40px ${SANS}`;
    ctx.fillText(item.st.name, PAD + 124, cursorY + 78);

    // 真人证据绿标签
    ctx.fillStyle = '#E4F2EA';
    ctx.fillRect(WIDTH - PAD - 250, cursorY + 38, 240, 52);
    ctx.strokeStyle = '#1F8A5B';
    ctx.lineWidth = 2;
    ctx.strokeRect(WIDTH - PAD - 250, cursorY + 38, 240, 52);
    ctx.fillStyle = '#16704A';
    ctx.font = `700 28px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(`真人证据 ${item.st.evidenceCount} 条`, WIDTH - PAD - 130, cursorY + 74);
    ctx.textAlign = 'left';

    // 一句话总结
    let sy = cursorY + 148;
    ctx.fillStyle = '#16161A';
    ctx.font = `400 30px ${SANS}`;
    for (const hl of item.headLines) {
      ctx.fillText(hl, PAD + 8, sy);
      sy += 44;
    }

    // 最多 3 条宋体原话
    sy += 16;
    for (const qb of item.quoteBlocks) {
      const qBoxH = 38 + qb.lines.length * 46 + 14;
      ctx.fillStyle = '#F7F5F0';
      ctx.fillRect(PAD + 8, sy, CONTENT_W - 16, qBoxH);
      ctx.fillStyle = '#16161A';
      ctx.fillRect(PAD + 8, sy, 6, qBoxH);

      ctx.fillStyle = '#5A5B62';
      ctx.font = `400 28px ${SANS}`;
      ctx.fillText(qb.speaker, PAD + 28, sy + 34);

      ctx.fillStyle = '#16161A';
      ctx.font = `400 32px ${SERIF}`;
      let qy = sy + 76;
      for (const ql of qb.lines) {
        ctx.fillText(ql, PAD + 28, qy);
        qy += 46;
      }
      sy += qBoxH + 18;
    }

    cursorY += item.blockH + 40;
  }

  // ── 2.5 我以为的 vs 真实的（D6 预测校准块） ───────────────
  if (payload.predictionSummary) {
    const ps = payload.predictionSummary;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(PAD - 24, cursorY, WIDTH - (PAD - 24) * 2, calibrationBlockH);
    ctx.strokeStyle = '#E3E0D8';
    ctx.lineWidth = 2;
    ctx.strokeRect(PAD - 24, cursorY, WIDTH - (PAD - 24) * 2, calibrationBlockH);

    ctx.fillStyle = '#16161A';
    ctx.font = `700 40px ${SANS}`;
    ctx.fillText('我以为的 vs 真实的 · 预言校准', PAD + 8, cursorY + 72);

    ctx.fillStyle = '#16704A';
    ctx.font = `700 32px ${SANS}`;
    ctx.fillText(
      `已完成 ${ps.rounds} 轮对账 · 最新准确度 ${ps.latestAccuracy}% · 过度自信 ${ps.overconfidence >= 0 ? '+' : ''}${Math.round(ps.overconfidence * 100)}%`,
      PAD + 8,
      cursorY + 132,
    );

    if (ps.samplePair) {
      ctx.fillStyle = '#5A5B62';
      ctx.font = `400 28px ${SANS}`;
      ctx.fillText(`我以为：${ps.samplePair.predicted.slice(0, 26)}`, PAD + 8, cursorY + 196);
      ctx.fillStyle = '#16161A';
      ctx.font = `700 28px ${SANS}`;
      ctx.fillText(`真实的：${ps.samplePair.actual.slice(0, 26)}`, PAD + 8, cursorY + 250);
    }
    cursorY += calibrationBlockH + 40;
  }

  // ── 3. 九大知识域能力雷达 ───────────────────────────────
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(PAD - 24, cursorY, WIDTH - (PAD - 24) * 2, radarBlockH);
  ctx.strokeStyle = '#E3E0D8';
  ctx.lineWidth = 2;
  ctx.strokeRect(PAD - 24, cursorY, WIDTH - (PAD - 24) * 2, radarBlockH);

  ctx.fillStyle = '#16161A';
  ctx.font = `700 40px ${SANS}`;
  ctx.fillText('九大知识域能力雷达', PAD + 8, cursorY + 72);

  const rcx = WIDTH / 2;
  const rcy = cursorY + 410;
  const rMax = 210;
  const n = PORTFOLIO_DOMAINS_ORDER.length;

  const rPt = (idx: number, ratio: number) => {
    const a = (Math.PI * 2 * idx) / n - Math.PI / 2;
    return { x: rcx + Math.cos(a) * rMax * ratio, y: rcy + Math.sin(a) * rMax * ratio };
  };

  for (const ring of [0.33, 0.66, 1]) {
    ctx.beginPath();
    PORTFOLIO_DOMAINS_ORDER.forEach((_, idx) => {
      const p = rPt(idx, ring);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.strokeStyle = '#E3E0D8';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  ctx.beginPath();
  PORTFOLIO_DOMAINS_ORDER.forEach((d, idx) => {
    const val = payload.domainCounts[d] ?? 0;
    const p = rPt(idx, val > 0 ? Math.min(1, 0.35 + val * 0.3) : 0.14);
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 91, 31, 0.22)';
  ctx.fill();
  ctx.strokeStyle = '#16161A';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.font = `700 28px ${SANS}`;
  ctx.textAlign = 'center';
  PORTFOLIO_DOMAINS_ORDER.forEach((d, idx) => {
    const lp = rPt(idx, 1.32);
    ctx.fillStyle = (payload.domainCounts[d] ?? 0) > 0 ? '#16161A' : '#6E6F76';
    ctx.fillText(DOMAIN_LABELS[d], lp.x, lp.y + 10);
  });
  ctx.textAlign = 'left';

  // ── 4. 页尾刊头与二维码预留位 ───────────────────────────
  const footY = cursorY + radarBlockH + 40;
  ctx.fillStyle = '#16161A';
  ctx.font = `900 34px ${SANS}`;
  ctx.fillText('源点少年 · 少年创业者工作台', PAD, footY + 72);
  ctx.fillStyle = '#5A5B62';
  ctx.font = `400 28px ${SANS}`;
  ctx.fillText('把真实项目从发现问题推到路演 · 个人创刊号', PAD, footY + 124);

  ctx.strokeStyle = '#A9A59B';
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 2;
  ctx.strokeRect(WIDTH - PAD - 140, footY + 16, 140, 140);
  ctx.setLineDash([]);
  ctx.fillStyle = '#6E6F76';
  ctx.font = `400 28px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText('QR位', WIDTH - PAD - 70, footY + 96);
  ctx.textAlign = 'left';

  const dataUrl = canvas.toDataURL('image/png');
  return { width: WIDTH, height: totalHeight, dataUrl };
}
