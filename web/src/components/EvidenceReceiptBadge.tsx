import React, { useMemo, useState } from 'react';
import { useI18n } from '@/i18n';
import type { EvidenceItem, EvidenceReceiptRecord } from '@/types/domain';
import { buildQrMatrix } from '@/utils/qrSvg';
import { IconCheck, IconClose, IconExternal, IconQr, IconShieldCheck } from '@/components/Icons';

/**
 * 零依赖内联 SVG 二维码组件
 */
export const InlineQrSvg: React.FC<{ value: string; size?: number }> = ({
  value,
  size = 180,
}) => {
  const matrix = useMemo(() => buildQrMatrix(value), [value]);
  const n = matrix.length;
  const quiet = 3;
  const viewSize = n + quiet * 2;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${viewSize} ${viewSize}`}
      role="img"
      aria-label="受访者一次性回执二维码"
      data-testid="receipt-qr-svg"
      style={{
        background: '#ffffff',
        border: '1px solid var(--rule)',
        borderRadius: 'var(--r-sm)',
        display: 'block',
      }}
    >
      <rect width={viewSize} height={viewSize} fill="#ffffff" />
      {matrix.map((row, r) =>
        row.map((dark, c) =>
          dark ? (
            <rect
              key={`${r}-${c}`}
              x={c + quiet}
              y={r + quiet}
              width={1}
              height={1}
              fill="#16161A"
            />
          ) : null,
        ),
      )}
    </svg>
  );
};

/**
 * 可点开的「真人回执已核验」证据锁徽章与溯源弹窗
 * 适用于 WorkCanvas、MentorDesk 与 PortfolioView
 */
export const EvidenceReceiptBadge: React.FC<{
  evidence: EvidenceItem;
  showUnverifiedHint?: boolean;
  isMentorView?: boolean;
  onSimulateConfirm?: (evId: string) => void;
}> = ({ evidence, showUnverifiedHint = false, isMentorView = false }) => {
  const { tr } = useI18n();
  const [open, setOpen] = useState(false);
  const rcpt = evidence.receipt;
  const isVerified = rcpt?.status === 'confirmed';
  const isDenied = rcpt?.status === 'denied';
  const isPending = rcpt?.status === 'pending';

  return (
    <>
      {isVerified ? (
        <button
          type="button"
          className="chip chip-evidence receipt-seal-btn"
          onClick={() => setOpen(true)}
          data-testid={`receipt-verified-chip-${evidence.id}`}
          title={tr('点击查看真人回执证据溯源', 'View verified QR receipt provenance')}
        >
          <IconShieldCheck size={14} />
          <span>{tr('真人回执已核验', '72h Receipt Verified')}</span>
        </button>
      ) : isDenied ? (
        <button
          type="button"
          className="chip chip-caution receipt-seal-btn"
          onClick={() => setOpen(true)}
          data-testid={`receipt-denied-chip-${evidence.id}`}
        >
          {tr('受访者标记“不是我”', 'Respondent Flagged Not Me')}
        </button>
      ) : isPending ? (
        <button
          type="button"
          className="chip receipt-seal-btn"
          onClick={() => setOpen(true)}
          data-testid={`receipt-pending-chip-${evidence.id}`}
        >
          {tr('回执待对方确认', 'Receipt Pending')}
        </button>
      ) : showUnverifiedHint ? (
        <button
          type="button"
          className="chip chip-caution receipt-seal-btn"
          onClick={() => setOpen(true)}
          data-testid={`receipt-unverified-chip-${evidence.id}`}
        >
          {tr('未获回执（个人记录）', 'Unverified Self-Note')}
        </button>
      ) : null}

      {isMentorView && rcpt?.suspicious && (
        <span className="chip stuck-pill-red" data-testid={`receipt-suspicious-${evidence.id}`}>
          同设备 24h 确认 &gt;2 条（待导师复核）
        </span>
      )}

      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <div
            className="modal-card"
            onClick={(e) => e.stopPropagation()}
            data-testid="evidence-provenance-modal"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <IconShieldCheck size={20} />
                <h3 className="h2">证据溯源档案</h3>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setOpen(false)}
                aria-label="关闭证据溯源"
              >
                <IconClose size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <span className={`chip ${isVerified ? 'chip-evidence' : 'chip-caution'}`}>
                {isVerified
                  ? '实证 · 真人回执已核验（可拿量规 2 分证据分）'
                  : '待核验记录 · 尚无真人回执（量规证据分上限 1 分）'}
              </span>
              {rcpt?.exempt_reason && (
                <span className="chip">导师豁免：{rcpt.exempt_reason}</span>
              )}
            </div>

            <div className="section-card">
              <div className="xs muted">
                证据出处：{evidence.speaker || '受访真人'} · 类型 {evidence.type} · 记录日期{' '}
                <span className="num">{evidence.created_at}</span>
              </div>
              {evidence.text && (
                <div className="quote-block">
                  <span className="xs muted">孩子记录的访谈/试用原话</span>
                  <span className="quote-text">“{evidence.text}”</span>
                </div>
              )}
              {rcpt?.respondent_quote && (
                <div className="quote-block" style={{ borderLeftColor: 'var(--evidence)' }}>
                  <span className="xs" style={{ color: 'var(--evidence-ink)', fontWeight: 700 }}>
                    受访者回执亲笔补充原话 · 核验于{' '}
                    <span className="num">{rcpt.confirmed_at || '已核验'}</span>
                  </span>
                  <span className="quote-text">“{rcpt.respondent_quote}”</span>
                </div>
              )}
              {typeof rcpt?.want_score === 'number' && (
                <div className="small num">
                  受访者意愿评分：<strong>{rcpt.want_score} / 5 分</strong>
                </div>
              )}
            </div>

            <div className="xs muted">
              源点纪律：区分“实证”与“想法”——带真人回执的证据才计入满额证据分；AI 练习场与分身对话永不可当证据。
            </div>
          </div>
        </div>
      )}
    </>
  );
};

/**
 * 孩子端「邀请受访者扫码回执」弹窗（72h 一次性链接 + 内联 SVG 二维码 + 一键复制）
 */
export const ReceiptInviteModal: React.FC<{
  receipt: EvidenceReceiptRecord;
  speakerLabel: string;
  originalQuote: string;
  onClose: () => void;
  onOpenPublicPreview?: (token: string) => void;
}> = ({ receipt, speakerLabel, originalQuote, onClose, onOpenPublicPreview }) => {
  const [copied, setCopied] = useState(false);
  const url =
    receipt.receipt_url ||
    `${window.location.origin}/receipt/${encodeURIComponent(receipt.token || 'demo-receipt-u1')}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // 无头或无权限环境下依然给予视觉反馈
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        onClick={(e) => e.stopPropagation()}
        data-testid="receipt-invite-modal"
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <IconQr size={20} />
            <h3 className="h2">请受访者扫码回执</h3>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="关闭回执弹窗">
            <IconClose size={18} />
          </button>
        </div>

        <p className="small muted">
          请受访者（<strong>{speakerLabel}</strong>）用手机扫码打开免登录确认页，3 步即可完成真人回执。链接一次性有效，有效期{' '}
          <strong className="num">72 小时</strong>（至{' '}
          <span className="num">{receipt.expires_at.slice(0, 16).replace('T', ' ')}</span>）。
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '8px 0' }}>
          <InlineQrSvg value={url} size={196} />
          <div className="quote-block" style={{ width: '100%' }}>
            <span className="xs muted">待受访者确认的原话</span>
            <span className="quote-text">“{originalQuote}”</span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            className="field-input xs num"
            value={url}
            readOnly
            aria-label="一次性回执链接"
            style={{ flex: '1 1 220px' }}
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={handleCopy}
            data-testid="copy-receipt-link-btn"
          >
            {copied ? (
              <>
                <IconCheck size={15} />
                已复制链接
              </>
            ) : (
              '一键复制链接'
            )}
          </button>
        </div>

        {receipt.token && onOpenPublicPreview && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="xs muted">提示：不要用自己的设备替对方确认（服务端将拦截自确认）</span>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => onOpenPublicPreview(receipt.token!)}
              data-testid="open-receipt-preview-btn"
            >
              <IconExternal size={14} />
              预览公开回执页
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
