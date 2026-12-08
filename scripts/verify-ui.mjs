// Demo visual verification: logs in, visits each section, captures screenshots
// and reports browser console errors. Not part of the application.
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';

const env = readFileSync('.env', 'utf8');
const email = env.match(/^ADMIN_EMAIL=(.*)$/m)[1].trim();
const password = env.match(/^ADMIN_PASSWORD=(.*)$/m)[1].trim();

const target = process.argv[2] || 'all';
const sections =
  target === 'all'
    ? ['reports', 'detection', 'overview', 'defects', 'maintenance']
    : target.split(',');

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('favicon')) errors.push('console: ' + m.text());
});

await page.goto('http://localhost:3000/login', { waitUntil: 'domcontentloaded' });
await page.fill('input[name="email"]', email);
await page.fill('input[name="password"]', password);
await page.locator('button.login-submit:not([disabled])').waitFor({ timeout: 30000 });
await page.click('button.login-submit');
await page.waitForTimeout(7000);

for (const section of sections) {
  await page.goto(`http://localhost:3000/${section}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(4500);
  await page.screenshot({ path: `docs/screenshots/${section}.png`, fullPage: true });
  console.log(`${section}: ${page.url()}`);
}

// mobile check on the dashboard
await page.setViewportSize({ width: 390, height: 844 });
await page.goto('http://localhost:3000/reports', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(4000);
await page.screenshot({ path: 'docs/screenshots/mobile-reports.png' });

console.log('Errors:', errors.length ? errors.slice(0, 8) : 'none');
await browser.close();
