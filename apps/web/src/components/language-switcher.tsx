'use client';

import { Languages } from 'lucide-react';
import { locales, localeNames, useTranslation, type Locale } from '@/lib/i18n';

/** Small language selector. Changing it persists a cookie and only touches
 * strings wired through `t()`; it does not navigate or reload the page. */
export default function LanguageSwitcher() {
  const { locale, setLocale } = useTranslation();
  // This control's own accessible name must stay fixed in English. If it were
  // translated, switching to Marathi would rename the only control that can
  // switch back — a user (or a test) who does not read the new language would
  // no longer be able to find it by its label.
  return (
    <label className="language-switcher">
      <Languages size={15} aria-hidden />
      <span className="sr-only">Language</span>
      <select
        aria-label="Language"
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
