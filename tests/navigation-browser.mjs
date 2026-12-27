import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const root = process.cwd();
const basePath = process.env.BASE_PATH ?? '/';
const siteUrl = (route = '/') => `http://127.0.0.1:4181${basePath}${route.startsWith('/') ? route.slice(1) : route}`;
const server = http.createServer((request, response) => {
  let pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  if (basePath !== '/' && pathname.startsWith(basePath)) pathname = pathname.slice(basePath.length - 1);
  let file = path.join(root, 'dist', pathname);
  if (pathname.endsWith('/')) file = path.join(file, 'index.html');
  if (!file.startsWith(path.join(root, 'dist')) || !fs.existsSync(file)) { response.writeHead(404).end(); return; }
  const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.xml': 'application/xml' };
  response.setHeader('content-type', mime[path.extname(file)] ?? 'application/octet-stream');
  fs.createReadStream(file).pipe(response);
});
let browser;
try {
  await new Promise((resolve) => server.listen(4181, '127.0.0.1', resolve));
  browser = await chromium.launch({ headless: true });

  const bootstrap = await browser.newPage({ viewport: { width: 390, height: 850 } });
  await bootstrap.emulateMedia({ colorScheme: 'dark' });
  await bootstrap.addInitScript(() => localStorage.setItem('theme', 'light'));
  await bootstrap.route('**/*.js', (route) => route.abort());
  await bootstrap.goto(siteUrl('/'), { waitUntil: 'domcontentloaded' });
  if (await bootstrap.locator('html').getAttribute('data-theme') !== 'light') throw new Error('stored light theme did not win before module scripts');
  if (await bootstrap.locator('body').evaluate((body) => getComputedStyle(body).backgroundColor) === 'rgb(20, 20, 20)') throw new Error('stored light theme painted dark while modules were held');
  await bootstrap.close();

  const reverseBootstrap = await browser.newPage();
  await reverseBootstrap.emulateMedia({ colorScheme: 'light' });
  await reverseBootstrap.addInitScript(() => localStorage.setItem('theme', 'dark'));
  await reverseBootstrap.route('**/*.js', (route) => route.abort());
  await reverseBootstrap.goto(siteUrl('/'), { waitUntil: 'domcontentloaded' });
  if (await reverseBootstrap.locator('html').getAttribute('data-theme') !== 'dark') throw new Error('stored dark theme did not win over system light before module scripts');
  await reverseBootstrap.close();

  const system = await browser.newPage();
  await system.emulateMedia({ colorScheme: 'dark' });
  await system.addInitScript(() => localStorage.removeItem('theme'));
  await system.route('**/*.js', (route) => route.abort());
  await system.goto(siteUrl('/'), { waitUntil: 'domcontentloaded' });
  if (await system.locator('html').getAttribute('data-theme') !== 'dark') throw new Error('system dark preference was not applied before module scripts');
  await system.close();

  const page = await browser.newPage({ viewport: { width: 1240, height: 900 } });
  await page.addInitScript(() => {
    const nativeSet = window.setInterval.bind(window);
    const nativeClear = window.clearInterval.bind(window);
    const active = new Set();
    window.setInterval = (handler, timeout, ...args) => {
      const id = nativeSet(handler, timeout, ...args);
      if (timeout === 1000) active.add(id);
      return id;
    };
    window.clearInterval = (id) => { if (id !== undefined) active.delete(id); return nativeClear(id); };
    Object.defineProperty(window, '__activeClockTimers', { get: () => active.size });
  });
  await page.goto(siteUrl('/'));
  await page.evaluate(() => { window.__rootIdentity = document.documentElement; });
  await page.getByRole('button', { name: 'Lights off' }).click();
  if (await page.locator('html').getAttribute('data-theme') !== 'dark') throw new Error('theme toggle did not set dark');
  await page.getByRole('link', { name: 'About', exact: true }).click();
  await page.waitForURL('**/about/');
  await page.waitForFunction(() => window.__activeClockTimers === 1);
  if (!(await page.evaluate(() => window.__rootIdentity === document.documentElement))) throw new Error('internal navigation replaced the document instead of using ClientRouter');
  if (await page.locator('html').getAttribute('data-theme') !== 'dark') throw new Error('theme was lost on an Astro route swap');
  const firstTimerCount = await page.evaluate(() => window.__activeClockTimers); if (firstTimerCount !== 1) throw new Error(`clock interval count after navigation: ${firstTimerCount}`);
  await page.getByRole('link', { name: 'Publications', exact: true }).click();
  await page.waitForURL('**/publications/');
  await page.waitForFunction(() => window.__activeClockTimers === 1);
  await page.locator('[data-filter="all"]').click();
  const laterTimerCount = await page.evaluate(() => window.__activeClockTimers); if (laterTimerCount !== 1) throw new Error(`clock interval count after repeated navigation: ${laterTimerCount}`);
  await page.goBack();
  await page.waitForURL('**/about/');
  await page.goBack();
  await page.waitForURL(new RegExp(`${basePath.replaceAll('/', '\\/')}?$`));
  if (await page.locator('html').getAttribute('data-theme') !== 'dark') throw new Error('theme was lost on browser back navigation');
  await page.getByRole('button', { name: 'Next research project' }).click();
  if (!(await page.locator('.slide').nth(1).isVisible())) throw new Error('carousel did not reinitialize after a route round trip');
  const before = await page.locator('.counter').getAttribute('datetime');
  await page.waitForTimeout(1200);
  const after = await page.locator('.counter').getAttribute('datetime');
  if (before === after) throw new Error('clock stopped ticking after client navigation');
  await page.close();

  const blockedStorage = await browser.newPage({ viewport: { width: 1240, height: 900 } });
  await blockedStorage.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage blocked'); } }));
  await blockedStorage.goto(siteUrl('/'));
  await blockedStorage.getByRole('button', { name: 'Lights off' }).click();
  if (await blockedStorage.locator('html').getAttribute('data-theme') !== 'dark') throw new Error('manual theme did not apply when storage throws');
  await blockedStorage.getByRole('link', { name: 'About', exact: true }).click();
  await blockedStorage.waitForURL('**/about/');
  if (await blockedStorage.locator('html').getAttribute('data-theme') !== 'dark') throw new Error('manual theme was reset after a route swap when storage throws');
  await blockedStorage.getByRole('link', { name: 'Home', exact: true }).click();
  await blockedStorage.waitForURL(new RegExp(`${basePath.replaceAll('/', '\\/')}?$`));
  if (await blockedStorage.locator('html').getAttribute('data-theme') !== 'dark') throw new Error('manual theme was reset after a second route swap with blocked storage');
  await blockedStorage.close();

  const reduced = await browser.newPage();
  await reduced.emulateMedia({ reducedMotion: 'reduce' });
  await reduced.goto(siteUrl('/blog/'));
  if (await reduced.locator('.page-main').evaluate((element) => getComputedStyle(element).viewTransitionName) !== 'none') throw new Error('reduced-motion preference did not disable page transition');
  await reduced.close();
  console.log(`ClientRouter, pre-paint theme bootstrap, theme persistence, clock lifecycle, back/forward, reinitialized controls and reduced-motion checks passed at base ${basePath}.`);
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve(undefined)));
}
