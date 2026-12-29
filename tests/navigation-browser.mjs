import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';
import { feedEntries } from './content-inventory.mjs';

const root = process.cwd();
const basePath = process.env.BASE_PATH ?? '/';
const siteUrl = (route = '/') => `http://127.0.0.1:4181${basePath}${route.startsWith('/') ? route.slice(1) : route}`;
const server = http.createServer((request, response) => {
  let pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  if (basePath !== '/' && pathname.startsWith(basePath)) pathname = pathname.slice(basePath.length - 1);
  let file = path.join(root, 'dist', pathname);
  if (pathname.endsWith('/')) file = path.join(file, 'index.html');
  if (!file.startsWith(path.join(root, 'dist')) || !fs.existsSync(file)) { response.writeHead(404).end(); return; }
  const mime = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webp': 'image/webp', '.png': 'image/png', '.xml': 'application/rss+xml; charset=utf-8' };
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

  // Simulate Cloudflare's edge rewrite on both full requests and ClientRouter fetches.
  // The decoder visits only the current document, then removes its own script tag.
  const protectedPage = await browser.newPage();
  const decoder = '/cdn-cgi/scripts/fixture/cloudflare-static/email-decode.min.js';
  const address = 'contact@example.test';
  await protectedPage.route(`**${decoder}`, route => route.fulfill({
    contentType: 'application/javascript',
    body: `(() => {
      const link = document.querySelector('a[href^="/cdn-cgi/l/email-protection"]');
      link.href = 'mailto:${address}';
      link.textContent = '${address}';
      document.currentScript.remove();
    })();`,
  }));
  for (const routeName of ['contact', 'cv']) {
    await protectedPage.route(siteUrl(`/${routeName}/`), async route => {
      const response = await route.fetch();
      const body = (await response.text())
        .replace(/<a href="mailto:[^"]+">[^<]+<\/a>/, '<a href="/cdn-cgi/l/email-protection#fixture"><span data-cfemail="fixture">[email protected]</span></a>')
        .replace('</body>', `<script defer src="${decoder}"></script></body>`);
      await route.fulfill({ response, body });
    });
  }
  await protectedPage.goto(siteUrl('/contact/'));
  const checkEmail = async (routeName) => {
    await protectedPage.waitForURL(siteUrl(`/${routeName}/`));
    const email = protectedPage.locator(`main a[href="mailto:${address}"]`);
    await email.waitFor({ timeout: 3500 });
    if (await email.innerText() !== address || await protectedPage.locator('[data-cfemail]').count()) {
      throw new Error(`Protected email was not restored on ${routeName}`);
    }
  };
  await checkEmail('contact');
  const originalRoot = await protectedPage.evaluateHandle(() => document.documentElement);
  await protectedPage.locator('.tab.t-cv').click();
  await checkEmail('cv');
  await protectedPage.locator('.tab.t-contact').click();
  await checkEmail('contact');
  await protectedPage.goBack();
  await checkEmail('cv');
  await protectedPage.goForward();
  await checkEmail('contact');
  if (!await originalRoot.evaluate(root => root === document.documentElement)) throw new Error('Email links forced a full reload');
  await protectedPage.close();

  const feedPage = await browser.newPage();
  await feedPage.goto(siteUrl('/blog/'));
  // Intercept the destination so this exercises real tab behavior without external traffic.
  const credit = feedPage.locator('.base a[href="https://gokay.biz/"]');
  await feedPage.context().route('https://gokay.biz/', route => route.fulfill({ contentType: 'text/html', body: 'Credit' }));
  const [externalTab] = await Promise.all([feedPage.waitForEvent('popup'), credit.click()]);
  await externalTab.waitForLoadState();
  if (externalTab.url() !== 'https://gokay.biz/' || await externalTab.evaluate(() => window.opener !== null) ||
      feedPage.url() !== siteUrl('/blog/')) throw new Error('External link did not open an isolated tab');
  await externalTab.close();
  const feedResponsePromise = feedPage.waitForResponse((response) => response.url().endsWith('/rss.xml'));
  await feedPage.getByRole('link', { name: 'RSS', exact: true }).click();
  await feedPage.waitForURL('**/rss.xml');
  const feedResponse = await feedResponsePromise;
  const feedXml = await feedResponse.text();
  const feed = await feedPage.evaluate((xml) => { const document = new DOMParser().parseFromString(xml, 'application/xml'); return { title: document.querySelector('channel > title')?.textContent, items: [...document.querySelectorAll('channel > item')].map((item) => ({ title: item.querySelector('title')?.textContent, guid: item.querySelector('guid')?.textContent })), parserError: document.querySelector('parsererror')?.textContent }; }, feedXml);
  if (feedResponse.status() !== 200 || !feedResponse.headers()['content-type']?.startsWith('application/rss+xml')) throw new Error(`RSS HTTP response: ${feedResponse.status()} ${feedResponse.headers()['content-type']}`);
  if (!feed.title || feed.parserError) throw new Error(`RSS XML parse failed: ${feed.parserError ?? 'missing channel title'}`);
  if (!feed.title?.includes('Blog and Artwork') || !feed.items.some((item) => item.title?.includes('Karolinska Institutet'))) throw new Error('RSS document did not parse with published blog and external entries');
  const expectedTitles = feedEntries().map(entry => entry.title);
  if (feed.items.length !== expectedTitles.length || feed.items.some((item, index) => item.title !== expectedTitles[index])) {
    throw new Error('RSS items do not match the published entries in chronological order');
  }
  await feedPage.close();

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

  const visualTransition = await browser.newPage({ viewport: { width: 768, height: 900 } });
  await visualTransition.addInitScript(() => {
    const native = document.startViewTransition.bind(document);
    document.startViewTransition = (...args) => {
      const active = native(...args);
      window.__lastViewTransition = active;
      return active;
    };
  });
  await visualTransition.goto(siteUrl('/blog/'));
  // Slow motion is test-only so pixels can be inspected while the native transition is active.
  await visualTransition.addStyleTag({ content: '::view-transition-new(page-main){animation-duration:800ms!important}' });
  const visualClick = visualTransition.locator('a[href$="/blog/example-research-note/"]').last().click();
  await visualTransition.waitForFunction(() => window.__lastViewTransition);
  const activeTransition = await visualTransition.evaluateHandle(() => window.__lastViewTransition);
  await activeTransition.evaluate((viewTransition) => viewTransition.ready);
  await visualTransition.waitForURL('**/blog/example-research-note/');
  const frame = await visualTransition.screenshot({ animations: 'allow' });
  const headingBox = await visualTransition.locator('.page-main h1').boundingBox();
  const visibleHeadingPixels = await visualTransition.evaluate(async ({ base64, box }) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${base64}`)).blob());
    const canvas = document.createElement('canvas');
    canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
    const pixels = context.getImageData(Math.max(0, Math.floor(box.x)), Math.max(0, Math.floor(box.y)), Math.ceil(box.width), Math.ceil(box.height)).data;
    const colors = new Set(); let nonBackground = 0;
    const background = [...pixels.slice(0, 3)];
    for (let i = 0; i < pixels.length; i += 4) {
      const color = `${pixels[i]},${pixels[i + 1]},${pixels[i + 2]}`; colors.add(color);
      if (Math.abs(pixels[i] - background[0]) + Math.abs(pixels[i + 1] - background[1]) + Math.abs(pixels[i + 2] - background[2]) > 24) nonBackground++;
    }
    return { colors: colors.size, nonBackground };
  }, { base64: frame.toString('base64'), box: headingBox });
  if (visibleHeadingPixels.colors < 4 || visibleHeadingPixels.nonBackground < 50) throw new Error(`incoming heading pixels absent during active transition: ${JSON.stringify(visibleHeadingPixels)}`);
  await visualClick;
  await activeTransition.evaluate((viewTransition) => viewTransition.finished);
  await visualTransition.close();

  const transition = await browser.newPage({ viewport: { width: 390, height: 600 } });
  await transition.goto(siteUrl('/blog/'));
  const transitionRules = await transition.evaluate(() => ({
    rootGroup: getComputedStyle(document.documentElement, '::view-transition-group(root)').animationName,
    rootOld: getComputedStyle(document.documentElement, '::view-transition-old(root)').animationName,
    contentGroup: getComputedStyle(document.querySelector('.page-main'), '::view-transition-group(page-main)').animationName,
    contentOldOpacity: getComputedStyle(document.querySelector('.page-main'), '::view-transition-old(page-main)').opacity,
    contentNewAnimation: getComputedStyle(document.querySelector('.page-main'), '::view-transition-new(page-main)').animationName,
    contentNewTransform: getComputedStyle(document.querySelector('.page-main'), '::view-transition-new(page-main)').transform,
  }));
  if (transitionRules.rootGroup !== 'none' || transitionRules.rootOld !== 'none' || transitionRules.contentGroup !== 'none' || transitionRules.contentOldOpacity !== '0' || transitionRules.contentNewAnimation !== 'page-in' || transitionRules.contentNewTransform !== 'none') throw new Error(`unexpected transition ownership: ${JSON.stringify(transitionRules)}`);
  await transition.getByRole('link', { name: 'Artwork', exact: true }).click();
  await transition.waitForURL('**/artwork/');
  await transition.getByRole('link', { name: 'Home', exact: true }).click();
  await transition.waitForURL(new RegExp(`${basePath.replaceAll('/', '\\/')}?$`));
  if (!(await transition.locator('.page-main').isVisible())) throw new Error('rapid consecutive navigation left the incoming content hidden');
  await transition.locator('.menu a[href$="/blog/"]').focus();
  await transition.keyboard.press('Enter');
  await transition.waitForURL('**/blog/');
  const settledHistory = await browser.newPage({ viewport: { width: 390, height: 600 } });
  await settledHistory.addInitScript(() => {
    const native = document.startViewTransition?.bind(document);
    if (native) document.startViewTransition = (...args) => {
      const active = native(...args);
      window.__lastViewTransition = active;
      return active;
    };
  });
  await settledHistory.goto(siteUrl('/blog/'));
  await settledHistory.evaluate(() => document.fonts.ready);
  if (!settledHistory.url().endsWith('/blog/') || !(await settledHistory.locator('.blogpost').count())) throw new Error('history trace did not render Blog before scrolling');
  const articleLink = settledHistory.locator('a[href$="/blog/example-research-note/"]').last();
  await articleLink.scrollIntoViewIfNeeded();
  const departure = await settledHistory.evaluate(() => ({
    scrollY, maxScroll: document.documentElement.scrollHeight - innerHeight,
    state: history.state, pathname: location.pathname,
    rendered: Boolean(document.querySelector('.blogpost')),
  }));
  if (departure.scrollY < 80 || departure.maxScroll < departure.scrollY) throw new Error(`history trace lacks a genuine Blog scroll position: ${JSON.stringify(departure)}`);
  const articlePageLoad = settledHistory.evaluate(() => new Promise((resolve) => {
    const handler = () => {
      if (location.pathname.endsWith('/blog/example-research-note/')) {
        document.removeEventListener('astro:page-load', handler);
        resolve({ pathname: location.pathname, scrollY, rendered: Boolean(document.querySelector('.tutorial')) });
      }
    };
    document.addEventListener('astro:page-load', handler);
  }));
  await articleLink.click();
  await settledHistory.waitForURL('**/blog/example-research-note/');
  const articleLifecycle = await articlePageLoad;
  await settledHistory.evaluate(() => document.fonts.ready);
  const articleTransition = await settledHistory.evaluate(async () => {
    if (window.__lastViewTransition) await window.__lastViewTransition.finished;
    return { pathname: location.pathname, rendered: Boolean(document.querySelector('.tutorial')) };
  });
  if (!articleLifecycle.rendered || !articleTransition.rendered || !articleTransition.pathname.endsWith('/blog/example-research-note/')) throw new Error(`article route did not settle with expected content: ${JSON.stringify({ articleLifecycle, articleTransition })}`);
  const blogPageLoad = settledHistory.evaluate(() => new Promise((resolve) => {
    const handler = () => {
      if (location.pathname.endsWith('/blog/')) {
        document.removeEventListener('astro:page-load', handler);
        resolve({ pathname: location.pathname, scrollY, state: history.state, maxScroll: document.documentElement.scrollHeight - innerHeight, rendered: Boolean(document.querySelector('.blogpost')) });
      }
    };
    document.addEventListener('astro:page-load', handler);
  }));
  await settledHistory.goBack();
  await settledHistory.waitForURL('**/blog/');
  const returned = await blogPageLoad;
  await settledHistory.evaluate(() => document.fonts.ready);
  const returnedTransition = await settledHistory.evaluate(async () => {
    if (window.__lastViewTransition) await window.__lastViewTransition.finished;
    return { pathname: location.pathname, scrollY, state: history.state, rendered: Boolean(document.querySelector('.blogpost')) };
  });
  if (!returned.rendered || !returnedTransition.rendered || !returnedTransition.pathname.endsWith('/blog/')) throw new Error(`Back route did not settle with Blog content: ${JSON.stringify({ returned, returnedTransition })}`);
  if (Math.abs(returnedTransition.scrollY - departure.scrollY) > 2) throw new Error(`back scroll restoration mismatch (departure ${JSON.stringify(departure)}, article ${JSON.stringify(articleLifecycle)}, returned ${JSON.stringify(returned)}, settled ${JSON.stringify(returnedTransition)})`);
  if (returnedTransition.scrollY < 80 || returnedTransition.scrollY > returned.maxScroll) throw new Error(`returned Blog scroll is not genuinely nonzero/in-range: departure ${JSON.stringify(departure)}, return ${JSON.stringify(returnedTransition)}`);
  await settledHistory.close();
  await transition.locator('a[href$="/blog/example-research-note/"]').last().click();
  await transition.waitForURL('**/blog/example-research-note/');
  await transition.locator('.contents a[href^="#"]').first().click();
  await transition.waitForFunction(() => location.hash.length > 1);
  if (!(await transition.evaluate(() => { const target = document.querySelector(location.hash); return Boolean(target && target.getBoundingClientRect().top < innerHeight); }))) throw new Error('internal article anchor did not navigate to its target');
  await transition.close();

  const noNativeTransition = await browser.newPage();
  await noNativeTransition.addInitScript(() => { Object.defineProperty(document, 'startViewTransition', { configurable: true, value: undefined }); });
  await noNativeTransition.goto(siteUrl('/blog/'));
  await noNativeTransition.getByRole('link', { name: 'Artwork', exact: true }).click();
  await noNativeTransition.waitForURL('**/artwork/');
  if (!(await noNativeTransition.locator('.page-main').isVisible())) throw new Error('unsupported View Transition API fallback failed navigation');
  await noNativeTransition.close();

  const reduced = await browser.newPage({ viewport: { width: 390, height: 850 } });
  await reduced.emulateMedia({ reducedMotion: 'reduce' });
  await reduced.goto(siteUrl('/blog/'));
  if (await reduced.locator('.page-main').evaluate((element) => getComputedStyle(element).viewTransitionName) !== 'none') throw new Error('reduced-motion preference did not disable page transition');
  const home = reduced.getByRole('link', { name: 'Home', exact: true });
  await home.click();
  await reduced.waitForURL(siteUrl('/'));
  await reduced.locator('.lamp:not([hidden])').waitFor();
  const note = reduced.locator('.tardis-note');
  const historyLength = await reduced.evaluate(() => history.length);
  for (let i = 0; i < 3; i++) await home.press('Enter');
  if (await note.isVisible()) throw new Error('Home surprise appeared before the fourth knock');
  await home.press('Enter');
  await note.waitFor({ state: 'visible', timeout: 3000 });
  if (await note.evaluate(element => getComputedStyle(element).animationName !== 'none')) throw new Error('Home surprise ignored reduced motion');
  if (await reduced.evaluate(() => history.length) !== historyLength) throw new Error('Knocks added history entries');
  await reduced.keyboard.press('Escape');
  if (await note.isVisible()) throw new Error('Escape did not dismiss the Home surprise');
  await reduced.close();
  console.log(`ClientRouter, pre-paint theme bootstrap, theme persistence, clock lifecycle, back/forward, reinitialized controls and transition ownership/fallback/reduced-motion checks passed at base ${basePath}.`);
} finally {
  await browser?.close();
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve(undefined)));
}
