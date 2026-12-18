import React, { useEffect, useState } from 'react';
import { useI18n } from '@/i18n';
import { fetchPublicReceipt, submitPublicReceipt } from '@/services/d6Api';
import type { PublicReceiptView } from '@/types/domain';
import { IconCheck, IconMic, IconShieldCheck } from '@/components/Icons';

export interface ReceiptPublicPageProps {
  token: string;
  onExitPreview?: () => void;
}

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

/**
 * Module B §B.5：受访者免登录公开回执页（/receipt/:token）
 * - 顶部一键中/英切换，海外受访者可直接英文扫码提交回执
 * - 极简单屏，不出现工作台导航；手机 390×844 / 375px 零水平溢出
 * - 零 TTS 朗读按钮，仅保留语音转文字输入（ASR）；无麦克风时诚实提示手动输入，绝不塞假原话
 */
export const ReceiptPublicPage: React.FC<ReceiptPublicPageProps> = ({ token, onExitPreview }) => {
  const { locale, isEn, toggleLocale, tr } = useI18n();
  const [loading, setLoading] = useState(true);
  const [receipt, setReceipt] = useState<PublicReceiptView | null>(null);
  const [decision, setDecision] = useState<'confirm' | 'deny' | null>(null);
  const [quote, setQuote] = useState('');
  const [wantScore, setWantScore] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
  const [voiceHint, setVoiceHint] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [justSubmitted, setJustSubmitted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetchPublicReceipt(token)
      .then((data) => {
        if (!cancelled) setReceipt(data);
      })
      .catch((err) => {
        if (!cancelled)
          setErrorMsg(
            err instanceof Error
              ? err.message
              : tr('加载回执信息失败', 'Failed to load interview receipt'),
          );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleVoiceInput = () => {
    setVoiceHint(null);
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (Ctor) {
      try {
        const rec = new Ctor();
        rec.lang = locale;
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        setRecording(true);
        rec.onresult = (ev) => {
          const text = ev.results?.[0]?.[0]?.transcript?.trim();
          if (text) setQuote((prev) => `${prev}${text}`.slice(0, 60));
        };
        rec.onerror = () => {
          setRecording(false);
          setVoiceHint(
            tr(
              '麦克风未授权或不可用，请直接手动输入你的一句真实想法。',
              'Microphone unavailable or denied. Please type your honest feedback below.',
            ),
          );
        };
        rec.onend = () => setRecording(false);
        rec.start();
        return;
      } catch {
        setRecording(false);
      }
    }
    // 无 SpeechRecognition 环境：绝不塞假原话，友好提示手动输入
    setVoiceHint(
      tr(
        '当前浏览器暂不支持语音听写，请直接用键盘输入你的一句真实想法。',
        'Speech input is not supported in this browser. Please type your brief quote directly.',
      ),
    );
  };

  const handleSubmit = async (confirmed: boolean) => {
    if (!receipt || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const updated = await submitPublicReceipt(token, {
        confirmed,
        respondent_quote: confirmed ? quote.trim().slice(0, 60) : '',
        want_score: confirmed ? wantScore : null,
      });
      setReceipt(updated);
      setJustSubmitted(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : tr('提交回执失败', 'Failed to submit receipt'),
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="receipt-public-shell" data-testid="receipt-public-page">
      <div className="receipt-public-card">
        {/* 顶部中英一键切换条（无任何工作台导航） */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <span className="xs muted">
            {tr('ArkheCamp · 真实访谈一次性回执（无需登录）', 'ArkheCamp · One-Time Interview Receipt (No Login Required)')}
          </span>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={toggleLocale}
            data-testid="receipt-locale-toggle-btn"
            style={{ minHeight: 32, padding: '0 10px' }}
          >
            {isEn ? '中文 / EN' : 'EN / 中文'}
          </button>
        </div>

        {loading ? (
          <p className="small muted">
            {tr('正在加载访谈回执确认卡…', 'Loading interview confirmation card…')}
          </p>
        ) : !receipt ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h1 className="h2">{tr('找不到这份回执', 'Receipt Not Found')}</h1>
            <p className="small muted">{errorMsg || tr('链接无效或已失效。', 'This link is invalid or expired.')}</p>
          </div>
        ) : (
          <>
            <header style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 12, borderBottom: '1px solid var(--rule)' }}>
              <h1 className="h1" data-testid="receipt-greeting">
                {tr(
                  `谢谢你帮 ${receipt.kid_name} 做调研`,
                  `Thank you for helping ${receipt.kid_name} with user research`,
                )}
              </h1>
            </header>

            {receipt.status === 'expired' ? (
              <section className="section-card" data-testid="receipt-expired-state">
                <h2 className="h3">
                  {tr('该回执链接已超过 72 小时有效期', 'This receipt link has expired (72-hour window)')}
                </h2>
                <p className="small muted">
                  {tr(
                    `为保证访谈证据的真实时效，每个回执链接仅在 72 小时内有效。如果需要重新确认，请让 ${receipt.kid_name} 重新生成一枚二维码。`,
                    `To keep field research authentic, each one-time receipt expires after 72 hours. Ask ${receipt.kid_name} to generate a fresh QR code if needed.`,
                  )}
                </p>
              </section>
            ) : justSubmitted ? (
              <section className="section-card" data-testid="receipt-thanks-state">
                <div className="chip chip-evidence" style={{ alignSelf: 'flex-start' }}>
                  <IconCheck size={14} />
                  {receipt.status === 'confirmed'
                    ? tr('已收到你的真实回执', 'Your verified receipt has been recorded')
                    : tr('已记录你的反馈', 'Your response has been recorded')}
                </div>
                <h2 className="h2">{tr('非常感谢你抽出这 30 秒！', 'Thank you for sparing 30 seconds!')}</h2>
                <p className="small">
                  {tr(
                    `你的真实反馈已经写进 ${receipt.kid_name} 的项目记录里，帮助创作者分清“自己以为的”和“用户真实的”。`,
                    `Your honest feedback is now logged in ${receipt.kid_name}'s project record, separating assumptions from real customer truth.`,
                  )}
                </p>
                <div style={{ padding: 12, borderRadius: 'var(--r-sm)', background: 'var(--paper)', border: '1px solid var(--rule)' }}>
                  <div className="xs muted">
                    {tr(`项目一句话介绍 · ${receipt.project_title}`, `Project Summary · ${receipt.project_title}`)}
                  </div>
                  <p className="small quote-serif" style={{ marginTop: 4 }}>
                    “{receipt.project_vision}”
                  </p>
                </div>
                <p className="xs muted">
                  {tr('你可以直接关闭本页，无任何广告或注册跳转。', 'You can safely close this tab—no ads, no sign-up required.')}
                </p>
              </section>
            ) : receipt.status === 'confirmed' || receipt.status === 'denied' || receipt.status === 'suspicious' ? (
              <section className="section-card" data-testid="receipt-used-state">
                <div className="chip chip-evidence" style={{ alignSelf: 'flex-start' }}>
                  <IconShieldCheck size={14} />
                  {tr('该一次性回执已核销', 'One-Time Receipt Already Used')}
                </div>
                <h2 className="h3">{tr('这份访谈回执已经确认过啦', 'This interview receipt was already confirmed')}</h2>
                {receipt.respondent_quote && (
                  <div className="quote-block">
                    <span className="xs muted">{tr('已留存的受访者原话', 'Recorded Respondent Quote')}</span>
                    <span className="quote-text">“{receipt.respondent_quote}”</span>
                  </div>
                )}
                <p className="xs muted">
                  {tr(
                    `一次性令牌已核销（时间：${receipt.confirmed_at?.slice(0, 16).replace('T', ' ') || '已完成'}），无需重复提交。`,
                    `Verified at ${receipt.confirmed_at?.slice(0, 16).replace('T', ' ') || 'completed'}. No further action needed.`,
                  )}
                </p>
              </section>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* 步骤 1：展示被引用的原话 */}
                <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="small" style={{ fontWeight: 700 }}>
                    {tr(
                      `1. 请确认：我确实接受过 ${receipt.kid_name} 的访谈 / 试用`,
                      `1. Confirm: I actually participated in an interview / trial with ${receipt.kid_name}`,
                    )}
                  </div>
                  {receipt.original_quote && (
                    <div className="quote-block" data-testid="receipt-original-quote">
                      <span className="xs muted">
                        {receipt.speaker_label || tr('受访者', 'Respondent')} ·{' '}
                        {tr('被记录的原话', 'Recorded Quote')}
                      </span>
                      <span className="quote-text">“{receipt.original_quote}”</span>
                    </div>
                  )}

                  {/* 等宽双按钮，防诱导 */}
                  <div className="receipt-decision-grid">
                    <button
                      type="button"
                      className={`btn ${decision === 'confirm' ? 'btn-primary' : 'btn-outline'}`}
                      onClick={() => setDecision('confirm')}
                      data-testid="receipt-choose-confirm"
                    >
                      {tr('确认，是我', 'Yes, that was me')}
                    </button>
                    <button
                      type="button"
                      className={`btn ${decision === 'deny' ? 'btn-ink' : 'btn-outline'}`}
                      onClick={() => setDecision('deny')}
                      data-testid="receipt-choose-deny"
                    >
                      {tr('不是我', 'Not me')}
                    </button>
                  </div>
                </section>

                {/* 步骤 2：受访者用自己的话说一句真实想法（≤60 字） */}
                {decision !== 'deny' && (
                  <>
                    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <label htmlFor="receipt-quote-input" className="small" style={{ fontWeight: 700 }}>
                          {tr('2. 用你自己的话说一句真实想法（≤60 字）', '2. Share one honest sentence in your own words (≤60 chars)')}
                        </label>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={handleVoiceInput}
                          data-testid="receipt-asr-btn"
                        >
                          <IconMic size={15} />
                          {recording ? tr('听写中…', 'Listening…') : tr('语音输入', 'Voice Input')}
                        </button>
                      </div>
                      {voiceHint && (
                        <div className="chip chip-caution" role="status" data-testid="receipt-voice-hint" style={{ whiteSpace: 'normal' }}>
                          {voiceHint}
                        </div>
                      )}
                      <textarea
                        id="receipt-quote-input"
                        className="field-textarea quote-text"
                        maxLength={60}
                        value={quote}
                        onChange={(e) => setQuote(e.target.value.slice(0, 60))}
                        placeholder={tr(
                          '比如：确实聊过，如果足够方便我会愿意试试。',
                          'e.g. Yes we spoke—I would try it if setup takes under 1 minute.',
                        )}
                        data-testid="receipt-quote-input"
                      />
                      <div className="xs muted num" style={{ textAlign: 'right' }}>
                        {quote.length} / 60 {tr('字', 'chars')}
                      </div>
                    </section>

                    {/* 步骤 3：1–5 分意愿评分（可跳过） */}
                    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="small" style={{ fontWeight: 700 }}>
                        {tr('3. 你有多想要这个东西？（1–5 分，可跳过）', '3. How much would you want this? (1–5, optional)')}
                      </div>
                      <div className="receipt-score-row">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            className={`btn btn-sm num ${wantScore === n ? 'btn-ink' : 'btn-outline'}`}
                            onClick={() => setWantScore(wantScore === n ? null : n)}
                            data-testid={`receipt-want-${n}`}
                          >
                            {n}
                          </button>
                        ))}
                        <button
                          type="button"
                          className={`btn btn-sm ${wantScore === null ? 'btn-ink' : 'btn-outline'}`}
                          onClick={() => setWantScore(null)}
                        >
                          {tr('跳过', 'Skip')}
                        </button>
                      </div>
                    </section>
                  </>
                )}

                {errorMsg && (
                  <div className="chip chip-caution" role="alert" data-testid="receipt-error">
                    {errorMsg}
                  </div>
                )}

                {/* 最终提交按钮 */}
                <div className="receipt-decision-grid">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={submitting || decision === 'deny'}
                    onClick={() => handleSubmit(true)}
                    data-testid="receipt-submit-confirm-btn"
                  >
                    {submitting ? tr('提交中…', 'Submitting…') : tr('确认并提交回执', 'Confirm & Submit')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={submitting}
                    onClick={() => handleSubmit(false)}
                    data-testid="receipt-submit-deny-btn"
                  >
                    {tr('不是我（拒绝）', 'Not Me (Decline)')}
                  </button>
                </div>
              </div>
            )}

            {onExitPreview && (
              <div style={{ paddingTop: 12, borderTop: '1px solid var(--rule)', display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={onExitPreview}>
                  {tr('返回工作台', 'Back to Workbench')}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
};
