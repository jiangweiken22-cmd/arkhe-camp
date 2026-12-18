import React, { useMemo, useState } from 'react';
import type { Domain } from '@contracts/tutor-api';
import type { TrackConfig } from '@/config/tracks';
import { useI18n } from '@/i18n';
import { DOMAIN_LABELS, getCardById } from '@/data/contentRegistry';
import type {
  BuildVersionRecord,
  CardUsageRecord,
  PanelRunRecord,
  PredictionRecord,
  ProjectRecord,
  StationProgress,
  SubmissionRecord,
  UserAccount,
} from '@/types/domain';
import type { LongImageExportResult } from '@/utils/portfolioExport';
import { IconCheck, IconCpu, IconDoc, IconExternal, IconImage, IconShieldCheck, IconSpark } from '@/components/Icons';
import { EvidenceReceiptBadge } from '@/components/EvidenceReceiptBadge';
import { CalibrationCurveSvg } from '@/components/CalibrationCurveSvg';
import { CalibrationThreeBars } from '@/components/CalibrationThreeBars';
import { GrowthMirrorCard, type ObservableDimensionScore } from '@/components/GrowthMirrorCard';
import { RadarChart } from '@/components/RadarChart';
import { loadLocalBuildVersions } from '@/services/d6Api';
import { isAiCoreCard, loadLearningProgress } from '@/utils/dualCore';

export interface PortfolioPageProps {
  user: UserAccount;
  project: ProjectRecord;
  trackConfig: TrackConfig;
  progressList: StationProgress[];
  submissions: SubmissionRecord[];
  cardUsages: CardUsageRecord[];
  predictions?: PredictionRecord[];
  panelRuns?: PanelRunRecord[];
  builds?: BuildVersionRecord[];
  mentorName?: string;
  issueNumber?: number;
  readOnlyShare?: boolean;
}

function encodePortfolioSharePayload(data: Record<string, unknown>): string {
  const json = JSON.stringify(data);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export const PortfolioPage: React.FC<PortfolioPageProps> = ({
  user,
  project,
  trackConfig,
  progressList,
  submissions,
  cardUsages,
  predictions = [],
  panelRuns = [],
  builds = [],
  mentorName,
  issueNumber,
  readOnlyShare = false,
}) => {
  const { tr, isEn, isAdult } = useI18n();
  const [longImageResult, setLongImageResult] = useState<LongImageExportResult | null>(null);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);

  // 动态计算真实导师名、当前年月与期刊号（彻底去除硬编码周老师/2026.12/No.01）
  const resolvedMentorName = useMemo(() => {
    if (mentorName && mentorName.trim()) return mentorName.trim();
    for (const s of submissions) {
      const fb = s.feedbacks.find((f) => f.author_name && f.author_name.trim());
      if (fb) return fb.author_name;
    }
    return tr('项目导师', 'Project Mentor');
  }, [mentorName, submissions, tr]);

  const dynamicDateLabel = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    return `${y}.${m}`;
  }, []);

  const dynamicIssueNo = useMemo(() => {
    const maxVer = submissions.reduce((acc, s) => Math.max(acc, s.version || 1), 1);
    const num = issueNumber ?? Math.max(1, maxVer);
    return `No.${String(num).padStart(2, '0')}`;
  }, [issueNumber, submissions]);

  const domainCounts = useMemo(() => {
    const map: Partial<Record<Domain, number>> = {};
    for (const u of cardUsages) {
      map[u.domain] = (map[u.domain] ?? 0) + 1;
    }
    return map;
  }, [cardUsages]);

  const litStations = progressList
    .filter((p) => p.status === 'passed' || p.status === 'current')
    .map((p) => p.station);

  const stationSpreads = useMemo(() => {
    return trackConfig.stations.map((stCfg) => {
      const stSubs = submissions
        .filter((s) => s.station === stCfg.station)
        .sort((a, b) => a.version - b.version);
      const latest = stSubs[stSubs.length - 1];
      const quotes: Array<{ speaker: string; text: string }> = [];
      if (latest) {
        const interviews = Array.isArray(latest.content.interviews)
          ? (latest.content.interviews as Array<Record<string, unknown>>)
          : [];
        for (const iv of interviews) {
          const sp = String(iv.label || iv.who || '受访真人');
          const qs = Array.isArray(iv.quotes) ? (iv.quotes as string[]) : [];
          for (const q of qs) {
            if (q && q.trim()) quotes.push({ speaker: sp, text: q.trim() });
          }
        }
        if (quotes.length === 0) {
          for (const ev of latest.evidence) {
            if (ev.text) quotes.push({ speaker: ev.speaker || '现场记录', text: ev.text });
          }
        }
      }
      const headline =
        (latest?.content.insights && Array.isArray(latest.content.insights)
          ? String(latest.content.insights[0] ?? '')
          : '') ||
        String(
          latest?.content.surprise ||
            latest?.content.problem_statement ||
            latest?.content.chosen_trouble ||
            stCfg.next_deliverable_hint,
        );

      return {
        station: stCfg.station,
        name: stCfg.name,
        subs: stSubs,
        latest,
        quotes,
        headline,
        evidenceList: latest?.evidence ?? [],
        evidenceCount: latest?.evidence.length ?? 0,
        verifiedCount: latest?.evidence.filter((e) => e.receipt?.status === 'confirmed').length ?? 0,
      };
    });
  }, [submissions, trackConfig.stations]);

  const unsealedPredictions = useMemo(
    () => predictions.filter((p) => Boolean(p.actual && p.score)),
    [predictions],
  );

  const calibratedPanelRuns = useMemo(
    () => panelRuns.filter((r) => r.status === 'calibrated' && Boolean(r.calibration)),
    [panelRuns],
  );

  const handleExportPdf = () => {
    window.print();
  };

  const handleExportLongImage = async () => {
    const { renderPortfolioLongImage } = await import('@/utils/portfolioExport');
    const activeSpreads = stationSpreads
      .filter((s) => s.subs.length > 0 || s.station <= 2)
      .map((s) => ({
        station: s.station,
        name: s.name,
        headline: s.headline,
        quotes: s.quotes.slice(0, 3),
        evidenceCount: s.evidenceCount,
      }));

    const latestPred = unsealedPredictions[unsealedPredictions.length - 1];
    const result = renderPortfolioLongImage({
      issueNo: dynamicIssueNo,
      projectTitle: project.title,
      vision: project.vision,
      authorName: user.name,
      trackLabel: trackConfig.label,
      mentorName: resolvedMentorName,
      dateLabel: dynamicDateLabel,
      litStations,
      stations: activeSpreads,
      domainCounts,
      predictionSummary: latestPred?.score
        ? {
            rounds: unsealedPredictions.length,
            latestAccuracy: latestPred.score.accuracy,
            overconfidence: latestPred.score.overconfidence,
            samplePair: latestPred.items[0]
              ? {
                  predicted: latestPred.items[0].claim,
                  actual: latestPred.actual?.[0]?.happened ? '真人实测命中' : '真人实测未发生（推翻假设）',
                }
              : undefined,
          }
        : undefined,
    });
    setLongImageResult(result);

    // 触发浏览器直接下载 1080px 竖版长图 PNG
    const a = document.createElement('a');
    a.href = result.dataUrl;
    a.download = `yuandian-${project.title}-1080px.png`;
    a.click();
  };

  const usedCards = cardUsages
    .map((u) => getCardById(u.card_id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const aiMasteredCount = useMemo(
    () =>
      cardUsages.filter((u) => {
        const card = getCardById(u.card_id);
        return card ? isAiCoreCard(card) : u.domain === 'ai' || u.domain === 'ai_tools' || u.domain === 'vision';
      }).length,
    [cardUsages],
  );
  const bizMasteredCount = Math.max(0, cardUsages.length - aiMasteredCount);
  const totalConfirmedReceipts = useMemo(
    () => stationSpreads.reduce((acc, sp) => acc + sp.verifiedCount, 0),
    [stationSpreads],
  );
  const totalRealEvidence = useMemo(
    () => stationSpreads.reduce((acc, sp) => acc + sp.evidenceCount, 0),
    [stationSpreads],
  );
  const learningProgress = useMemo(() => loadLearningProgress(project.id), [project.id]);
  const boxBreaker = learningProgress;
  const buildVersionsCount = useMemo(() => {
    const localCount = loadLocalBuildVersions(project.id).length;
    return Math.max(builds.length, localCount);
  }, [builds.length, project.id]);

  // D12: 5 级可观察能力成长镜子（L1–L5，去百分制焦虑）
  const growthDimensions = useMemo<ObservableDimensionScore[]>(() => {
    const clampLvl = (n: number): 1 | 2 | 3 | 4 | 5 =>
      Math.max(1, Math.min(5, Math.round(n))) as 1 | 2 | 3 | 4 | 5;
    return [
      {
        id: 'discovery',
        labelZh: '问题发现与真人访谈',
        labelEn: 'Discovery & Interviews',
        level: clampLvl(1 + Math.min(2, totalRealEvidence) + (totalConfirmedReceipts > 0 ? 1 : 0) + (totalConfirmedReceipts >= 3 ? 1 : 0)),
        evidenceNoteZh: `已记录 ${totalRealEvidence} 条真人证据，其中 ${totalConfirmedReceipts} 条获 72h 扫码核验回执`,
        evidenceNoteEn: `${totalRealEvidence} real evidence items (${totalConfirmedReceipts} verified via 72h QR receipts)`,
      },
      {
        id: 'ai_principles',
        labelZh: 'AI 原理与破黑盒',
        labelEn: 'AI Principles & X-Ray',
        level: clampLvl(1 + Math.min(2, Math.ceil(boxBreaker.labsVisited.length / 2)) + Math.min(2, boxBreaker.solvedIds.length)),
        evidenceNoteZh: `已探索 ${boxBreaker.labsVisited.length}/4 座原理实验室，破解 ${boxBreaker.solvedIds.length} 道改变量挑战`,
        evidenceNoteEn: `${boxBreaker.labsVisited.length}/4 principle labs explored · ${boxBreaker.solvedIds.length} code prediction challenge(s) solved`,
      },
      {
        id: 'build_debug',
        labelZh: '安全造物与故障排障',
        labelEn: 'Safe Build & Debugging',
        level: clampLvl(1 + Math.min(2, buildVersionsCount) + Math.min(2, Math.ceil(boxBreaker.clearedRangeIds.length / 3))),
        evidenceNoteZh: `已迭代安全原型 v${buildVersionsCount}，通关 ${boxBreaker.clearedRangeIds.length} 座 AI 故障靶场`,
        evidenceNoteEn: `Prototype at v${buildVersionsCount} · ${boxBreaker.clearedRangeIds.length} fault range(s) cleared`,
      },
      {
        id: 'biz_validation',
        labelZh: '商业验证与止损校准',
        labelEn: 'Validation & Stop-Loss',
        level: clampLvl(1 + Math.min(2, unsealedPredictions.length + calibratedPanelRuns.length) + (litStations.includes(5) ? 2 : 0)),
        evidenceNoteZh: `已完成 ${unsealedPredictions.length + calibratedPanelRuns.length} 轮先预测后实测对撞校准`,
        evidenceNoteEn: `${unsealedPredictions.length + calibratedPanelRuns.length} forecast-vs-field calibration round(s) completed`,
      },
      {
        id: 'reflection',
        labelZh: '复盘表达与持续推进',
        labelEn: 'Reflection & Storytelling',
        level: clampLvl(1 + Math.min(2, boxBreaker.reflections.length) + Math.min(2, Math.floor(litStations.length / 2))),
        evidenceNoteZh: `已记录 ${boxBreaker.reflections.length} 张三问复盘卡，点亮 ${litStations.length}/6 个站点`,
        evidenceNoteEn: `${boxBreaker.reflections.length} review card(s) logged · ${litStations.length}/6 stations active`,
      },
    ];
  }, [
    totalRealEvidence,
    totalConfirmedReceipts,
    boxBreaker.labsVisited.length,
    boxBreaker.solvedIds.length,
    boxBreaker.clearedRangeIds.length,
    boxBreaker.reflections.length,
    buildVersionsCount,
    unsealedPredictions.length,
    calibratedPanelRuns.length,
    litStations,
  ]);

  const handleGenerateShareLink = async () => {
    const compact = {
      v: 1,
      issueNo: dynamicIssueNo,
      dateLabel: dynamicDateLabel,
      mentorName: resolvedMentorName,
      authorName: user.name,
      track: user.track,
      projectTitle: project.title,
      vision: project.vision,
      litStations,
      aiMasteredCount,
      bizMasteredCount,
      labsVisited: boxBreaker.labsVisited.length,
      solvedCount: boxBreaker.solvedIds.length,
      buildVersionsCount,
      totalConfirmedReceipts,
      totalRealEvidence,
      clearedRanges: boxBreaker.clearedRangeIds.length,
      spreads: stationSpreads.slice(0, 6).map((s) => ({
        station: s.station,
        name: s.name,
        headline: s.headline.slice(0, 120),
        evidenceCount: s.evidenceCount,
        verifiedCount: s.verifiedCount,
        quotes: s.quotes.slice(0, 2),
      })),
    };
    const encoded = encodePortfolioSharePayload(compact);
    const link = `${window.location.origin}/?share_portfolio=${encoded}`;
    setShareUrl(link);
    try {
      await navigator.clipboard.writeText(link);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2600);
    } catch {
      setShareCopied(false);
    }
  };

  const aiScoreWeight = aiMasteredCount + boxBreaker.labsVisited.length + boxBreaker.solvedIds.length + buildVersionsCount;
  const bizScoreWeight = bizMasteredCount + totalConfirmedReceipts + unsealedPredictions.length + calibratedPanelRuns.length;
  const balanceTotal = aiScoreWeight + bizScoreWeight;
  const aiSharePct = balanceTotal > 0 ? Math.round((aiScoreWeight / balanceTotal) * 100) : 50;
  const bizSharePct = 100 - aiSharePct;

  return (
    <div className="portfolio-page" data-testid="portfolio-page">
      {/* 顶部工具条（打印自动隐藏） */}
      <div
        className="no-print"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <span className="chip">
            {isAdult || isEn
              ? tr('瑞士网格报告风 · Project Portfolio 项目报告', 'Swiss Grid Report · Project Portfolio')
              : '瑞士网格编辑风 · 个人创刊号'}
          </span>
          <h1 className="h1" style={{ marginTop: 6 }}>
            {project.title} · {isAdult || isEn ? tr('项目报告', 'Project Portfolio') : '作品集'}
          </h1>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {!readOnlyShare && (
            <button
              type="button"
              className="btn btn-outline"
              onClick={handleGenerateShareLink}
              data-testid="portfolio-share-link-btn"
            >
              <IconExternal size={17} />
              {shareCopied
                ? tr('已复制只读分享链接', 'Read-Only Link Copied')
                : tr('生成只读分享链接', 'Generate Read-Only Share Link')}
            </button>
          )}
          <button
            type="button"
            className="btn btn-outline"
            onClick={handleExportLongImage}
            data-testid="export-long-image-btn"
          >
            <IconImage size={18} />
            {tr('生成 1080px 竖版长图', 'Export 1080px PNG')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleExportPdf}
            data-testid="export-pdf-btn"
          >
            <IconDoc size={18} />
            {tr('导出 A4 PDF', 'Export A4 PDF')}
          </button>
        </div>
      </div>

      {readOnlyShare && (
        <div className="chip chip-evidence no-print" data-testid="portfolio-readonly-banner">
          <IconShieldCheck size={14} />
          {tr('只读分享视图（免登录查看）', 'Read-Only Shared View (No Login Required)')}
        </div>
      )}

      {shareUrl && (
        <section className="section-card no-print" data-testid="portfolio-share-box">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong className="small">
              <IconCheck size={14} />{' '}
              {tr('只读分享链接已生成（导师、家长或合作方免登录即可直接查看）：', 'Read-only share link ready (viewable without login):')}
            </strong>
            <a href={shareUrl} target="_blank" rel="noreferrer" className="btn btn-outline btn-sm">
              {tr('新窗口预览', 'Open Preview')}
            </a>
          </div>
          <input
            type="text"
            className="field-input xs num"
            value={shareUrl}
            readOnly
            data-testid="portfolio-share-url-input"
          />
        </section>
      )}

      {/* 1080px 长图即时预览确认条（供家长保存及自动化精确核验尺寸） */}
      {longImageResult && (
        <section className="section-card no-print" data-testid="long-image-preview-box">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <strong>
              已生成竖版长图 PNG（<span className="num">{longImageResult.width} × {longImageResult.height} px</span>）
            </strong>
            <a
              href={longImageResult.dataUrl}
              download={`yuandian-${project.title}-1080px.png`}
              className="btn btn-outline btn-sm"
            >
              重新下载 PNG
            </a>
          </div>
          <img
            src={longImageResult.dataUrl}
            alt="1080px 竖版长图预览"
            data-testid="long-image-img"
            style={{
              width: '100%',
              maxWidth: 360,
              height: 'auto',
              border: '1px solid var(--rule)',
              borderRadius: 'var(--r-sm)',
            }}
          />
        </section>
      )}

      {/* D11：ArkheCamp 双核能力总账本（AI 核心 × 商业实证核心 1:1 对称展示） */}
      <section className="portfolio-dual-core-ledger" data-testid="portfolio-dual-core-ledger">
        <div className="portfolio-ledger-head">
          <div>
            <span className="chip">ArkheCamp 双核能力总账本 · 1:1 对称成长</span>
            <h2 className="h2" style={{ marginTop: 6 }}>
              AI 原理·Vibe Coding·前沿视野 × 商业基础逻辑·真人市场实证
            </h2>
          </div>
          <span className="chip num" data-testid="portfolio-dual-core-balance">
            双核均衡度：AI {aiSharePct}% · 商业 {bizSharePct}%
          </span>
        </div>

        <div className="portfolio-ledger-grid">
          <div className="portfolio-ledger-col is-ai" data-testid="portfolio-ledger-ai">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="chip chip-ai-core">
                <IconCpu size={13} /> 核心一 · AI 原理与 Vibe Coding
              </span>
              {boxBreaker.solvedIds.length > 0 && (
                <span className="chip chip-evidence">
                  <IconSpark size={13} /> 破盒架构师勋章 ×{boxBreaker.solvedIds.length}
                </span>
              )}
            </div>
            <div className="portfolio-ledger-metrics">
              <div className="portfolio-metric-tile">
                <span className="xs muted">已验 AI 核心卡</span>
                <strong className="h2 num">{aiMasteredCount}</strong>
              </div>
              <div className="portfolio-metric-tile">
                <span className="xs muted">探索原理实验室</span>
                <strong className="h2 num">{boxBreaker.labsVisited.length} / 4</strong>
              </div>
              <div className="portfolio-metric-tile">
                <span className="xs muted">安全造物版本</span>
                <strong className="h2 num">v{buildVersionsCount}</strong>
              </div>
            </div>
          </div>

          <div className="portfolio-ledger-col is-biz" data-testid="portfolio-ledger-biz">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="chip chip-biz-core">
                <IconShieldCheck size={13} /> 核心二 · 商业基础逻辑与真人实证
              </span>
              {calibratedPanelRuns.length > 0 && (
                <span className="chip chip-evidence">现实破壁者校准 ×{calibratedPanelRuns.length}</span>
              )}
            </div>
            <div className="portfolio-ledger-metrics">
              <div className="portfolio-metric-tile">
                <span className="xs muted">已验商业核心卡</span>
                <strong className="h2 num">{bizMasteredCount}</strong>
              </div>
              <div className="portfolio-metric-tile">
                <span className="xs muted">72h 真人核验回执</span>
                <strong className="h2 num">
                  {totalConfirmedReceipts} / {totalRealEvidence}
                </strong>
              </div>
              <div className="portfolio-metric-tile">
                <span className="xs muted">实测校准轮次</span>
                <strong className="h2 num">{unsealedPredictions.length + calibratedPanelRuns.length}</strong>
              </div>
            </div>
          </div>
        </div>

        <div className="portfolio-balance-bar" aria-label="双核均衡进度条">
          <div className="portfolio-balance-ai" style={{ width: `${aiSharePct}%` }} />
          <div className="portfolio-balance-biz" style={{ width: `${bizSharePct}%` }} />
        </div>
      </section>

      {/* D12：5 级可观察能力成长镜子（L1–L5，去百分制焦虑） */}
      <GrowthMirrorCard
        dimensions={growthDimensions}
        title={
          isAdult
            ? tr('项目能力成长镜子（L1–L5 可观察行为）', 'Capability Growth Mirror (L1–L5 Observable Levels)')
            : tr('5 级可观察能力成长镜子（L1–L5）', '5-Level Observable Growth Mirror (L1–L5)')
        }
      />

      {/* 创刊号 / Project Portfolio 封面 */}
      <article className="issue-cover" aria-label={tr('个人作品集封面', 'Project Portfolio Cover')}>
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            paddingBottom: 12,
            borderBottom: '1px solid var(--rule)',
            fontSize: 'var(--fs-xs)',
            letterSpacing: 'var(--ls-label)',
            color: 'var(--ink-2)',
          }}
        >
          <span>
            {isAdult || isEn
              ? tr('ARKHECAMP · 项目报告 ', 'ARKHECAMP · PROJECT PORTFOLIO ')
              : '源点少年 · 创刊号 '}
            <span className="num" data-testid="portfolio-issue-no">{dynamicIssueNo}</span>
          </span>
          <span className="num">ARKHECAMP {dynamicIssueNo.toUpperCase()}</span>
        </header>

        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 18, padding: '24px 0' }}>
          <div className="xs muted">
            {tr('PROJECT ARCHIVE · 六站实证全记录', 'PROJECT ARCHIVE · 6-STATION EVIDENCE RECORD')}
          </div>
          <h2 className="issue-title">{project.title}</h2>
          <p className="h2 quote-serif" style={{ fontWeight: 400, lineHeight: 1.55 }}>
            “{project.vision}”
          </p>
        </div>

        <footer
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 12,
            paddingTop: 12,
            borderTop: '2px solid var(--ink)',
            fontSize: 'var(--fs-xs)',
          }}
        >
          <div>
            <span className="muted">{tr('主创', 'Author')}</span>
            <div>
              <strong>{user.name}</strong>
            </div>
          </div>
          <div>
            <span className="muted">{tr('模式与导师', 'Mode & Mentor')}</span>
            <div>
              <strong data-testid="portfolio-mentor-meta">
                {trackConfig.label} · {resolvedMentorName}
              </strong>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span className="muted">{tr('刊期', 'Date')}</span>
            <div className="num">
              <strong data-testid="portfolio-date-label">{dynamicDateLabel}</strong>
            </div>
          </div>
        </footer>
      </article>

      {/* D12: 15 分钟三问复盘记录自动归档 */}
      {boxBreaker.reflections.length > 0 && (
        <section className="section-card" data-testid="portfolio-reflections-section">
          <h3 className="h2">{tr('15 分钟三问复盘归档', '15-Minute Three-Question Review Log')}</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 10 }}>
            {boxBreaker.reflections.slice(0, 6).map((ref) => (
              <div key={ref.id} style={{ padding: 10, borderRadius: 'var(--r-sm)', background: 'var(--paper)', border: '1px solid var(--rule)' }} className="xs">
                <div className="muted num">
                  {ref.created_at} · {tr(`第 0${ref.station} 站`, `Station 0${ref.station}`)}
                </div>
                {ref.missed && <p style={{ marginTop: 4 }}><strong>{tr('哪没做到：', 'Fell short: ')}</strong>{ref.missed}</p>}
                {ref.why && <p style={{ marginTop: 2 }}><strong>{tr('为什么：', 'Why: ')}</strong>{ref.why}</p>}
                {ref.next_step && <p style={{ marginTop: 2 }}><strong>{tr('下一步：', 'Next step: ')}</strong>{ref.next_step}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 六站跨页：版本演进时间线 + 宋体原话墙 + 导师批注 */}
      {stationSpreads.map((sp) => (
        <section key={sp.station} className="issue-spread">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="spread-station-num">{String(sp.station).padStart(2, '0')}</div>
            <h3 className="h2">{sp.name}</h3>
            <span className="chip chip-evidence">真人证据 {sp.evidenceCount} 条</span>
            {sp.verifiedCount > 0 && (
              <span className="chip chip-evidence">真人回执已核验 {sp.verifiedCount} 条</span>
            )}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
            <p className="small">{sp.headline}</p>

            {/* Module B：创刊号可点开证据溯源 chip（直观区分“实证”与“想法”） */}
            {sp.evidenceList.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} data-testid={`portfolio-evidence-chips-s${sp.station}`}>
                {sp.evidenceList.map((ev) => (
                  <EvidenceReceiptBadge key={ev.id} evidence={ev} showUnverifiedHint />
                ))}
              </div>
            )}

            {/* 版本演进时间线 */}
            {sp.subs.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div className="xs muted">版本演进时间线</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  {sp.subs.map((sub) => (
                    <div
                      key={sub.id}
                      style={{
                        border: '1px solid var(--rule)',
                        borderRadius: 'var(--r-sm)',
                        padding: '8px 12px',
                        background: 'var(--paper)',
                        minWidth: 160,
                        flex: '1 1 180px',
                      }}
                    >
                      <div className="small num" style={{ fontWeight: 700 }}>
                        v{sub.version} · {sub.submitted_at || '草稿'}
                      </div>
                      <div className="xs muted" style={{ marginTop: 2 }}>
                        {sub.change_summary || '版本记录'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 精选真人原话墙（宋体） */}
            {sp.quotes.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="xs muted">精选真人原话</div>
                <div className="quote-wall-grid">
                  {sp.quotes.slice(0, 4).map((q, idx) => (
                    <div key={idx} className="quote-block">
                      <span className="xs muted">{q.speaker}</span>
                      <span className="quote-text">“{q.text}”</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 真人导师批注 */}
            {sp.latest && sp.latest.feedbacks.length > 0 && (
              <div
                style={{
                  background: 'var(--paper-2)',
                  borderRadius: 'var(--r-sm)',
                  padding: 12,
                }}
              >
                <div className="xs muted">
                  真人导师批注 · {sp.latest.feedbacks[0].author_name}
                </div>
                <p className="small" style={{ marginTop: 4 }}>
                  {sp.latest.feedbacks[0].body}
                </p>
              </div>
            )}
          </div>
        </section>
      ))}

      {/* Module C.6：瑞士网格跨页「我以为的 vs 真实的」+ 预言准确度成长折线 */}
      <section className="issue-spread" data-testid="portfolio-prediction-spread">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="xs muted">CALIBRATION SPREAD</div>
          <h3 className="h2">我以为的 vs 真实的</h3>
          <p className="xs muted">
            先预测并封存，再用真人实测开封对账，记录少年判断力如何被真实世界校准。
          </p>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          {unsealedPredictions.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {unsealedPredictions.map((pred) => (
                <div key={pred.id} className="section-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <strong className="small">实测对象：{pred.twin_label}</strong>
                    <span className="chip chip-evidence num">
                      本轮预言准确度 {pred.score?.accuracy ?? 0}%
                    </span>
                  </div>
                  <div className="prediction-compare-grid">
                    {pred.items.map((it) => {
                      const act = pred.actual?.find((a) => a.item_id === it.id);
                      const isQuote = it.type === 'quote_guess';
                      const isHit =
                        it.type === 'want'
                          ? Math.abs((it.predicted_want ?? 3) - (act?.actual_want ?? 3)) <= 1
                          : it.type === 'pay'
                            ? Boolean(act?.happened) === Boolean(it.predicted_pay)
                            : Boolean(act?.happened);
                      return (
                        <div key={it.id} className="prediction-compare-row">
                          <div className="xs">
                            <span className="muted">我以为：</span>
                            {it.claim}
                          </div>
                          <div className="xs">
                            <span className="muted">真实的：</span>
                            {isQuote ? (
                              <span className="quote-serif">“{act?.actual_quote || '（未记录）'}”</span>
                            ) : it.type === 'want' ? (
                              <span className="num">{act?.actual_want}/5 分</span>
                            ) : (
                              <span>{act?.happened ? '发生了 / 愿意' : '没发生 / 不愿意'}</span>
                            )}
                          </div>
                          <span className={`chip ${isQuote ? '' : isHit ? 'chip-evidence' : 'chip-caution'}`}>
                            {isQuote ? (act?.quote_hit ? '反思·猜中' : '反思对照') : isHit ? '命中' : '落空'}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="section-card">
              <p className="small muted">
                在工作台「分身校准」页签完成首轮先预测后实测后，这里将自动呈现“我以为的 vs 真实的”对照栏。
              </p>
            </div>
          )}

          <CalibrationCurveSvg predictions={predictions} />

          {/* Module C.5：若存在已校准的多消费者试卖沙盘记录，同步呈现真人对撞校准摘要卡 */}
          {calibratedPanelRuns.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {calibratedPanelRuns.map((run) => (
                <div
                  key={run.id}
                  className="section-card sandbox-calibrated-card"
                  data-testid="portfolio-sandbox-calibration-card"
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <strong className="small">
                      {trackConfig.consumerSandbox.portfolioCardTitlePrefix}（第 {String(run.station).padStart(2, '0')} 站）
                    </strong>
                    <span className="chip chip-caution">AI 预测不计入量规证据</span>
                  </div>

                  {run.calibration?.reality_breaker_unlocked && (
                    <div className="reality-breaker-badge" data-testid="portfolio-reality-breaker-badge">
                      <IconShieldCheck size={17} />
                      <span>
                        {run.calibration.badge_label || '现实破壁者 · 用真人实测校准了 AI 预测'}
                      </span>
                    </div>
                  )}

                  {run.calibration && (
                    <CalibrationThreeBars
                      kidTryRate={run.kid_predicted_try_rate}
                      simTryRate={run.summary.simulated_try_rate}
                      realTryRate={run.calibration.real_try_rate}
                      kidPayRate={run.kid_predicted_pay_rate}
                      simPayRate={run.summary.simulated_pay_rate}
                      realPayRate={run.calibration.real_pay_rate}
                      showPayMetric={trackConfig.consumerSandbox.showPayRateInput}
                      title={trackConfig.consumerSandbox.threeBarsTitle}
                      subtitle={trackConfig.consumerSandbox.threeBarsSubtitle}
                      aiLabel={trackConfig.consumerSandbox.threeBarsAiLabel}
                      realLabel={trackConfig.consumerSandbox.threeBarsRealLabel}
                    />
                  )}

                  {run.real_rejection_quotes && run.real_rejection_quotes.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div className="xs muted">线下真人实测吐槽原话（宋体 · 真实声音）</div>
                      {run.real_rejection_quotes.map((q, idx) => (
                        <div key={idx} className="quote-block">
                          <span className="quote-text quote-serif" data-testid="portfolio-real-rejection-quote">
                            “{q}”
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="xs muted">
                    方案摘要：{run.offer_summary}（实测 {run.real_tested_count ?? 0} 人，试用 {run.real_try_count ?? 0} 人，付费 {run.real_pay_count ?? 0} 人）
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 尾页：九大知识域能力雷达 + 用到的知识卡 + 导师寄语 */}
      <section className="issue-spread">
        <div>
          <div className="xs muted">COMPETENCY RADAR</div>
          <h3 className="h2" style={{ marginTop: 4 }}>
            九大知识域能力雷达
          </h3>
          <p className="xs muted" style={{ marginTop: 6 }}>
            根据孩子在真实作品中动手并“验一验”的知识卡自动生成。
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 18, alignItems: 'center' }}>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <RadarChart domainCounts={domainCounts} size={300} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="xs muted">本作实践过的知识卡（{usedCards.length} 张）</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {usedCards.map((c) => (
                <span key={c.id} className="chip">
                  {DOMAIN_LABELS[c.domain]} · {c.title}
                </span>
              ))}
            </div>
            <div style={{ background: 'var(--paper)', padding: 12, borderRadius: 'var(--r-sm)', border: '1px solid var(--rule)' }}>
              <div className="xs muted">真人导师寄语 · 周老师</div>
              <p className="small" style={{ marginTop: 4 }}>
                能用真实访谈推翻自己的第一假设，是创业者最珍贵的习惯。期待你的下一轮原型实验！
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
