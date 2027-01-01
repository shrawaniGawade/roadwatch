import type { Metadata, Viewport } from 'next';
// @fontsource/inter is not installed in this workspace; Manrope is used instead.
import '@fontsource/manrope/400.css';
import '@fontsource/manrope/500.css';
import '@fontsource/manrope/600.css';
import '@fontsource/manrope/700.css';
import '@fontsource/manrope/800.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';
import './analytics.css';
import './features.css';
import { LocaleProvider } from '@/lib/i18n';
import ServiceWorkerRegister from '@/components/sw-register';

export const metadata: Metadata = {
  title: { default: 'RoadWatch — Road condition intelligence', template: '%s | RoadWatch' },
  description: 'Inspect road conditions, review evidence, and coordinate verified maintenance.',
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { themeColor: '#192c49' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <LocaleProvider>{children}</LocaleProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
