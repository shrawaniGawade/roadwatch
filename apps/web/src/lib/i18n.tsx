'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import en, { type DictionaryKey } from './dictionaries/en';
import mr from './dictionaries/mr';

export const locales = ['en', 'mr'] as const;
export type Locale = (typeof locales)[number];
export const localeNames: Record<Locale, string> = { en: 'English', mr: 'मराठी' };

const dictionaries: Record<Locale, Record<DictionaryKey, string>> = { en, mr };
const COOKIE = 'rw-locale';
const defaultLocale: Locale = 'en';

function isLocale(value: string | null | undefined): value is Locale {
  return !!value && (locales as readonly string[]).includes(value);
}

function readCookieLocale(): Locale {
  if (typeof document === 'undefined') return defaultLocale;
  const match = document.cookie.match(/(?:^|;\s*)rw-locale=([^;]+)/);
  const value = match ? decodeURIComponent(match[1]!) : null;
  return isLocale(value) ? value : defaultLocale;
}

type LocaleContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: DictionaryKey) => string;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

/**
 * Cookie-persisted UI language, scoped to the client shell only. This does not
 * restructure routes under a /[lang]/ segment: every existing URL keeps working
 * exactly as before, and only the strings wired through `t()` change.
 */
export function LocaleProvider({ children }: { children: ReactNode }) {
  // Start from the default on both server and first client render so hydration
  // matches, then sync from the cookie once mounted.
  const [locale, setLocaleState] = useState<Locale>(defaultLocale);
  useEffect(() => setLocaleState(readCookieLocale()), []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    if (typeof document !== 'undefined') {
      document.cookie = `${COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
    }
  }, []);

  const t = useCallback((key: DictionaryKey) => dictionaries[locale][key] ?? dictionaries.en[key], [
    locale,
  ]);

  const value = useMemo(() => ({ locale, setLocale, t }), [locale, setLocale, t]);
  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useTranslation() {
  const ctx = useContext(LocaleContext);
  if (!ctx) throw new Error('useTranslation must be used inside LocaleProvider');
  return ctx;
}
