import React, { useState } from 'react';
import type { Track } from '@contracts/tutor-api';
import { TRACK_CONFIGS } from '@/config/tracks';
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
  return currentYear - year >= 13 ? 'senior' : 'junior';
}

export const AuthModal: React.FC<AuthModalProps> = ({ pbOnline = false, onClose, onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [name, setName] = useState('');
  const [birthYearInput, setBirthYearInput] = useState('2013');
  const [track, setTrack] = useState<Track>('senior');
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
  const isAdultYear = isBirthYearValid && currentYear - parsedBirthYear >= 18;

  const switchMode = (nextMode: 'login' | 'register') => {
    setMode(nextMode);
    setError(null);
    setDuplicateEmailHint(false);
  };

  const handleBirthYearChange = (raw: string) => {
    setBirthYearInput(raw);
    const trimmed = raw.trim();
    if (/^\d{4}$/.test(trimmed)) {
      const yr = Number(trimmed);
      if (yr >= MIN_BIRTH_YEAR && yr <= MAX_BIRTH_YEAR) {
        if (!trackManuallyChosen) {
          setTrack(inferTrackByBirthYear(yr));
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
        setError('请输入邮箱地址');
        return;
      }
      if (!EMAIL_RE.test(trimmedEmail)) {
        setError('邮箱格式不正确，请检查后再试');
        return;
      }
      if (!password) {
        setError('请输入登录密码');
        return;
      }

      setBusy(true);
      try {
        try {
          const auth = await loginPocketBase(trimmedEmail, password);
          const rec = auth.record as Record<string, unknown>;
          await onAuthenticated({
            id: String(rec.id),
            email: String(rec.email),
            name: String(rec.name || trimmedEmail.split('@')[0]),
            role: (rec.role as UserAccount['role']) || 'kid',
            track: (rec.track as Track) || 'senior',
            birth_year: rec.birth_year ? Number(rec.birth_year) : undefined,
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
          await onAuthenticated({
            id: `local-${Date.now()}`,
            email: trimmedEmail,
            name: trimmedEmail.split('@')[0] || '新用户',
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

    // 注册模式前置友好中文校验
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('请填写姓名或昵称');
      return;
    }
    if (!trimmedEmail || !EMAIL_RE.test(trimmedEmail)) {
      setError('请填写正确的邮箱地址');
      return;
    }
    if (!isBirthYearValid) {
      setError(`出生年份需在 ${MIN_BIRTH_YEAR}–${MAX_BIRTH_YEAR} 年之间`);
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`密码至少需要 ${MIN_PASSWORD_LENGTH} 位字符（当前 ${password.length} 位）`);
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
          birth_year: parsedBirthYear,
        });
        const rec = auth.record as Record<string, unknown>;
        await onAuthenticated({
          id: String(rec.id),
          email: String(rec.email),
          name: String(rec.name || trimmedName),
          role: 'kid',
          track: (rec.track as Track) || track,
          birth_year: rec.birth_year ? Number(rec.birth_year) : parsedBirthYear,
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
        await onAuthenticated({
          id: `local-kid-${Date.now()}`,
          email: trimmedEmail,
          name: trimmedName,
          role: 'kid',
          track,
          birth_year: parsedBirthYear,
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
              <h2 className="h2">{mode === 'login' ? '登录源点少年工作台' : '注册新账号'}</h2>
              <p className="xs muted" style={{ marginTop: 2 }}>
                {mode === 'login'
                  ? '用真实访谈与实证推演，打造属于你的第一件作品'
                  : '支持 9–15 岁少年与成人体验者，注册后自动创建工作台'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label="关闭登录弹窗"
            style={{ minWidth: 36, padding: '0 8px' }}
          >
            <IconClose size={17} />
          </button>
        </div>

        <div className="auth-segmented" role="tablist" aria-label="登录或注册">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-seg-btn ${mode === 'login' ? 'is-active' : ''}`}
            onClick={() => switchMode('login')}
            data-testid="auth-tab-login"
          >
            登录
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`auth-seg-btn ${mode === 'register' ? 'is-active' : ''}`}
            onClick={() => switchMode('register')}
            data-testid="auth-tab-register"
          >
            注册新账号
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          {mode === 'register' && (
            <>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span className="xs muted">姓名 / 昵称</span>
                <input
                  type="text"
                  className="field-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="比如：林小满 或 Ken"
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
                  <span className="xs muted">出生年份（{MIN_BIRTH_YEAR}–{MAX_BIRTH_YEAR}）</span>
                  <input
                    type="number"
                    className="field-input num"
                    style={{ width: '100%', minWidth: 0 }}
                    min={MIN_BIRTH_YEAR}
                    max={MAX_BIRTH_YEAR}
                    step={1}
                    value={birthYearInput}
                    onChange={(e) => handleBirthYearChange(e.target.value)}
                    placeholder="如 1985 或 2013"
                    data-testid="auth-birth-year-input"
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
                  <span className="xs muted">初始工作台档位</span>
                  <select
                    className="field-input"
                    style={{ width: '100%', minWidth: 0 }}
                    value={track}
                    onChange={(e) => {
                      setTrack(e.target.value as Track);
                      setTrackManuallyChosen(true);
                    }}
                    data-testid="auth-track-select"
                  >
                    {TRACK_OPTIONS.map((cfg) => (
                      <option key={cfg.track} value={cfg.track}>
                        {cfg.auth_option_label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <span className="xs muted" data-testid="auth-track-hint">
                {isAdultYear
                  ? '欢迎成人体验者：已默认推荐「工作室模式」，完整开放工作台与 AI 造物台，也可手动切换。'
                  : '支持 9–15 岁青少年与成人学习体验，注册后即可自动创建个人工作台项目。'}
              </span>
            </>
          )}

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span className="xs muted">邮箱</span>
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
              <span className="xs muted">密码</span>
              {mode === 'register' && (
                <span
                  className="xs"
                  style={{
                    color:
                      password.length >= MIN_PASSWORD_LENGTH
                        ? 'var(--evidence-ink)'
                        : 'var(--ink-2)',
                    fontWeight: password.length >= MIN_PASSWORD_LENGTH ? 600 : 400,
                  }}
                  data-testid="auth-password-hint"
                >
                  {password.length === 0
                    ? `至少 ${MIN_PASSWORD_LENGTH} 位字符`
                    : password.length < MIN_PASSWORD_LENGTH
                      ? `还差 ${MIN_PASSWORD_LENGTH - password.length} 位（至少 ${MIN_PASSWORD_LENGTH} 位）`
                      : `已满 ${password.length} 位，符合要求`}
                </span>
              )}
            </div>
            <div className="password-input-wrap">
              <input
                type={showPassword ? 'text' : 'password'}
                className="field-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'register' ? `至少 ${MIN_PASSWORD_LENGTH} 位密码` : '请输入登录密码'}
                minLength={mode === 'register' ? MIN_PASSWORD_LENGTH : undefined}
                data-testid="auth-password-input"
                required
              />
              <button
                type="button"
                className="password-toggle-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? '隐藏密码' : '显示密码'}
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
              data-testid="auth-error"
              style={{
                whiteSpace: 'normal',
                borderRadius: 'var(--r-btn)',
                padding: '9px 12px',
                lineHeight: 1.5,
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <span>{error}</span>
              {duplicateEmailHint && mode === 'register' && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => switchMode('login')}
                  data-testid="auth-switch-login-btn"
                >
                  去登录
                </button>
              )}
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={busy} data-testid="auth-submit-btn">
            {busy ? '处理中…' : mode === 'login' ? '登录进入工作台' : '完成注册并建项'}
          </button>
        </form>
      </div>
    </div>
  );
};
