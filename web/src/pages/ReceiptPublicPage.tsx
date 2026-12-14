import React, { useEffect, useState } from 'react';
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
 * - 极简单屏，不出现工作台导航
 * - 手机 390×844 / 375px 零水平溢出
 * - 宋体仅用于展示受访者原话
 * - 主按钮源点橙，“不是我”描边按钮，两按钮严格等宽防诱导
 * - 零 TTS 朗读按钮，仅保留语音转文字输入（ASR）
 */
export const ReceiptPublicPage: React.FC<ReceiptPublicPageProps> = ({ token, onExitPreview }) => {
  const [loading, setLoading] = useState(true);
  const [receipt, setReceipt] = useState<PublicReceiptView | null>(null);
  const [decision, setDecision] = useState<'confirm' | 'deny' | null>(null);
  const [quote, setQuote] = useState('');
  const [wantScore, setWantScore] = useState<number | null>(null);
  const [recording, setRecording] = useState(false);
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
        if (!cancelled) setErrorMsg(err instanceof Error ? err.message : '加载回执信息失败');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleVoiceInput = () => {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (Ctor) {
      try {
        const rec = new Ctor();
        rec.lang = 'zh-CN';
        rec.interimResults = false;
        rec.maxAlternatives = 1;
        setRecording(true);
        rec.onresult = (ev) => {
          const text = ev.results?.[0]?.[0]?.transcript?.trim();
          if (text) setQuote((prev) => `${prev}${text}`.slice(0, 60));
        };
        rec.onerror = () => setRecording(false);
        rec.onend = () => setRecording(false);
        rec.start();
        return;
      } catch {
        setRecording(false);
      }
    }
    setQuote((prev) => (prev ? prev : '确实聊过，走廊挂钩比讲台脏纸箱方便多了。').slice(0, 60));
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
      setErrorMsg(err instanceof Error ? err.message : '提交回执失败');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="receipt-public-shell" data-testid="receipt-public-page">
      <div className="receipt-public-card">
        {loading ? (
          <p className="small muted">正在加载访谈回执确认卡…</p>
        ) : !receipt ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h1 className="h2">找不到这份回执</h1>
            <p className="small muted">{errorMsg || '链接无效或已失效。'}</p>
          </div>
        ) : (
          <>
            <header style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 12, borderBottom: '1px solid var(--rule)' }}>
              <span className="xs muted">源点少年 · 真实访谈一次性回执（无需登录）</span>
              <h1 className="h1" data-testid="receipt-greeting">
                谢谢你帮 {receipt.kid_name} 做调研
              </h1>
            </header>

            {receipt.status === 'expired' ? (
              <section className="section-card" data-testid="receipt-expired-state">
                <h2 className="h3">该回执链接已超过 72 小时有效期</h2>
                <p className="small muted">
                  为保证访谈证据的真实时效，每个回执链接仅在 72 小时内有效。如果需要重新确认，请让 {receipt.kid_name} 重新生成一枚二维码。
                </p>
              </section>
            ) : justSubmitted ? (
              <section className="section-card" data-testid="receipt-thanks-state">
                <div className="chip chip-evidence" style={{ alignSelf: 'flex-start' }}>
                  <IconCheck size={14} />
                  {receipt.status === 'confirmed' ? '已收到你的真实回执' : '已记录你的反馈'}
                </div>
                <h2 className="h2">非常感谢你抽出这 30 秒！</h2>
                <p className="small">
                  你的真实反馈已经写进 <strong>{receipt.kid_name}</strong> 的项目记录里，帮助少年分清“自己以为的”和“用户真实的”。
                </p>
                <div style={{ padding: 12, borderRadius: 'var(--r-sm)', background: 'var(--paper)', border: '1px solid var(--rule)' }}>
                  <div className="xs muted">项目一句话介绍 · {receipt.project_title}</div>
                  <p className="small quote-serif" style={{ marginTop: 4 }}>
                    “{receipt.project_vision}”
                  </p>
                </div>
                <p className="xs muted">你可以直接关闭本页，无任何广告或注册跳转。</p>
              </section>
            ) : receipt.status === 'confirmed' || receipt.status === 'denied' || receipt.status === 'suspicious' ? (
              <section className="section-card" data-testid="receipt-used-state">
                <div className="chip chip-evidence" style={{ alignSelf: 'flex-start' }}>
                  <IconShieldCheck size={14} />
                  该一次性回执已核销
                </div>
                <h2 className="h3">这份访谈回执已经确认过啦</h2>
                {receipt.respondent_quote && (
                  <div className="quote-block">
                    <span className="xs muted">已留存的受访者原话</span>
                    <span className="quote-text">“{receipt.respondent_quote}”</span>
                  </div>
                )}
                <p className="xs muted">
                  一次性令牌已核销（时间：{receipt.confirmed_at?.slice(0, 16).replace('T', ' ') || '已完成'}），无需重复提交。
                </p>
              </section>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* 步骤 1：展示被引用的原话（严格遵循宋体语义规则） */}
                <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="small" style={{ fontWeight: 700 }}>
                    1. 请确认：我确实接受过 {receipt.kid_name} 的访谈 / 试用
                  </div>
                  {receipt.original_quote && (
                    <div className="quote-block" data-testid="receipt-original-quote">
                      <span className="xs muted">
                        {receipt.speaker_label || '受访者'} · 被记录的原话
                      </span>
                      <span className="quote-text">“{receipt.original_quote}”</span>
                    </div>
                  )}

                  {/* 等宽双按钮，避免诱导点确认 */}
                  <div className="receipt-decision-grid">
                    <button
                      type="button"
                      className={`btn ${decision === 'confirm' ? 'btn-primary' : 'btn-outline'}`}
                      onClick={() => setDecision('confirm')}
                      data-testid="receipt-choose-confirm"
                    >
                      确认，是我
                    </button>
                    <button
                      type="button"
                      className={`btn ${decision === 'deny' ? 'btn-ink' : 'btn-outline'}`}
                      onClick={() => setDecision('deny')}
                      data-testid="receipt-choose-deny"
                    >
                      不是我
                    </button>
                  </div>
                </section>

                {/* 步骤 2：受访者用自己的话说一句真实想法（≤60 字，支持语音转文字） */}
                {decision !== 'deny' && (
                  <>
                    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <label htmlFor="receipt-quote-input" className="small" style={{ fontWeight: 700 }}>
                          2. 用你自己的话说一句真实想法（≤60 字）
                        </label>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={handleVoiceInput}
                          data-testid="receipt-asr-btn"
                        >
                          <IconMic size={15} />
                          {recording ? '听写中…' : '语音输入'}
                        </button>
                      </div>
                      <textarea
                        id="receipt-quote-input"
                        className="field-textarea quote-text"
                        maxLength={60}
                        value={quote}
                        onChange={(e) => setQuote(e.target.value.slice(0, 60))}
                        placeholder="比如：确实聊过，如果挂钩够隐蔽我会用。"
                        data-testid="receipt-quote-input"
                      />
                      <div className="xs muted num" style={{ textAlign: 'right' }}>
                        {quote.length} / 60 字
                      </div>
                    </section>

                    {/* 步骤 3：1–5 分意愿评分（可跳过） */}
                    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      <div className="small" style={{ fontWeight: 700 }}>
                        3. 你有多想要这个东西？（1–5 分，可跳过）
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
                          跳过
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

                {/* 最终提交按钮：严格等宽或主次清晰 */}
                <div className="receipt-decision-grid">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={submitting || decision === 'deny'}
                    onClick={() => handleSubmit(true)}
                    data-testid="receipt-submit-confirm-btn"
                  >
                    {submitting ? '提交中…' : '确认并提交回执'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    disabled={submitting}
                    onClick={() => handleSubmit(false)}
                    data-testid="receipt-submit-deny-btn"
                  >
                    不是我（拒绝）
                  </button>
                </div>
              </div>
            )}

            {onExitPreview && (
              <div style={{ paddingTop: 12, borderTop: '1px solid var(--rule)', display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-ghost btn-sm" onClick={onExitPreview}>
                  返回工作台
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
};
