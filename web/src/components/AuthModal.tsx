import React, { useState } from 'react';
import type { Track } from '@contracts/tutor-api';
import { TRACK_CONFIGS } from '@/config/tracks';
import { loginPocketBase, registerPocketBase } from '@/services/pb';
import type { UserAccount } from '@/types/domain';

export interface AuthModalProps {
  pbOnline?: boolean;
  onClose: () => void;
  onAuthenticated: (user: UserAccount) => void | Promise<void>;
}

const TRACK_OPTIONS = Object.values(TRACK_CONFIGS);

export const AuthModal: React.FC<AuthModalProps> = ({ pbOnline = false, onClose, onAuthenticated }) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [birthYear, setBirthYear] = useState(2013);
  const [track, setTrack] = useState<Track>('senior');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        try {
          const auth = await loginPocketBase(email.trim(), password);
          const rec = auth.record as Record<string, unknown>;
          await onAuthenticated({
            id: String(rec.id),
            email: String(rec.email),
            name: String(rec.name || email.split('@')[0]),
            role: (rec.role as UserAccount['role']) || 'kid',
            track: (rec.track as Track) || 'senior',
            birth_year: Number(rec.birth_year || 2013),
          });
          onClose();
          return;
        } catch (err) {
          if (pbOnline) {
            setError(err instanceof Error ? `登录失败：${err.message}` : '邮箱或密码不正确');
            return;
          }
          // 仅在无运行中的 PocketBase 时允许离线本地账号体验
          if (!email.trim()) {
            setError('请输入邮箱地址');
            return;
          }
          await onAuthenticated({
            id: `local-${Date.now()}`,
            email: email.trim(),
            name: email.split('@')[0] || '新同学',
            role: 'kid',
            track,
            birth_year: birthYear,
          });
          onClose();
          return;
        }
      } else {
        if (!name.trim() || !email.trim() || password.length < 6) {
          setError('请填写姓名、邮箱和至少 6 位密码');
          return;
        }
        try {
          const auth = await registerPocketBase({
            email: email.trim(),
            password,
            name: name.trim(),
            role: 'kid',
            track,
            birth_year: birthYear,
          });
          const rec = auth.record as Record<string, unknown>;
          await onAuthenticated({
            id: String(rec.id),
            email: String(rec.email),
            name: String(rec.name),
            role: 'kid',
            track,
            birth_year: birthYear,
          });
          onClose();
          return;
        } catch (err) {
          if (pbOnline) {
            setError(err instanceof Error ? `注册失败：${err.message}` : '注册失败，请检查输入');
            return;
          }
          await onAuthenticated({
            id: `local-kid-${Date.now()}`,
            email: email.trim(),
            name: name.trim(),
            role: 'kid',
            track,
            birth_year: birthYear,
          });
          onClose();
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} data-testid="auth-modal">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 className="h2">{mode === 'login' ? '登录源点少年工作台' : '注册新账号'}</h2>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            关闭
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'login' ? 'btn-ink' : 'btn-outline'}`}
            onClick={() => setMode('login')}
          >
            登录
          </button>
          <button
            type="button"
            className={`btn btn-sm ${mode === 'register' ? 'btn-ink' : 'btn-outline'}`}
            onClick={() => setMode('register')}
          >
            注册新同学
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {mode === 'register' && (
            <>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="xs muted">姓名 / 昵称</span>
                <input
                  type="text"
                  className="field-input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="比如：林小满"
                  required
                />
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="xs muted">出生年份</span>
                  <input
                    type="number"
                    className="field-input"
                    min={2009}
                    max={2019}
                    value={birthYear}
                    onChange={(e) => setBirthYear(Number(e.target.value))}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span className="xs muted">初始工作台档位</span>
                  <select
                    className="field-input"
                    value={track}
                    onChange={(e) => setTrack(e.target.value as Track)}
                  >
                    {TRACK_OPTIONS.map((cfg) => (
                      <option key={cfg.track} value={cfg.track}>
                        {cfg.label}（{cfg.age_range.min}–{cfg.age_range.max} 岁）
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          )}

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="xs muted">邮箱</span>
            <input
              type="email"
              className="field-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="kid@yuandian.local"
              data-testid="auth-email-input"
              required
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="xs muted">密码</span>
            <input
              type="password"
              className="field-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="至少 6 位"
              data-testid="auth-password-input"
              required
            />
          </label>

          {error && <div className="chip chip-caution" data-testid="auth-error">{error}</div>}

          <button type="submit" className="btn btn-primary" disabled={busy} data-testid="auth-submit-btn">
            {busy ? '处理中…' : mode === 'login' ? '登录进入工作台' : '完成注册并建项'}
          </button>
        </form>
      </div>
    </div>
  );
};
