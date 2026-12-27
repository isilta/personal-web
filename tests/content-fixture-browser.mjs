import { chromium } from 'playwright';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const blogFixture = path.join(root, 'src/content/blog/browser-fixture.md');
const draftFixture = path.join(root, 'src/content/blog/browser-draft.md');
const photoFixture = path.join(root, 'src/content/photography/browser-fixture.md');
const reviewFixture = path.join(root, 'src/content/artwork/browser-review-fixture.md');
const noteFixture = path.join(root, 'src/content/artwork/browser-note-fixture.md');
const artworkFixture = path.join(root, 'src/content/artwork/browser-media-fixture.md');
const bodyImage = path.join(root, 'src/content/blog/browser-body.webp');
const artworkImage = path.join(root, 'public/assets/art/browser-fixture.webp');
const articleReferenceFixture = path.join(root, 'src/content/blog/test-reference-two-numbers.md');
const fixturePaths = [blogFixture, draftFixture, photoFixture, reviewFixture, noteFixture, artworkFixture, bodyImage, artworkImage, articleReferenceFixture];
const sourceArticle = path.join(root, 'src/content/blog/two-numbers.md');
const basePath = process.env.BASE_PATH ?? '/';
const siteUrl = (route = '/') => `http://127.0.0.1:4180${basePath}${route.startsWith('/') ? route.slice(1) : route}`;
const runBuild = (base = '/') => {
  const result = spawnSync('npm', ['run', 'build'], { cwd: root, encoding: 'utf8', env: { ...process.env, ASTRO_BASE: base } });
  if (result.status !== 0) throw new Error(`fixture build failed\n${result.stdout}\n${result.stderr}`);
};
// Refuse collisions before entering cleanup, and own only files created here.
for (const file of fixturePaths) if (fs.existsSync(file)) throw new Error(`refusing to overwrite existing content source: ${file}`);
const createdPaths = [];
function writeFixture(file, content) {
  fs.writeFileSync(file, content, { flag: 'wx' });
  createdPaths.push(file);
}
let server;
let browser;
try {
  writeFixture(blogFixture, `---\ntitle: Fixture article with a deliberately long title for responsive layout\ntopic: Browser fixture\nsummary: Temporary browser-only published post used to test real local details.\nstatus: published\ndate: 2026-01-03\norder: 1\n---\n## Overview\nA paragraph with an [internal link](../../about/) that must resolve at the site root.\n\n![Fixture body image](./browser-body.webp)\n\n## Details\n- One list item\n- Another list item\n\n\`\`\`text\nfixture code\n\`\`\`\n\n| Field | Value |\n| --- | --- |\n| Example | Works |\n`);
  writeFixture(bodyImage, fs.readFileSync(path.join(root, 'public/assets/art/wave-mobile-light.webp')));
  writeFixture(draftFixture, `---\ntitle: Hidden browser fixture draft\ntopic: Browser fixture\nsummary: This must not appear in the generated archive.\nstatus: draft\n---\nPrivate test prose.\n`);
  writeFixture(photoFixture, `---\ntitle: Temporary media fixture\nalt: Temporary local fixture media asset, not a published photograph.\nimage: ./reference-illustration.webp\nstatus: published\ncaption: Temporary test caption.\ncredit: Temporary fixture asset\ndate: 2026-01-03\nlocation: Test location\nfocalPoint: 40% 50%\n---\nTemporary fixture page content.\n`);
  const mediaBytes = fs.readFileSync(path.join(root, 'public/assets/art/wave-mobile-light.webp'));
  writeFixture(artworkImage, mediaBytes);
  writeFixture(artworkFixture, `---\ntitle: Temporary dated artwork media fixture\ntopic: Browser fixture\nsummary: Artwork media and date verification.\nstatus: published\ndate: 2026-03-04\norder: 1\nmedia:\n  - file: browser-fixture.webp\n    alt: Temporary artwork fixture image\n  - file: browser-fixture.mp3\n    alt: Temporary audio fixture\n    label: Audio sample\n  - file: browser-fixture.mp4\n    alt: Temporary video fixture\n    label: Video sample\n---\nDistinctive artwork fixture body text.\n`);
  writeFixture(reviewFixture, `---\ntitle: Published browser review fixture\ntopic: Film review\nsummary: A published review summary for the Artwork column.\nstatus: published\norder: 1\nreview:\n  kind: film\n  work: A Test Film\n  credit: Directed by Test Director\n  label: "2026"\n---\nPublished fixture review body.\n`);
  writeFixture(noteFixture, `---\ntitle: Published plain artwork note fixture\ntopic: Sketchbook\nsummary: A note without optional review metadata.\nstatus: published\norder: 2\n---\nPublished plain note fixture body.\n`);
  const draftArticle = fs.readFileSync(sourceArticle, 'utf8');
  if (!/^status: draft$/m.test(draftArticle)) throw new Error('two-numbers source is not the expected protected draft');
  writeFixture(articleReferenceFixture, draftArticle.replace(/^status: draft$/m, 'status: published'));
  runBuild(basePath);
  server = http.createServer((request, response) => {
    let pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    if (basePath !== '/' && pathname.startsWith(basePath)) pathname = pathname.slice(basePath.length - 1);
    let file = path.join(root, 'dist', pathname);
    if (pathname.endsWith('/')) file = path.join(file, 'index.html');
    if (!file.startsWith(path.join(root, 'dist')) || !fs.existsSync(file)) { response.writeHead(404).end(); return; }
    const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff': 'font/woff', '.woff2': 'font/woff2', '.xml': 'application/xml' };
    response.setHeader('content-type', types[path.extname(file)] ?? 'application/octet-stream');
    fs.createReadStream(file).pipe(response);
  });
  await new Promise((resolve) => server.listen(4180, '127.0.0.1', resolve));
  browser = await chromium.launch({ headless: true });
  for (const width of [390, 1240]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.route('**/assets/art/browser-fixture.mp3', (route) => route.fulfill({ status: 204, contentType: 'audio/mpeg' }));
    await page.route('**/assets/art/browser-fixture.mp4', (route) => route.fulfill({ status: 204, contentType: 'video/mp4' }));
    const listing = await page.goto(siteUrl('/blog/'));
    const listingText = (await page.locator('.blogpost').allInnerTexts()).join(' ');
    // Include links inside collapsed topic archives, not just visible cards.
    const blogText = await page.locator('main').textContent();
    for (const title of ['Temporary media fixture', 'Temporary dated artwork media fixture', 'Published browser review fixture', 'Published plain artwork note fixture', 'Hidden browser fixture draft']) {
      if (blogText.includes(title)) throw new Error(`Unexpected entry in Blog or its topic archive: ${title}`);
    }
    if (listing?.status() !== 200 || !listingText.includes('Fixture article')) throw new Error('published local fixture is absent from blog listing');
    if (!(await page.locator('.blogpost h2').first().innerText()).includes('Fixture article')) throw new Error('newest dated fixture is not first in the Blog archive');
    await page.goto(siteUrl('/'));
    if (!(await page.locator('.newpost').innerText()).includes('Fixture article')) throw new Error('newest dated fixture was not selected for homepage Latest post');
    await page.goto(siteUrl('/blog/browser-fixture/'));
    if (!(await page.locator('.tutorial').innerText()).includes('fixture code')) throw new Error('local article body missing');
    if (!(await page.locator('.tutorial img').evaluate((image) => image.complete && image.naturalWidth > 0))) throw new Error('Markdown body image failed to load');
    if (await page.locator('.contents a').count() !== 2 || !(await page.locator('.tutorial table').count())) throw new Error('article headings/table were not rendered');
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error(`fixture article overflows at ${width}px`);
    const internalLink = page.locator('.tutorial a').filter({ hasText: 'internal link' });
    const internalHref = await internalLink.getAttribute('href');
    await internalLink.click();
    await page.waitForURL('**/about/');
    if (!page.url().endsWith('/about/')) throw new Error(`Markdown internal relative link ${internalHref} navigated to ${page.url()}`);
    await page.goto(siteUrl('/artwork/'));
    const artworkText = await page.locator('main').innerText();
    if (artworkText.includes('Fixture article with a deliberately long title')) throw new Error('Blog post appeared in Artwork');
    if (!artworkText.includes('Temporary media fixture')) throw new Error('published photo fixture missing from Artwork Gallery');
    if (!artworkText.includes('Published browser review fixture') || !artworkText.includes('A Test Film')) throw new Error('published review fixture missing from Reviews & notes');
    if (!artworkText.includes('Published plain artwork note fixture') || !artworkText.includes('A note without optional review metadata.')) throw new Error('plain artwork note missing from Reviews & notes');
    const plainNoteRead = page.locator('.art-reviews .art-entry').filter({ hasText: 'Published plain artwork note fixture' }).locator('.read');
    if (await plainNoteRead.getAttribute('aria-label') !== `${await plainNoteRead.innerText()} Published plain artwork note fixture`) throw new Error('plain artwork note visible and accessible read labels differ');
    const galleryPreview = page.locator('.art-gallery .art-entry').filter({ hasText: 'Temporary dated artwork media fixture' });
    if (await galleryPreview.locator('figcaption').count() !== 0 || await galleryPreview.locator('a.open-image').count() !== 0) throw new Error('gallery image preview includes detail-only caption or full-size link');
    if (artworkText.includes('Who gets to sit in the judge') || artworkText.includes('The city Calvino')) throw new Error('sample reviews leaked into Artwork');
    if (!artworkText.includes('Temporary dated artwork media fixture')) throw new Error('dated artwork media fixture missing');
    if (await page.locator('.art-reviews .art-entry').count() < 2) throw new Error('published fixture/example review cards missing');
    if (await page.locator('.art-gallery .photo-entry img').first().evaluate((image) => image.complete && image.naturalWidth > 0) === false) throw new Error('Artwork photo fixture image failed to load');
    await page.goto(siteUrl('/photography/'));
    if (!(await page.locator('.photo-card').innerText()).includes('Temporary media fixture')) throw new Error('published photo fixture missing from direct listing');
    if (await page.locator('.tab[aria-current="page"]').innerText() !== 'Artwork') throw new Error('photography route does not mark Artwork navigation current');
    await page.goto(siteUrl('/artwork/browser-media-fixture/'));
    if (!(await page.locator('.tutorial').innerText()).includes('Distinctive artwork fixture body text') || !(await page.locator('.postmeta').innerText()).includes('March 4, 2026')) throw new Error('artwork detail body/date missing');
    if (!(await page.locator('.tutorial img').evaluate((image) => image.complete && image.naturalWidth > 0))) throw new Error('artwork media fixture failed to load');
    if (await page.locator('.tutorial audio[controls][preload="metadata"]').count() !== 1 || await page.locator('.tutorial video[controls][preload="metadata"]').count() !== 1) throw new Error('artwork audio/video media controls missing');
    if (await page.locator('.tutorial audio, .tutorial video').evaluateAll((players) => players.some((player) => player.closest('a')))) throw new Error('artwork player is nested in a link');
    await page.goto(siteUrl('/blog/test-reference-two-numbers/'));
    if (!(await page.locator('.tutorial').innerText()).includes('You’d think I could answer that in one line.')) throw new Error('matched two-numbers article fixture body missing');
    if (!(await page.locator('.posthead h1').innerText()).includes('46,661 or 9,787') || await page.locator('.citation').count() !== 1) throw new Error('two-numbers reference title or paper relation missing');
    await page.screenshot({ path: `artifacts/output-two-numbers-${width}.png`, fullPage: true });
    const reference = await browser.newPage({ viewport: { width, height: 900 } });
    await reference.goto(pathToFileURL(path.join(root, 'references/site/two-numbers.html')).href);
    await reference.screenshot({ path: `artifacts/reference-two-numbers-${width}.png`, fullPage: true });
    await reference.close();
    await page.goto(siteUrl('/photography/browser-fixture/'));
    if (!(await page.locator('.photo-piece img').evaluate((image) => image.complete && image.naturalWidth > 0))) throw new Error('fixture photo image failed to load');
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) throw new Error(`fixture photo overflows at ${width}px`);
    if (width === 390) await page.screenshot({ path: 'artifacts/output-photo-fixture-390.png', fullPage: true });
    if (width === 1240) await page.screenshot({ path: 'artifacts/output-photo-fixture-1240.png', fullPage: true });
    await page.close();
  }
  const editedSource = fs.readFileSync(blogFixture, 'utf8')
    .replace('Temporary browser-only published post used to test real local details.', 'Edited fixture summary after a second authoring build.')
    .replace('## Overview', '## Overview\nEdited article body after rebuilding this Markdown file.');
  fs.writeFileSync(blogFixture, editedSource);
  runBuild(basePath);
  const edited = await browser.newPage({ viewport: { width: 390, height: 600 } });
  await edited.goto(siteUrl('/blog/'));
  if (!(await edited.locator('.blogpost').first().innerText()).includes('Edited fixture summary after a second authoring build.')) throw new Error('edited Markdown summary was not rebuilt into Blog listing');
  await edited.goto(siteUrl('/'));
  if (!(await edited.locator('.newpost').innerText()).includes('Fixture article')) throw new Error('edited dated fixture no longer appears as homepage Latest post');
  await edited.goto(siteUrl('/blog/browser-fixture/'));
  if (!(await edited.locator('.tutorial').innerText()).includes('Edited article body after rebuilding this Markdown file.')) throw new Error('edited Markdown body was not rebuilt into the detail page');
  if (!(await edited.locator('.tutorial img').evaluate((image) => image.complete && image.naturalWidth > 0))) throw new Error('edited Markdown body image failed to load');
  const feedResponse = await edited.goto(siteUrl('/rss.xml'));
  const feedText = await feedResponse.text();
  if (feedResponse.status() !== 200 || !feedText.includes('Edited fixture summary after a second authoring build.') || !feedText.includes('Sat, 03 Jan 2026')) throw new Error('edited fixture summary/date missing from RSS after rebuild');
  await edited.close();
  const nojs = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 390, height: 900 } });
  await nojs.goto(siteUrl('/blog/browser-fixture/'));
  if (!(await nojs.locator('.tutorial').innerText()).includes('fixture code')) throw new Error('no-JS article body absent');
  await nojs.screenshot({ path: 'artifacts/output-blog-fixture-390-nojs.png', fullPage: true });
  await nojs.goto(siteUrl('/photography/browser-fixture/'));
  if (!(await nojs.locator('.photo-piece img').evaluate((image) => image.complete && image.naturalWidth > 0))) throw new Error('no-JS fixture photo image failed to load');
  await nojs.close();
  console.log('Temporary published Blog/Artwork/photo/review fixtures, local body/media images and exact two-numbers draft copy passed at 390px and 1240px; production drafts excluded; no-JS local article passed.');
} finally {
  await browser?.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  for (const file of createdPaths) fs.rmSync(file, { force: true });
  runBuild('/');
}
