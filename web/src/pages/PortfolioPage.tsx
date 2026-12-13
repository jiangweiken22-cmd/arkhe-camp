import React, { useMemo, useState } from 'react';
import type { Domain } from '@contracts/tutor-api';
import type { TrackConfig } from '@/config/tracks';
import { ALL_CARDS, DOMAIN_LABELS } from '@/data/contentRegistry';
import type {
  CardUsageRecord,
  ProjectRecord,
  StationProgress,
  SubmissionRecord,
  UserAccount,
} from '@/types/domain';
import {
  renderPortfolioLongImage,
  type LongImageExportResult,
} from '@/utils/portfolioExport';
import { IconDoc, IconImage } from '@/components/Icons';
import { RadarChart } from '@/components/RadarChart';

export interface PortfolioPageProps {
  user: UserAccount;
  project: ProjectRecord;
  trackConfig: TrackConfig;
  progressList: StationProgress[];
  submissions: SubmissionRecord[];
  cardUsages: CardUsageRecord[];
}

export const PortfolioPage: React.FC<PortfolioPageProps> = ({
  user,
  project,
  trackConfig,
  progressList,
  submissions,
  cardUsages,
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
        evidenceCount: latest?.evidence.length ?? 0,
      };
    });
  }, [submissions, trackConfig.stations]);

  const handleExportPdf = () => {
    window.print();
  };

  const handleExportLongImage = () => {
    const activeSpreads = stationSpreads
      .filter((s) => s.subs.length > 0 || s.station <= 2)
      .map((s) => ({
        station: s.station,
        name: s.name,
        headline: s.headline,
        quotes: s.quotes.slice(0, 3),
        evidenceCount: s.evidenceCount,
      }));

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
    });
    setLongImageResult(result);

    // 触发浏览器直接下载 1080px 竖版长图 PNG
    const a = document.createElement('a');
    a.href = result.dataUrl;
    a.download = `yuandian-${project.title}-1080px.png`;
    a.click();
  };

  const usedCards = cardUsages
    .map((u) => ALL_CARDS.find((c) => c.id === u.card_id))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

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
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
            <p className="small">{sp.headline}</p>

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
