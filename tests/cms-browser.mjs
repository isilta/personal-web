import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import YAML from 'yaml';

// The picker is the only substituted CMS API. Chromium owns the disposable filesystem.
const source = {};
for (const name of ['site', 'pages', 'research', 'publications']) {
  source[`settings/${name}.yaml`] = await readFile(`settings/${name}.yaml`, 'utf8');
}
const common = { topic: 'Testing', summary: 'Original summary', date: '2025-03-04T12:34:56.789Z', order: 12 };
const seeded = {
  'blog/editor-report': { ...common, title: 'Existing report', status: 'published', paper: 'doga', editorial: 'Preserve me' },
  'artwork/editor-work': { ...common, title: 'Existing work', status: 'published', media: [{ file: 'wave-mobile-light.webp', alt: 'Test wave', label: 'Day' }] },
  'artwork/editor-review': { ...common, title: 'Existing review', status: 'sample', review: { kind: 'book', work: 'Test book', credit: 'Editor', label: 'Review' } },
  'photography/editor-photo': { title: 'Existing photo', status: 'draft', alt: 'Photo alt', image: './reference-illustration.webp', credit: 'Editor', location: 'Local', focalPoint: '20% 40%' },
};
const body = '## Original heading\n\nRetain this **Markdown**.';
for (const [id, metadata] of Object.entries(seeded)) {
  source[`src/content/${id}.md`] = `---\n${YAML.stringify(metadata)}---\n\n${body}\n`;
}
const root = 'tools/editor';
await build({ root, logLevel: 'error' });
const server = await preview({ root, preview: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
const origin = new URL(server.resolvedUrls.local[0]).origin;
const sandbox = await mkdtemp(join(tmpdir(), 'ink-cms-'));
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 2300 } });
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on('pageerror', error => errors.push(error.stack ?? error.message));
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  await page.goto(origin);
  await page.evaluate(async files => {
    const root = await navigator.storage.getDirectory();
    for (const [path, text] of Object.entries(files)) {
      let dir = root;
      const parts = path.split('/');
      const name = parts.pop();
      for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
      const file = await dir.getFileHandle(name, { create: true });
      const stream = await file.createWritable();
      await stream.write(text);
      await stream.close();
    }
    window.showDirectoryPicker = async () => root;
  }, { '.git/HEAD': 'ref: refs/heads/main', ...source });
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
  await page.getByRole('button', { name: 'Work with Local Repository' }).click();
  const field = label => page.getByLabel(label, { exact: true }).first();
  const open = async (group, title) => {
    await page.getByText(group, { exact: true }).first().click();
    await page.getByText(title, { exact: true }).first().click();
  };
  const save = async () => {
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await page.waitForURL(/#\/collections\/[^/]+$/);
  };
  const saved = path => page.evaluate(async path => {
    let dir = await navigator.storage.getDirectory();
    const parts = path.split('/');
    const name = parts.pop();
    for (const part of parts) dir = await dir.getDirectoryHandle(part);
    return (await (await dir.getFileHandle(name)).getFile()).text();
  }, path);
  const savedBytes = path => page.evaluate(async path => {
    let dir = await navigator.storage.getDirectory();
    const parts = path.split('/');
    const name = parts.pop();
    for (const part of parts) dir = await dir.getDirectoryHandle(part);
    return Array.from(new Uint8Array(await (await dir.getFileHandle(name)).getFile().then(file => file.arrayBuffer())));
  }, path);
  const output = {};
  for (const [label, fields] of Object.entries({
    Blog: { Topic: 'Testing', Summary: 'Draft post' },
    Artwork: { Topic: 'Testing', Summary: 'Draft artwork', Status: 'published' },
    Photography: { 'Alt text': 'New photo', Status: 'published' },
  })) {
    await open(label, 'New');
    await field('Title').fill(`New ${label}`);
    assert.ok(await page.getByRole('radio', { name: 'draft', exact: true }).isChecked());
    for (const [name, value] of Object.entries(fields)) {
      if (name === 'Status') await page.getByRole('radio', { name: value, exact: true }).click();
      else await field(name).fill(value);
    }
    if (label === 'Artwork') {
      const mediaList = page.locator('section[data-field-type="list"]').first();
      await mediaList.getByRole('button', { name: 'Set Value' }).click();
      await mediaList.getByRole('button', { name: /Add/ }).click();
      const picker = page.locator('section[data-field-type="file"] input[type="file"]').first();
      await picker.setInputFiles({ name: 'new-art.png', mimeType: 'image/png', buffer: png });
      await mediaList.getByRole('button', { name: /Edit Metadata/ }).waitFor();
      await field('Alt text').fill('New artwork image');
    }
    if (label === 'Photography') {
      const picker = page.locator('section[data-field-type="image"] input[type="file"]').first();
      await picker.setInputFiles({ name: 'new-photo.png', mimeType: 'image/png', buffer: png });
      await page.locator('section[data-field-type="image"] img').first().waitFor();
    }
    await save();
    const path = `src/content/${label.toLowerCase()}/new-${label.toLowerCase()}.md`;
    output[path] = await saved(path);
    if (label === 'Photography') {
      const [, frontmatter] = output[path].split(/^---\s*$/m);
      const metadata = YAML.parse(frontmatter);
      assert.equal(metadata.image, './uploads/new-photo.png');
      const photoBytes = await savedBytes('src/content/photography/uploads/new-photo.png');
      assert.deepEqual(Buffer.from(photoBytes), png);
      output['src/content/photography/uploads/new-photo.png'] = Buffer.from(photoBytes);
    } else if (label === 'Artwork') {
      const [, frontmatter] = output[path].split(/^---\s*$/m);
      const metadata = YAML.parse(frontmatter);
      assert.equal(metadata.status, 'published');
      assert.deepEqual(metadata.media, [{ file: 'new-art.png', alt: 'New artwork image' }]);
      const artworkBytes = await savedBytes('public/assets/art/new-art.png');
      assert.deepEqual(Buffer.from(artworkBytes), png);
      output['public/assets/art/new-art.png'] = Buffer.from(artworkBytes);
    } else assert.match(output[path], /^status: draft$/m);
  }
  await open('Photography', 'New Photography — published');
  await page.getByRole('button', { name: /Edit Metadata/ }).click();
  const metadataDialog = page.locator('[role="dialog"]');
  const tagInput = metadataDialog.getByRole('textbox', { name: 'New Tag' });
  await tagInput.fill('ocean');
  await metadataDialog.getByRole('button', { name: 'Add Tag' }).click();
  await metadataDialog.getByRole('button', { name: 'Done', exact: true }).click();
  await metadataDialog.waitFor({ state: 'hidden' });
  const sidecarPath = '.sveltia/media/src/content/photography/uploads/new-photo.png.json';
  await save();
  output[sidecarPath] = await saved(sidecarPath);
  assert.deepEqual(JSON.parse(output[sidecarPath]).tags, ['ocean']);
  // A fresh document has no picker stub. Sveltia must reopen the granted folder on its own.
  await page.reload();
  await open('Photography', 'New Photography — published');
  await page.getByRole('button', { name: /Edit Metadata/ }).click();
  const reopenedMetadata = page.locator('[role="dialog"]');
  await reopenedMetadata.getByText('ocean', { exact: true }).waitFor();
  await reopenedMetadata.press('Escape');
  await reopenedMetadata.waitFor({ state: 'hidden' });
  await field('Alt text').fill('Tagged new photo');
  await save();
  for (const [id, original] of Object.entries(seeded)) {
    const group = id.split('/')[0];
    await open(group[0].toUpperCase() + group.slice(1), `${original.title} — ${original.status}`);
    const key = group === 'photography' ? 'alt' : 'summary';
    await field(key === 'alt' ? 'Alt text' : 'Summary').fill(`Edited ${original.title}`);
    if (group === 'blog') {
      const editor = page.locator('[contenteditable=true]').first();
      await editor.press('Control+End');
      await editor.press('Enter');
      await page.keyboard.type('Written in the local editor.');
    }
    await save();
    const path = `src/content/${id}.md`;
    output[path] = await saved(path);
    const [, frontmatter, markdown] = output[path].split(/^---\s*$/m);
    assert.deepEqual(YAML.parse(frontmatter), { ...original, [key]: `Edited ${original.title}` });
    assert(markdown.trim().startsWith(body), `Markdown changed in ${id}: ${markdown}`);
    if (group === 'blog') assert.match(markdown, /Written in the local editor\./);
  }
  for (const [id, title, label, key] of [
    ['site', 'Site settings', 'Name', 'name'], ['pages', 'Page copy', 'Blog title', 'blogTitle'],
    ['research', 'Research entries', 'Title', 'title'], ['publications', 'Publications', 'Summary', 'summary'],
  ]) {
    await open('Settings', title);
    await field(label).fill(`Edited ${id}`);
    await save();
    const path = `settings/${id}.yaml`;
    output[path] = await saved(path);
    const expected = YAML.parse(source[path]);
    (Array.isArray(expected) ? expected[0] : expected)[key] = `Edited ${id}`;
    const actual = YAML.parse(output[path]);
    assert.deepEqual(actual, expected);
  }
  assert.deepEqual(errors, []);
  // Rebuild a copy, never the editor's working directory or a developer's real drafts.
  for (const path of ['src', 'settings', 'public', 'astro.config.mjs', 'tsconfig.json', 'package.json', 'package-lock.json']) {
    await cp(path, join(sandbox, path), { recursive: true });
  }
  // Astro resolves virtual component styles relative to this installation's project root.
  execFileSync(process.execPath, [process.env.npm_execpath, 'ci', '--prefer-offline', '--no-audit', '--no-fund'], { cwd: sandbox, stdio: 'inherit' });
  for (const [path, content] of Object.entries(output)) {
    await mkdir(join(sandbox, path, '..'), { recursive: true });
    await writeFile(join(sandbox, path), content);
  }
  execFileSync(process.execPath, ['node_modules/astro/bin/astro.mjs', 'build', '--base', '/isiltakan/'], { cwd: sandbox, stdio: 'inherit' });
  const html = path => readFile(join(sandbox, 'dist', path, 'index.html'), 'utf8');
  assert.match(await html('blog/editor-report'), /Written in the local editor\./);
  assert.match(await html('artwork/editor-work'), /\/isiltakan\/assets\/art\/wave-mobile-light.webp/);
  assert.match(await html('artwork/new-artwork'), /\/isiltakan\/assets\/art\/new-art\.png/);
  assert.match(await html('photography/new-photography'), /new-photo\.[a-zA-Z0-9_-]+\.webp/);
  assert.deepEqual(await readFile(join(sandbox, 'dist/assets/art/new-art.png')), png);
  await assert.rejects(readFile(join(sandbox, 'dist', sidecarPath)), { code: 'ENOENT' });
  assert.match(await html('blog'), /Edited pages/);
  assert.doesNotMatch(await html('blog'), /Existing work|Existing review|New Blog/);
  assert.doesNotMatch(await html('artwork'), /Existing report|Existing review/);
  console.log('Offline CMS saves, Markdown and YAML preservation, draft privacy and Astro rendering passed.');
} finally {
  await browser?.close();
  await server.close();
  await rm(sandbox, { recursive: true, force: true });
}
