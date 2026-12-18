import React from 'react';
import { useI18n } from '@/i18n';
import type { PiiFinding } from '@/utils/piiScanner';
import { IconShieldCheck } from '@/components/Icons';

export interface PiiGuardBannerProps {
  findings: PiiFinding[];
  onRedact: () => void;
  testIdPrefix?: string;
  compact?: boolean;
}

export const PiiGuardBanner: React.FC<PiiGuardBannerProps> = ({
  findings,
  onRedact,
  testIdPrefix = 'pii',
  compact = false,
}) => {
  const { isEn, tr } = useI18n();
  if (findings.length === 0) return null;

  return (
    <div
      className="pii-guard-banner"
      role="alert"
      data-testid={`${testIdPrefix}-guard-banner`}
      style={{
        padding: compact ? '8px 10px' : '10px 14px',
        borderRadius: 'var(--r-sm)',
        background: 'var(--caution-wash)',
        border: '1px solid var(--caution-edge)',
        color: 'var(--caution-ink)',
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }} className="xs">
          <IconShieldCheck size={14} />
          <span>
            {tr(
              `U4 隐私前置扫描：检测到 ${findings.length} 处个人敏感信息（提交或发给 AI 前请先脱敏）`,
              `U4 Privacy Pre-Scan: ${findings.length} sensitive item(s) detected — please redact before sending`,
            )}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-ink btn-sm"
          onClick={onRedact}
          data-testid={`${testIdPrefix}-redact-btn`}
          style={{ minHeight: 30 }}
        >
          {tr('一键脱敏', 'One-Click Redact')}
        </button>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {findings.slice(0, 6).map((f, idx) => (
          <span
            key={`${f.kind}-${idx}`}
            className="chip chip-caution xs"
            style={{ background: 'var(--surface)' }}
            data-testid={`${testIdPrefix}-finding-${f.kind}`}
          >
            <strong>{isEn ? f.labelEn : f.labelZh}:</strong>{' '}
            <mark style={{ background: 'var(--caution-wash)', color: 'var(--caution-ink)', padding: '0 3px', borderRadius: 3 }}>
              {f.match}
            </mark>
          </span>
        ))}
      </div>
    </div>
  );
};
