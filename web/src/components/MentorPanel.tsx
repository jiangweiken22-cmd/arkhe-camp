import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { CARD_CITATION_PATTERN, type StationNumber } from '@contracts/tutor-api';
import type { TrackConfig } from '@/config/tracks';
import { useI18n } from '@/i18n';
import { streamExplain } from '@/services/tutorApi';
import { redactPiiText, scanPiiText } from '@/utils/piiScanner';
import { PiiGuardBanner } from '@/components/PiiGuardBanner';
import type {
  BuildBenchZone,
  DualCoreFilterMode,
  ExplainMessage,
  ExplainRetrievedAnchor,
  KnowledgeCardData,
  PredictionRecord,
  RealPersonTwin,
  SubmissionRecord,
} from '@/types/domain';
import { isAiCoreCard } from '@/utils/dualCore';
import {
  IconBook,
  IconBrandMark,
  IconCard,
  IconChat,
  IconChevronDown,
  IconClose,
  IconHand,
  IconSend,
  IconStage,
  IconUserTwin,
} from '@/components/Icons';
import { KnowledgeCard } from '@/components/KnowledgeCard';
import { WarmPaperSkeleton } from '@/components/WarmPaperSkeleton';

const PracticeField = lazy(() =>
  import('@/components/PracticeField').then((m) => ({ default: m.PracticeField })),
);
const TwinCalibrationPanel = lazy(() =>
  import('@/components/TwinCalibrationPanel').then((m) => ({ default: m.TwinCalibrationPanel })),
);

export type MentorTab = 'explain' | 'roleplay' | 'twin' | 'cards';

export interface MentorPanelProps {
  projectId: string;
  station: StationNumber;
  submissionId?: string;
  explainSessionId?: string;
  trackConfig: TrackConfig;
  cards: KnowledgeCardData[];
  verifiedCardIds: Set<string>;
  messages: ExplainMessage[];
  hintLevel: 0 | 1 | 2 | 3;
  showProactiveHint: boolean;
  handRaised: boolean;
  activeTab: MentorTab;
  projectSubmissions?: SubmissionRecord[];
  twins?: RealPersonTwin[];
  predictions?: PredictionRecord[];
  onTwinCreated?: (twin: RealPersonTwin) => void;
  onTwinUpdated?: (twin: RealPersonTwin) => void;
  onPredictionSaved?: (pred: PredictionRecord) => void;
  onChangeTab: (tab: MentorTab) => void;
  onExplainSessionId?: (sessionId: string) => void;
  onAppendMessage: (msg: ExplainMessage) => void;
  onUpdateMessageText: (
    msgId: string,
    text: string,
    cardIds?: string[],
    retrievedAnchors?: ExplainRetrievedAnchor[],
  ) => void;
  onHintLevelChange: (level: 0 | 1 | 2 | 3) => void;
  onGoDoIt: (sectionId: string | undefined, card: KnowledgeCardData) => void;
  onOpenBuildBench?: (zone: BuildBenchZone, card: KnowledgeCardData) => void;
  onOpenConsumerSandbox?: () => void;
  onToggleVerifyCard: (card: KnowledgeCardData) => void;
  onRaiseHand: (note: string) => void;
  prefillQuestion?: string | null;
  onPrefillConsumed?: () => void;
  externalFocusCardId?: string | null;
  onExternalFocusCardConsumed?: () => void;
}

export const MentorPanel: React.FC<MentorPanelProps> = ({
  projectId,
  station,
  submissionId,
  explainSessionId,
  trackConfig,
  cards,
  verifiedCardIds,
  messages,
  hintLevel,
  showProactiveHint,
  handRaised,
  activeTab,
  projectSubmissions = [],
  twins = [],
  predictions = [],
  onTwinCreated,
  onTwinUpdated,
  onPredictionSaved,
  onChangeTab,
  onExplainSessionId,
  onAppendMessage,
  onUpdateMessageText,
  onHintLevelChange,
  onGoDoIt,
  onOpenBuildBench,
  onOpenConsumerSandbox,
  onToggleVerifyCard,
  onRaiseHand,
  prefillQuestion = null,
  onPrefillConsumed,
  externalFocusCardId = null,
  onExternalFocusCardConsumed,
}) => {
  const { tr, locale, isEn } = useI18n();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);
  const [focusedCardId, setFocusedCardId] = useState<string | null>(null);
  const [cardsCoreFilter, setCardsCoreFilter] = useState<DualCoreFilterMode>('all');
  const [expandedAnchorsByMsg, setExpandedAnchorsByMsg] = useState<Record<string, boolean>>({});
  const [raiseModalOpen, setRaiseModalOpen] = useState(false);
  const [raiseNote, setRaiseNote] = useState('');

  useEffect(() => {
    if (externalFocusCardId) {
      setFocusedCardId(externalFocusCardId);
      setCardsCoreFilter('all');
      onChangeTab('cards');
      setDrawerOpen(true);
      onExternalFocusCardConsumed?.();
    }
  }, [externalFocusCardId, onChangeTab, onExternalFocusCardConsumed]);

  useEffect(() => {
    if (prefillQuestion && prefillQuestion.trim()) {
      setInput(prefillQuestion);
      onChangeTab('explain');
      setDrawerOpen(true);
      onPrefillConsumed?.();
    }
  }, [prefillQuestion, onChangeTab, onPrefillConsumed]);

  const inputPiiFindings = useMemo(() => scanPiiText(input), [input]);

  const anchorsCfg = trackConfig.mentorAnchors;
  const stationCfg =
    trackConfig.stations.find((s) => s.station === station) ?? trackConfig.stations[1];
  const roleId = stationCfg.role_ids[0] ?? 'role-s2-polite-user';

  const openCardById = (cardId: string) => {
    setFocusedCardId(cardId);
    onChangeTab('cards');
  };

  const renderMessageWithCardCitations = (text: string) => {
    const parts: React.ReactNode[] = [];
    let lastIndex = 0;
    const regex = new RegExp(CARD_CITATION_PATTERN.source, 'g');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(text.slice(lastIndex, match.index));
      }
      const cid = match[1];
      const card = cards.find((c) => c.id === cid);
      parts.push(
        <button
          key={`${cid}-${match.index}`}
          type="button"
          className="card-cite-btn"
          onClick={() => openCardById(cid)}
          data-testid={`card-cite-btn-${cid}`}
        >
          <IconCard size={13} />
          {card ? (isEn && card.title_en ? card.title_en : card.title) : cid}
        </button>,
      );
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < text.length) {
      parts.push(text.slice(lastIndex));
    }
    return parts;
  };

  const handleSendExplain = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    if (inputPiiFindings.length > 0) {
      setExplainError(
        tr(
          'U4 隐私前置拦截：提问内容包含个人敏感信息，请先点击「一键脱敏」再发给 AI 导师。',
          'U4 Privacy Guard: sensitive personal info detected. Click One-Click Redact before sending to AI Mentor.',
        ),
      );
      return;
    }
    setInput('');
    setExplainError(null);
    setStreaming(true);

    const kidId = `em-k-${Date.now()}`;
    const aiId = `em-a-${Date.now() + 1}`;
    onAppendMessage({
      id: kidId,
      role: 'kid',
      text: trimmed,
      created_at: '刚刚',
    });
    onAppendMessage({
      id: aiId,
      role: 'ai_mentor',
      text: '',
      created_at: '刚刚',
    });

    try {
      let acc = '';
      await streamExplain({
        request: {
          project_id: projectId,
          station,
          session_id: explainSessionId,
          submission_id: submissionId,
          message: trimmed,
        },
        track: trackConfig.track,
        currentHintLevel: hintLevel,
        onSession: (sid) => {
          onExplainSessionId?.(sid);
        },
        onDelta: (chunk) => {
          acc += chunk;
          onUpdateMessageText(aiId, acc);
        },
        onMeta: (meta) => {
          onHintLevelChange(meta.hint_level);
          onUpdateMessageText(aiId, acc, meta.card_ids, meta.retrieved_anchors);
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : '导师服务暂时不可用';
      setExplainError(msg);
      onUpdateMessageText(aiId, `请求失败：${msg}`);
    } finally {
      setStreaming(false);
    }
  };

  const sortedCards = focusedCardId
    ? [...cards].sort((a, b) => (a.id === focusedCardId ? -1 : b.id === focusedCardId ? 1 : 0))
    : cards;

  const aiCardsCount = cards.filter((c) => isAiCoreCard(c)).length;
  const bizCardsCount = cards.length - aiCardsCount;
  const filteredCards = sortedCards.filter((card) => {
    if (cardsCoreFilter === 'ai') return isAiCoreCard(card);
    if (cardsCoreFilter === 'biz') return !isAiCoreCard(card);
    return true;
  });

  const innerContent = (
    <>
      <div className="panel-tabs panel-tabs-4" role="tablist" aria-label="导师面板功能切换">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'explain'}
          className={`panel-tab ${activeTab === 'explain' ? 'is-active' : ''}`}
          onClick={() => onChangeTab('explain')}
          data-testid="mentor-tab-explain"
        >
          <IconChat size={15} />
          {tr('导师', 'Mentor')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'roleplay'}
          className={`panel-tab ${activeTab === 'roleplay' ? 'is-active' : ''}`}
          onClick={() => onChangeTab('roleplay')}
          data-testid="mentor-tab-roleplay"
        >
          <IconStage size={15} />
          {tr('练习场', 'Practice')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'twin'}
          className={`panel-tab ${activeTab === 'twin' ? 'is-active' : ''}`}
          onClick={() => onChangeTab('twin')}
          data-testid="mentor-tab-twin"
        >
          <IconUserTwin size={15} />
          {tr('分身', 'Twins')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'cards'}
          className={`panel-tab ${activeTab === 'cards' ? 'is-active' : ''}`}
          onClick={() => onChangeTab('cards')}
          data-testid="mentor-tab-cards"
        >
          <IconCard size={15} />
          {tr(`卡(${cards.length})`, `Cards(${cards.length})`)}
        </button>
      </div>

      <div className="panel-body">
        {activeTab === 'explain' && (
          <>
            {/* 提示阶梯 L1 -> L2 -> L3 -> 知识卡 */}
            <div>
              <div className="xs muted" style={{ marginBottom: 4 }}>
                苏格拉底提示阶梯（不代写，先追问）
              </div>
              <div className="hint-stepper">
                {['1 方向', '2 方法', '3 例子', '知识卡'].map((lbl, idx) => (
                  <div
                    key={lbl}
                    className={`hint-step ${hintLevel >= idx + 1 ? 'is-reached' : ''}`}
                  >
                    {lbl}
                  </div>
                ))}
              </div>
            </div>

            {/* 卡住分到橙灯时的温和主动提示（无红灯、无警报） */}
            {showProactiveHint && (
              <div className="bubble bubble-proactive" role="note">
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                  <IconBrandMark size={16} />
                  <span>源点导师主动提示</span>
                </div>
                <span>
                  我看你在这一站停了一会儿。要不要先把你最拿不准的 1 个问题发给我，我们一起从第 1 级提示拆开看？
                </span>
              </div>
            )}

            {explainError && (
              <div className="chip chip-caution" role="alert" data-testid="explain-error" style={{ whiteSpace: 'normal' }}>
                {explainError}
              </div>
            )}

            <PiiGuardBanner
              findings={inputPiiFindings}
              testIdPrefix="pii-mentor"
              compact
              onRedact={() => {
                setInput((prev) => redactPiiText(prev, locale));
                setExplainError(null);
              }}
            />

            {/* 对话列表 */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {messages.map((m) => {
                const anchors =
                  m.role === 'ai_mentor' && Array.isArray(m.retrieved_anchors)
                    ? m.retrieved_anchors
                    : [];
                const anchorsExpanded = Boolean(expandedAnchorsByMsg[m.id]);
                return (
                  <div
                    key={m.id}
                    className={
                      m.role === 'kid'
                        ? 'bubble bubble-kid'
                        : m.role === 'human_mentor'
                          ? 'bubble bubble-human'
                          : 'bubble bubble-ai'
                    }
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span className="xs muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {m.role === 'ai_mentor' && <IconBrandMark size={14} />}
                        {m.role === 'human_mentor' ? (
                          <>
                            <strong>{m.author_name || '真人导师'}</strong>
                            <span className="chip" style={{ padding: '0 6px' }}>
                              真人
                            </span>
                          </>
                        ) : m.role === 'ai_mentor' ? (
                          'AI 导师 · 源点'
                        ) : (
                          '我'
                        )}
                      </span>
                      <span className="xs weak num">{m.created_at}</span>
                    </div>
                    <div style={{ whiteSpace: 'pre-line' }}>
                      {m.text ? renderMessageWithCardCitations(m.text) : '正在思考……'}
                    </div>
                    {anchors.length > 0 && (
                      <div className="mentor-anchors-strip" data-testid={`mentor-anchors-${m.id}`}>
                        <button
                          type="button"
                          className={`mentor-anchors-toggle ${anchorsExpanded ? 'is-open' : ''}`}
                          aria-expanded={anchorsExpanded}
                          aria-label={
                            anchorsExpanded
                              ? anchorsCfg.toggleCollapseLabel
                              : anchorsCfg.toggleExpandLabel
                          }
                          onClick={() =>
                            setExpandedAnchorsByMsg((prev) => ({
                              ...prev,
                              [m.id]: !prev[m.id],
                            }))
                          }
                          data-testid={`mentor-anchors-toggle-${m.id}`}
                        >
                          <span className="mentor-anchors-toggle-main">
                            <IconBook size={13} />
                            <span>{anchorsCfg.sectionTitle}</span>
                            <span className="mentor-anchors-count num">
                              {anchors.length} {anchorsCfg.countSuffix}
                            </span>
                          </span>
                          <IconChevronDown size={14} className="mentor-anchors-chevron" />
                        </button>

                        {anchorsExpanded && (
                          <div
                            className="mentor-anchors-body"
                            data-testid={`mentor-anchors-list-${m.id}`}
                          >
                            <p className="xs muted mentor-anchors-hint">{anchorsCfg.helperHint}</p>
                            <ul className="mentor-anchors-list">
                              {anchors.map((anchor, idx) => {
                                const heading = anchor.title || anchor.theory_anchor || anchor.id;
                                const summaryText =
                                  anchor.summary || anchor.plain_summary || anchor.case_example || '';
                                const guidanceText =
                                  anchor.guidance || anchor.socratic_question || '';
                                const citation = anchor.source_citation || anchor.source;
                                const isCase =
                                  anchor.kind === 'case' ||
                                  anchor.pillar === 'youth_venture_cases' ||
                                  anchor.domain === 'youth_venture_cases' ||
                                  Boolean(anchor.case_example && !anchor.theory_anchor);
                                const matchedCard = cards.find((c) => c.id === anchor.id);
                                return (
                                  <li
                                    key={`${anchor.id}-${idx}`}
                                    className="mentor-anchor-item"
                                    data-testid={`mentor-anchor-item-${anchor.id}`}
                                  >
                                    <div className="mentor-anchor-head">
                                      <span className="mentor-anchor-tag">
                                        {isCase
                                          ? anchorsCfg.caseBadgeLabel
                                          : anchorsCfg.theoryBadgeLabel}
                                      </span>
                                      <strong className="mentor-anchor-title">{heading}</strong>
                                      {matchedCard && (
                                        <button
                                          type="button"
                                          className="card-cite-btn"
                                          onClick={() => openCardById(matchedCard.id)}
                                        >
                                          <IconCard size={12} />
                                          查看卡
                                        </button>
                                      )}
                                    </div>
                                    {summaryText && (
                                      <p className="mentor-anchor-summary" data-testid="mentor-anchor-summary">
                                        {summaryText}
                                      </p>
                                    )}
                                    {guidanceText && guidanceText !== summaryText && (
                                      <p className="mentor-anchor-summary xs muted" data-testid="mentor-anchor-guidance">
                                        启发追问：{guidanceText}
                                      </p>
                                    )}
                                    {citation && (
                                      <div className="mentor-anchor-citation" data-testid="mentor-anchor-citation">
                                        <span className="mentor-anchor-source-label">
                                          {anchorsCfg.sourcePrefix}：
                                        </span>
                                        <span>{citation}</span>
                                      </div>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        {activeTab === 'roleplay' && (
          <Suspense fallback={<WarmPaperSkeleton compact label="正在准备练习场陪练舞台…" />}>
            <PracticeField
              projectId={projectId}
              station={station}
              trackConfig={trackConfig}
              roleId={roleId}
              onOpenCard={openCardById}
              onOpenConsumerSandbox={
                onOpenConsumerSandbox
                  ? () => {
                      setDrawerOpen(false);
                      onOpenConsumerSandbox();
                    }
                  : undefined
              }
            />
          </Suspense>
        )}

        {activeTab === 'twin' && (
          <Suspense fallback={<WarmPaperSkeleton compact label="正在加载真人分身与预言校准…" />}>
            <TwinCalibrationPanel
              projectId={projectId}
              station={station}
              trackConfig={trackConfig}
              submissions={projectSubmissions}
              twins={twins}
              predictions={predictions}
              onTwinCreated={(t) => onTwinCreated?.(t)}
              onTwinUpdated={(t) => onTwinUpdated?.(t)}
              onPredictionSaved={(p) => onPredictionSaved?.(p)}
            />
          </Suspense>
        )}

        {activeTab === 'cards' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              className="mentor-cards-core-filter"
              role="group"
              aria-label="按双核筛选知识卡"
              data-testid="mentor-cards-core-filter"
            >
              <button
                type="button"
                className={`core-filter-pill ${cardsCoreFilter === 'all' ? 'is-active' : ''}`}
                onClick={() => setCardsCoreFilter('all')}
                data-testid="cards-filter-all"
              >
                {tr(`全部 (${cards.length})`, `All (${cards.length})`)}
              </button>
              <button
                type="button"
                className={`core-filter-pill is-ai ${cardsCoreFilter === 'ai' ? 'is-active' : ''}`}
                onClick={() => setCardsCoreFilter('ai')}
                data-testid="cards-filter-ai"
              >
                {tr(`AI 与 Vibe 核心 (${aiCardsCount})`, `AI & Vibe Core (${aiCardsCount})`)}
              </button>
              <button
                type="button"
                className={`core-filter-pill is-biz ${cardsCoreFilter === 'biz' ? 'is-active' : ''}`}
                onClick={() => setCardsCoreFilter('biz')}
                data-testid="cards-filter-biz"
              >
                {tr(`商业逻辑核心 (${bizCardsCount})`, `Business Logic Core (${bizCardsCount})`)}
              </button>
            </div>
            {filteredCards.length === 0 ? (
              <div className="section-card xs muted">
                {tr(
                  '本站该分类暂无知识卡，点击「全部」查看本站全部学习卡。',
                  'No cards in this category for this station yet. Click "All" to view all station cards.',
                )}
              </div>
            ) : (
              filteredCards.map((card) => (
                <KnowledgeCard
                  key={card.id}
                  card={card}
                  verifiedByKid={verifiedCardIds.has(card.id)}
                  onGoDoIt={(sectionId, c) => {
                    onGoDoIt(sectionId, c);
                    setDrawerOpen(false);
                  }}
                  onOpenBuildBench={
                    onOpenBuildBench
                      ? (zone, c) => {
                          setDrawerOpen(false);
                          onOpenBuildBench(zone, c);
                        }
                      : undefined
                  }
                  onToggleVerify={onToggleVerifyCard}
                  compact
                />
              ))
            )}
          </div>
        )}
      </div>

      {/* 底部输入区 + 常驻举手按钮 */}
      <div className="panel-footer">
        {activeTab === 'explain' && (
          <form onSubmit={handleSendExplain} style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="field-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={tr('把你的卡点发给源点导师……', 'Ask your AI Mentor about a blocker…')}
              disabled={streaming}
              data-testid="explain-input"
            />
            <button
              type="submit"
              className="btn btn-ink"
              disabled={streaming || !input.trim()}
              aria-label={tr('发送给 AI 导师', 'Send to AI Mentor')}
              data-testid="explain-send-btn"
            >
              <IconSend size={18} />
            </button>
          </form>
        )}

        <button
          type="button"
          className={`btn btn-sm ${handRaised ? 'btn-ink' : 'btn-outline'}`}
          onClick={() => setRaiseModalOpen(true)}
          data-testid="raise-hand-btn"
        >
          <IconHand size={17} />
          {handRaised ? '已举手 · 等待真人导师接手' : trackConfig.copy.raise_hand_button}
        </button>
      </div>

      {raiseModalOpen && (
        <div className="modal-backdrop" onClick={() => setRaiseModalOpen(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <h3 className="h2">举手呼叫真人导师</h3>
            <p className="small muted">
              点击确认后，你当前的作品版本和与 AI 导师的完整对话会同步推送到导师台共享队列。
            </p>
            <textarea
              className="field-textarea"
              value={raiseNote}
              onChange={(e) => setRaiseNote(e.target.value)}
              placeholder="简单说说你卡在哪里（选填）……"
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => setRaiseModalOpen(false)}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn-ink btn-sm"
                onClick={() => {
                  onRaiseHand(raiseNote.trim() || '孩子主动举手求助');
                  setRaiseNote('');
                  setRaiseModalOpen(false);
                }}
              >
                确认举手
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // 由 trackConfig.layout.tutor_presentation 决定渲染形态（右侧固定栏 vs 右下角 64px 浮钮+抽屉）
  if (trackConfig.layout.tutor_presentation === 'floating_avatar_drawer') {
    return (
      <>
        <button
          type="button"
          className="mentor-fab"
          onClick={() => setDrawerOpen(true)}
          aria-label="打开导师助手"
          data-testid="mentor-fab-btn"
        >
          <IconBrandMark size={24} />
          <span>导师</span>
        </button>

        {drawerOpen && (
          <div className="overlay-scrim" onClick={() => setDrawerOpen(false)}>
            <aside
              className="mentor-drawer"
              onClick={(e) => e.stopPropagation()}
              aria-label="导师浮层"
              data-testid="mentor-drawer"
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '10px 14px',
                  borderBottom: '1px solid var(--rule)',
                }}
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                  <IconBrandMark size={18} />
                  <span>源点导师</span>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="关闭导师浮层"
                >
                  <IconClose size={18} />
                </button>
              </div>
              {innerContent}
            </aside>
          </div>
        )}
      </>
    );
  }

  return (
    <aside className="rail-right" aria-label="导师面板" data-testid="mentor-right-panel">
      {innerContent}
    </aside>
  );
};
