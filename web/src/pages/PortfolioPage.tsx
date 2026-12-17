import React, { useMemo, useState } from 'react';
import type { Domain } from '@contracts/tutor-api';
import type { TrackConfig } from '@/config/tracks';
import { DOMAIN_LABELS, getCardById } from '@/data/contentRegistry';
import type {
  CardUsageRecord,
  PanelRunRecord,
  PredictionRecord,
  ProjectRecord,
  StationProgress,
  SubmissionRecord,
  UserAccount,
} from '@/types/domain';
import type { LongImageExportResult } from '@/utils/portfolioExport';
import { IconCpu, IconDoc, IconImage, IconShieldCheck, IconSpark } from '@/components/Icons';
import { EvidenceReceiptBadge } from '@/components/EvidenceReceiptBadge';
import { CalibrationCurveSvg } from '@/components/CalibrationCurveSvg';
import { CalibrationThreeBars } from '@/components/CalibrationThreeBars';
import { RadarChart } from '@/components/RadarChart';
import { loadLocalBuildVersions } from '@/services/d6Api';
import { isAiCoreCard, loadBoxBreakerProgress } from '@/utils/dualCore';

export interface PortfolioPageProps {
  user: UserAccount;
  project: ProjectRecord;
  trackConfig: TrackConfig;
  progressList: StationProgress[];
  submissions: SubmissionRecord[];
  cardUsages: CardUsageRecord[];
  predictions?: PredictionRecord[];
  panelRuns?: PanelRunRecord[];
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
}) => {
  const [longImageResult, setLongImageResult] = useState<LongImageExportResult | null>(null);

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
      issueNo: 'No.01',
      projectTitle: project.title,
      vision: project.vision,
      authorName: user.name,
      trackLabel: trackConfig.label,
      mentorName: '周老师',
      dateLabel: '2026.12',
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
  const boxBreaker = useMemo(() => loadBoxBreakerProgress(project.id), [project.id]);
  const buildVersionsCount = useMemo(() => loadLocalBuildVersions(project.id).length, [project.id]);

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
          <span className="chip">瑞士网格编辑风 · 个人创刊号</span>
          <h1 className="h1" style={{ marginTop: 6 }}>
            {project.title} · 作品集
          </h1>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-outline"
            onClick={handleExportLongImage}
            data-testid="export-long-image-btn"
          >
            <IconImage size={18} />
            生成 1080px 竖版长图
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleExportPdf}
            data-testid="export-pdf-btn"
          >
            <IconDoc size={18} />
            导出 A4 PDF
          </button>
        </div>
      </div>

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

      {/* 创刊号封面（A4 比例，左边缘唯一强调色竖条，无装饰插画） */}
      <article className="issue-cover" aria-label="个人创刊号封面">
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
            源点少年 · 创刊号 <span className="num">No.01</span>
          </span>
          <span className="num">YUANDIAN ISSUE 01</span>
        </header>

        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 18, padding: '24px 0' }}>
          <div className="xs muted">PROJECT ARCHIVE · 六站全记录</div>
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
            <span className="muted">主创</span>
            <div>
              <strong>{user.name}</strong>
            </div>
          </div>
          <div>
            <span className="muted">档位与真人导师</span>
            <div>
              <strong>{trackConfig.label} · 周老师</strong>
            </div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span className="muted">刊期</span>
            <div className="num">
              <strong>2026.12</strong>
            </div>
          </div>
        </footer>
      </article>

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
