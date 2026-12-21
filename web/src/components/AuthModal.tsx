import React, { useState } from 'react';
import type { Track } from '@contracts/tutor-api';
import { TRACK_CONFIGS } from '@/config/tracks';
import {
  AUDIENCE_MODES,
  audienceModeToTrack,
  inferAudienceModeFromAccount,
  normalizeTrack,
  useI18n,
  type AudienceMode,
} from '@/i18n';
import { IconBrandMark, IconClose, IconEye, IconEyeOff } from '@/components/Icons';
import {
  formatPocketBaseError,
  isPocketBaseHttpError,
  loginPocketBase,
  registerPocketBase,
} from '@/services/pb';
import type { UserAccount } from '@/types/domain';

export interface AuthModalProps {
  pbOnline?: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserAccount) => void | Promise<void>;
}

const MIN_BIRTH_YEAR = 1920;
const MAX_BIRTH_YEAR = 2025;
const MIN_PASSWORD_LENGTH = 8;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const TRACK_OPTIONS = Object.values(TRACK_CONFIGS);

function inferTrackByBirthYear(year: number): Track {
  const currentYear = new Date().getFullYear();
  // D12 对齐课程大纲：A 轨 9–11 岁（junior），B 轨 12–15 岁 & 成人 18+（senior）
  return currentYear - year >= 12 ? 'senior' : 'junior';
}

function inferAudienceByBirthYear(year: number): AudienceMode {
  const age = new Date().getFullYear() - year;
  if (age >= 18) return 'adult';
  if (age >= 12) return 'builder';
  return 'explorer';
}

export const AuthModal: React.FC<AuthModalProps> = ({ pbOnline = false, onClose, onAuthenticated }) => {
  const { tr, isEn, audienceMode: currentAudience, setAudienceMode } = useI18n();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [selectedAudience, setSelectedAudience] = useState<AudienceMode>(currentAudience);
  const [birthYearInput, setBirthYearInput] = useState(() =>
    currentAudience === 'adult' ? '1992' : currentAudience === 'explorer' ? '2016' : '2013',
  );
  const [track, setTrack] = useState<Track>(() => audienceModeToTrack(currentAudience));
  const [trackManuallyChosen, setTrackManuallyChosen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateEmailHint, setDuplicateEmailHint] = useState(false);
  const [busy, setBusy] = useState(false);

  const parsedBirthYear = /^\d{4}$/.test(birthYearInput.trim())
    ? Number(birthYearInput.trim())
    : Number.NaN;
  const isBirthYearValid =
    Number.isInteger(parsedBirthYear) &&
    parsedBirthYear >= MIN_BIRTH_YEAR &&
    parsedBirthYear <= MAX_BIRTH_YEAR;
  const currentYear = new Date().getFullYear();
  const isAdultYear = selectedAudience === 'adult' || (isBirthYearValid && currentYear - parsedBirthYear >= 18);

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setError(null);
    setDuplicateEmailHint(false);
  };

  const handleSelectAudienceCard = (nextAud: AudienceMode) => {
    setSelectedAudience(nextAud);
    setTrack(audienceModeToTrack(nextAud));
    setTrackManuallyChosen(true);
    if (nextAud === 'adult') {
      if (!isBirthYearValid || currentYear - parsedBirthYear < 18) {
        setBirthYearInput('1992');
      }
    } else if (nextAud === 'explorer') {
      setBirthYearInput('2016');
    } else if (nextAud === 'builder') {
      setBirthYearInput('2013');
    }
  };

  const handleBirthYearChange = (raw: string) => {
    setBirthYearInput(raw);
    const trimmed = raw.trim();
    if (/^\d{4}$/.test(trimmed)) {
      const yr = Number(trimmed);
      if (yr >= MIN_BIRTH_YEAR && yr <= MAX_BIRTH_YEAR) {
        if (!trackManuallyChosen) {
          setTrack(inferTrackByBirthYear(yr));
          setSelectedAudience(inferAudienceByBirthYear(yr));
        } else if (currentYear - yr >= 18) {
          setSelectedAudience('adult');
        }
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDuplicateEmailHint(false);

    const trimmedEmail = email.trim();

    if (mode === 'login') {
      if (!trimmedEmail) {
        setError(tr('请输入邮箱地址', 'Please enter your email address'));
        return;
      }
      if (!EMAIL_RE.test(trimmedEmail)) {
        setError(tr('邮箱格式不正确，请检查后再试', 'Invalid email format, please check and try again'));
        return;
      }
      if (!password) {
        setError(tr('请输入登录密码', 'Please enter your password'));
        return;
      }

      setBusy(true);
      try {
        try {
          const auth = await loginPocketBase(trimmedEmail, password);
          const rec = auth.record as Record<string, unknown>;
          const userTrack = normalizeTrack(rec.track);
          const userRole = (rec.role as UserAccount['role']) || 'kid';
          const userBirthYear = rec.birth_year ? Number(rec.birth_year) : undefined;
          setAudienceMode(inferAudienceModeFromAccount(rec.track, userBirthYear, String(rec.role || '')));
          await onAuthenticated({
            id: String(rec.id),
            email: String(rec.email),
            name: String(rec.name || trimmedEmail.split('@')[0]),
            role: userRole,
            track: userTrack,
            birth_year: userBirthYear,
          });
          onClose();
          return;
        } catch (err) {
          const formatted = formatPocketBaseError(err, 'login');
          const canOfflineFallback =
            import.meta.env.VITE_DEMO_CONTENT === '1' &&
            !pbOnline &&
            !isPocketBaseHttpError(err) &&
            Boolean(formatted.isNetworkError);
          if (!canOfflineFallback) {
            setError(formatted.message);
            return;
          }
          setAudienceMode(selectedAudience);
          await onAuthenticated({
            id: `local-${Date.now()}`,
            email: trimmedEmail,
            name: trimmedEmail.split('@')[0] || tr('新用户', 'New Builder'),
            role: 'kid',
            track,
            birth_year: isBirthYearValid ? parsedBirthYear : 2013,
          });
          onClose();
          return;
        }
      } finally {
        setBusy(false);
      }
    }

    // 注册模式前置校验
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(tr('请填写姓名或昵称', 'Please enter your name or display name'));
      return;
    }
    if (!trimmedEmail || !EMAIL_RE.test(trimmedEmail)) {
      setError(tr('请填写正确的邮箱地址', 'Please enter a valid email address'));
      return;
    }
    const effectiveBirthYear =
      selectedAudience === 'adult' && !birthYearInput.trim() ? 1992 : parsedBirthYear;
    const effectiveBirthValid =
      Number.isInteger(effectiveBirthYear) &&
      effectiveBirthYear >= MIN_BIRTH_YEAR &&
      effectiveBirthYear <= MAX_BIRTH_YEAR;

    if (!effectiveBirthValid) {
      setError(
        tr(
          `出生年份需在 ${MIN_BIRTH_YEAR}–${MAX_BIRTH_YEAR} 年之间`,
          `Birth year must be between ${MIN_BIRTH_YEAR} and ${MAX_BIRTH_YEAR}`,
        ),
      );
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(
        tr(
          `密码至少需要 ${MIN_PASSWORD_LENGTH} 位字符（当前 ${password.length} 位）`,
          `Password must be at least ${MIN_PASSWORD_LENGTH} characters (currently ${password.length})`,
        ),
      );
      return;
    }

    setBusy(true);
    try {
      try {
        const auth = await registerPocketBase({
          email: trimmedEmail,
          password,
          name: trimmedName,
          role: 'kid',
          track,
          birth_year: effectiveBirthYear,
        });
        const rec = auth.record as Record<string, unknown>;
        const finalAud: AudienceMode =
          selectedAudience === 'adult' || currentYear - effectiveBirthYear >= 18
            ? 'adult'
            : selectedAudience;
        setAudienceMode(finalAud);
        await onAuthenticated({
          id: String(rec.id),
          email: String(rec.email),
          name: String(rec.name || trimmedName),
          role: (rec.role as UserAccount['role']) || 'kid',
          track: normalizeTrack(rec.track || track),
          birth_year: rec.birth_year ? Number(rec.birth_year) : effectiveBirthYear,
        });
        onClose();
        return;
      } catch (err) {
        const formatted = formatPocketBaseError(err, 'register');
        const canOfflineFallback =
          import.meta.env.VITE_DEMO_CONTENT === '1' &&
          !pbOnline &&
          !isPocketBaseHttpError(err) &&
          Boolean(formatted.isNetworkError);
        if (!canOfflineFallback) {
          setError(formatted.message);
          setDuplicateEmailHint(Boolean(formatted.isDuplicateEmail));
          return;
        }
        setAudienceMode(selectedAudience);
        await onAuthenticated({
          id: `local-kid-${Date.now()}`,
          email: trimmedEmail,
          name: trimmedName,
          role: 'kid',
          track,
          birth_year: effectiveBirthYear,
        });
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop modal-backdrop-auth" onClick={onClose} data-testid="auth-modal-backdrop">
      <div className="modal-card auth-modal-card" onClick={(e) => e.stopPropagation()} data-testid="auth-modal">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                width: 36,
                height: 36,
                borderRadius: '10px',
                background: 'var(--signal-20)',
                color: 'var(--signal)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flex: 'none',
              }}
            >
              <IconBrandMark size={20} />
            </span>
            <div>
              <h2 className="h2">
                {mode === 'login'
                  ? tr('登录 ArkheCamp 工作台', 'Sign In to ArkheCamp')
                  : tr('注册新账号', 'Create Your Account')}
              </h2>
              <p className="xs muted" style={{ marginTop: 2 }}>
                {mode === 'login'
                  ? tr('AI 原理实操与真实市场实证闭环', 'AI principles & real-world validation workbench')
                  : tr('支持 A 轨（9–11岁）、B 轨（12–15岁）与成人工作坊（18+）', 'Track A (9–11), Track B (12–15), or Adult Builder Studio (18+)')}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label={tr('关闭登录弹窗', 'Close modal')}
            style={{ minWidth: 36, padding: '0 8px' }}
          >
            <IconClose size={17} />
          </button>
        </div>

        <div className="auth-segmented" role="tablist" aria-label={tr('登录或注册', 'Sign in or register')}>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-seg-btn ${mode === 'login' ? 'is-active' : ''}`}
            onClick={() => switchMode('login')}
            data-testid="auth-tab-login"
          >
            {tr('登录', 'Sign In')}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`auth-seg-btn ${mode === 'register' ? 'is-active' : ''}`}
            onClick={() => switchMode('register')}
            data-testid="auth-tab-register"
          >
            {tr('注册新账号', 'Register')}
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {mode === 'register' && (
            <>
              {/* 三档显性入口卡片：A 轨 / B 轨 / 成人工作坊 */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="xs muted">{tr('选择学习与工作模式', 'Choose Your Mode')}</span>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
                  {AUDIENCE_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`btn btn-sm ${selectedAudience === m.id ? 'btn-ink' : 'btn-outline'}`}
                      style={{
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        padding: '8px 10px',
                        minHeight: 58,
                        whiteSpace: 'normal',
                        textAlign: 'left',
                        gap: 2,
                      }}
                      onClick={() => handleSelectAudienceCard(m.id)}
                      data-testid={`auth-mode-${m.id}`}
                    >
                      <span className="xs" style={{ fontWeight: 700 }}>
                        {isEn ? m.shortEn : m.shortZh}
                      </span>
                      <span style={{ fontSize: 11, opacity: 0.8 }}>
                        {isEn ? m.ageLabelEn : m.ageLabelZh}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span className="xs muted">{tr('姓名 / 昵称', 'Name / Display Name')}</span>
                <input
                  type="text"
                  className="field-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={tr('比如：林小满 或 Alex', 'e.g. Alex Chen')}
                  data-testid="auth-name-input"
                  required
                />
              </label>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: 10,
                }}
              >
                <label style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
                  <span className="xs muted">
                    {selectedAudience === 'adult'
                      ? tr(`出生年份（成人无需监护人/年级）`, `Birth Year (No guardian needed)`)
                      : tr(`出生年份（${MIN_BIRTH_YEAR}–${MAX_BIRTH_YEAR}）`, `Birth Year (${MIN_BIRTH_YEAR}–${MAX_BIRTH_YEAR})`)}
                  </span>
                  <input
                    type="number"
                    className="field-input num"
                    style={{ width: '100%', minWidth: 0 }}
                    min={MIN_BIRTH_YEAR}
                    max={MAX_BIRTH_YEAR}
                    step={1}
                    value={birthYearInput}
                    onChange={(e) => handleBirthYearChange(e.target.value)}
                    placeholder={tr('如 1992 或 2013', 'e.g. 1992 or 2013')}
                    data-testid="auth-birth-year-input"
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
                  <span className="xs muted">{tr('初始工作台档位', 'Workbench Track')}</span>
                  <select
                    className="field-input"
                    style={{ width: '100%', minWidth: 0 }}
                    value={track}
                    onChange={(e) => {
                      const nextTrack = e.target.value as Track;
                      setTrack(nextTrack);
                      setTrackManuallyChosen(true);
                      if (nextTrack === audienceModeToTrack('explorer')) {
                        setSelectedAudience('explorer');
                      } else if (selectedAudience === 'explorer') {
                        setSelectedAudience('builder');
                      }
                    }}
                    data-testid="auth-track-select"
                  >
                    {TRACK_OPTIONS.map((cfg) => (
                      <option key={cfg.track} value={cfg.track}>
                        {isEn
                          ? cfg.age_range.max <= 11
                            ? 'Track A · Explorer (9–11)'
                            : 'Track B / Adult Studio (12+)'
                          : cfg.auth_option_label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <span className="xs muted" data-testid="auth-track-hint">
                {isAdultYear
                  ? tr(
                      '成人工作坊（Adult Builder Studio）：默认三栏工作室模式布局、专业平视文案、12 个月现金流沙盘与 Project Portfolio 报告排版，无需填写监护人或年级。',
                      'Adult Builder Studio: Peer-level workflow, three-column studio layout, 12-month cashflow sandbox, and executive Project Portfolio layout—no guardian fields required.',
                    )
                  : tr(
                      'A 轨对应 9–11 岁启蒙造物，B 轨对应 12–15 岁独立开发，注册后自动创建你的第一个项目工作台。',
                      'Track A fits ages 9–11 Explorer; Track B fits ages 12–15 Builder. Your first workspace project is created automatically.',
                    )}
              </span>
            </>
          )}

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span className="xs muted">{tr('邮箱', 'Email')}</span>
            <input
              type="email"
              className="field-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@example.com"
              data-testid="auth-email-input"
              required
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span className="xs muted">{tr('密码', 'Password')}</span>
              {mode === 'register' && (
                <span
                  className="xs"
                  style={{
                    color: password.length >= MIN_PASSWORD_LENGTH ? 'var(--evidence-ink)' : 'var(--ink-2)',
                    fontWeight: password.length >= MIN_PASSWORD_LENGTH ? 600 : 400,
                  }}
                  data-testid="auth-password-hint"
                >
                  {password.length === 0
                    ? tr(`至少 ${MIN_PASSWORD_LENGTH} 位字符`, `At least ${MIN_PASSWORD_LENGTH} chars`)
                    : password.length < MIN_PASSWORD_LENGTH
                      ? tr(
                          `还差 ${MIN_PASSWORD_LENGTH - password.length} 位（至少 ${MIN_PASSWORD_LENGTH} 位）`,
                          `${MIN_PASSWORD_LENGTH - password.length} more char(s) needed`,
                        )
                      : tr(`已满 ${password.length} 位，符合要求`, `${password.length} chars · Ready`)}
                </span>
              )}
            </div>
            <div className="password-input-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                className="field-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  mode === 'register'
                    ? tr(`至少 ${MIN_PASSWORD_LENGTH} 位密码`, `At least ${MIN_PASSWORD_LENGTH} characters`)
                    : tr('请输入登录密码', 'Enter your password')
                }
                minLength={mode === 'register' ? MIN_PASSWORD_LENGTH : undefined}
                data-testid="auth-password-input"
                required
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? tr('隐藏密码', 'Hide password') : tr('显示密码', 'Show password')}
                data-testid="auth-password-toggle"
              >
                {showPassword ? <IconEyeOff size={18} /> : <IconEye size={18} />}
              </button>
            </div>
          </label>

          {error && (
            <div
              className="chip chip-caution"
              role="alert"
              style={{
                whiteSpace: 'normal',
                justifyContent: 'space-between',
                width: '100%',
                padding: '8px 12px',
              }}
              data-testid="auth-error"
            >
              <span>{error}</span>
              {duplicateEmailHint && mode === 'register' && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ minHeight: 30, padding: '0 10px' }}
                  onClick={() => switchMode('login')}
                  data-testid="auth-switch-login-btn"
                >
                  {tr('去登录', 'Go to Sign In')}
                </button>
              )}
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={busy} data-testid="auth-submit-btn">
            {busy
              ? tr('处理中…', 'Processing…')
              : mode === 'login'
                ? tr('立即登录', 'Sign In')
                : selectedAudience === 'adult'
                  ? tr('进入成人工作坊并建项', 'Enter Adult Builder Studio')
                  : tr('完成注册并建项', 'Register & Create Workspace')}
          </button>
        </form>
      </div>
    </div>
  );
};
