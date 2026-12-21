import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Track } from '@contracts/tutor-api';

export type Locale = 'zh-CN' | 'en-US';
export type AudienceMode = 'explorer' | 'builder' | 'adult';

const LOCALE_STORAGE_KEY = 'yuandian:locale:v1';
const AUDIENCE_STORAGE_KEY = 'yuandian:audience_mode:v1';

function readInitialLocale(): Locale {
  if (typeof window === 'undefined') return 'zh-CN';
  try {
    const params = new URLSearchParams(window.location.search);
    const q = params.get('lang') || params.get('locale');
    if (q === 'en' || q === 'en-US') return 'en-US';
    if (q === 'zh' || q === 'zh-CN') return 'zh-CN';
    const stored = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (stored === 'en-US' || stored === 'zh-CN') return stored;
  } catch {
    // ignore storage errors
  }
  return 'zh-CN';
}

function readInitialAudienceMode(): AudienceMode {
  if (typeof window === 'undefined') return 'builder';
  try {
    const params = new URLSearchParams(window.location.search);
    const m = params.get('mode') || params.get('audience');
    if (m === 'explorer' || m === 'builder' || m === 'adult') return m;
    const stored = localStorage.getItem(AUDIENCE_STORAGE_KEY);
    if (stored === 'explorer' || stored === 'builder' || stored === 'adult') return stored;
  } catch {
    // ignore
  }
  return 'builder';
}

let currentLocaleState: Locale = readInitialLocale();
let currentAudienceState: AudienceMode = readInitialAudienceMode();

export function getCurrentLocale(): Locale {
  return currentLocaleState;
}

export function getCurrentAudienceMode(): AudienceMode {
  return currentAudienceState;
}

export function setStoredLocale(next: Locale): void {
  currentLocaleState = next;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
  }
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, next);
  } catch {
    // ignore
  }
}

export function setStoredAudienceMode(next: AudienceMode): void {
  currentAudienceState = next;
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-audience', next);
  }
  try {
    localStorage.setItem(AUDIENCE_STORAGE_KEY, next);
  } catch {
    // ignore
  }
}

export function normalizeTrack(raw?: unknown): Track {
  return raw === 'junior' || raw === 'track_a' ? 'junior' : 'senior';
}

export function audienceModeToTrack(mode: AudienceMode): Track {
  return mode === 'explorer' ? 'junior' : 'senior';
}

export function inferAudienceModeFromAccount(
  track?: unknown,
  birthYear?: number,
  role?: string,
): AudienceMode {
  if (
    track === 'adult' ||
    role === 'adult' ||
    (birthYear && new Date().getFullYear() - birthYear >= 18)
  ) {
    return 'adult';
  }
  return normalizeTrack(track) === 'junior' ? 'explorer' : 'builder';
}

export function trText(zh: string, en: string, locale: Locale = currentLocaleState): string {
  return locale === 'en-US' ? en : zh;
}

export interface AudienceModeMeta {
  id: AudienceMode;
  track: Track;
  ageLabelZh: string;
  ageLabelEn: string;
  shortZh: string;
  shortEn: string;
  titleZh: string;
  titleEn: string;
  subtitleZh: string;
  subtitleEn: string;
}

export const AUDIENCE_MODES: AudienceModeMeta[] = [
  {
    id: 'explorer',
    track: 'junior',
    ageLabelZh: '9–11 岁',
    ageLabelEn: 'Ages 9–11',
    shortZh: 'A 轨 · 启蒙造物',
    shortEn: 'Track A · Explorer',
    titleZh: 'A 轨（9–11 岁 · 启蒙造物）',
    titleEn: 'Track A (Ages 9–11 · Explorer)',
    subtitleZh: '单任务聚焦卡片、可视化引导与生活场景实证',
    subtitleEn: 'Single-card focus, visual scaffolds & everyday real-world validation',
  },
  {
    id: 'builder',
    track: 'senior',
    ageLabelZh: '12–15 岁',
    ageLabelEn: 'Ages 12–15',
    shortZh: 'B 轨 · 独立开发',
    shortEn: 'Track B · Builder',
    titleZh: 'B 轨（12–15 岁 · 独立开发）',
    titleEn: 'Track B (Ages 12–15 · Builder)',
    subtitleZh: '三栏工作室、规格驱动开发、完整代码透视与商业沙盘',
    subtitleEn: 'Three-column studio, spec-first builds, code X-ray & business sandbox',
  },
  {
    id: 'adult',
    track: 'senior',
    ageLabelZh: '18+ 成人',
    ageLabelEn: '18+ Adult',
    shortZh: '成人工作坊',
    shortEn: 'Adult Builder Studio',
    titleZh: '成人工作坊（Adult Builder Studio）',
    titleEn: 'Adult Builder Studio (18+)',
    subtitleZh: '专业平视文案、独立项目报告排版、完整财务推演与快速验证闭环',
    subtitleEn: 'Peer-level workflow, executive project portfolio, 12-month cashflow & rapid validation',
  },
];

export interface I18nContextValue {
  locale: Locale;
  isEn: boolean;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  tr: (zh: string, en: string) => string;
  audienceMode: AudienceMode;
  isAdult: boolean;
  setAudienceMode: (next: AudienceMode) => void;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'zh-CN',
  isEn: false,
  setLocale: () => {},
  toggleLocale: () => {},
  tr: (zh) => zh,
  audienceMode: 'builder',
  isAdult: false,
  setAudienceMode: () => {},
});

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [locale, setLocaleState] = useState<Locale>(() => readInitialLocale());
  const [audienceMode, setAudienceModeState] = useState<AudienceMode>(() => readInitialAudienceMode());

  useEffect(() => {
    setStoredLocale(locale);
  }, [locale]);

  useEffect(() => {
    setStoredAudienceMode(audienceMode);
  }, [audienceMode]);

  const setLocale = useCallback((next: Locale) => {
    setStoredLocale(next);
    setLocaleState(next);
  }, []);

  const toggleLocale = useCallback(() => {
    setLocaleState((prev) => {
      const next: Locale = prev === 'zh-CN' ? 'en-US' : 'zh-CN';
      setStoredLocale(next);
      return next;
    });
  }, []);

  const setAudienceMode = useCallback((next: AudienceMode) => {
    setStoredAudienceMode(next);
    setAudienceModeState(next);
  }, []);

  const tr = useCallback(
    (zh: string, en: string) => (locale === 'en-US' ? en : zh),
    [locale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      isEn: locale === 'en-US',
      setLocale,
      toggleLocale,
      tr,
      audienceMode,
      isAdult: audienceMode === 'adult',
      setAudienceMode,
    }),
    [locale, setLocale, toggleLocale, tr, audienceMode, setAudienceMode],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export const COLLAB_I18N_LABELS = {
  whiteboard: { zh: '协同白板', en: 'Whiteboard' },
  teamRoom: { zh: '小队会议', en: 'Team Room' },
  joinVoice: { zh: '加入语音讨论', en: 'Join Voice' },
  shareScreen: { zh: '共享屏幕', en: 'Share Screen' },
  followMyView: { zh: '带大家看我这里', en: 'Follow My View' },
  followMentor: { zh: '跟随老师视角', en: 'Follow Mentor' },
  sendToBuildBench: { zh: '把白板草图送进造物台', en: 'Send Sketch to Build Bench' },
} as const;
