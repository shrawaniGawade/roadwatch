'use client';

import { Languages } from 'lucide-react';
import { locales, localeNames, useTranslation, type Locale } from '@/lib/i18n';

/** Small language selector. Changing it persists a cookie and only touches
 * strings wired through `t()`; it does not navigate or reload the page. */
export default function LanguageSwitcher() {
  const { locale, setLocale, t } = useTranslation();
  return (
    <label className="language-switcher">
      <Languages size={15} aria-hidden />
      <span className="sr-only">{t('shell.language')}</span>
      <select
        aria-label={t('shell.language')}
        value={locale}
        onChange={(event) => setLocale(event.target.value as Locale)}
      >
        {locales.map((code) => (
          <option key={code} value={code}>
            {localeNames[code]}
          </option>
        ))}
      </select>
    </label>
  );
}
