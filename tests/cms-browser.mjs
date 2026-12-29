import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { buildEditor } from '../tools/editor/build.mjs';
import { createWorkspaceServer } from '../tools/editor/workspace-server.mjs';
import YAML from 'yaml';

// Sveltia must use the temporary project on disk, even in a fresh browser profile.
const source = {};
for (const name of ['site', 'pages', 'research', 'publications', 'categories']) {
  source[`settings/${name}.yaml`] = await readFile(`settings/${name}.yaml`, 'utf8');
}
const fixturePublications = YAML.parse(source['settings/publications.yaml']);
for (let index = 0; index < 12; index++) fixturePublications.push({
  ...fixturePublications[0], id: `cms-search-fixture-${index + 1}`, year: 2020 + index,
  title: `Temporary CMS search fixture ${index + 1}`,
});
source['settings/publications.yaml'] = YAML.stringify(fixturePublications);
const common = { topic: 'Paper notes', summary: 'Original summary', date: '2025-03-04T12:34:56.789Z', order: 12 };
const seeded = {
  'blog/editor-report': { ...common, written: '2024-01-02', updated: '2025-03-05', title: 'Existing report', status: 'published', paper: 'doga', editorial: 'Preserve me' },
  'blog/baseline': { ...common, topic: 'Spatial biology', title: 'Draft baseline', status: 'draft' },
  'blog/tokyo': { ...common, topic: 'Lab visit', title: 'Tokyo report', status: 'published' },
  'artwork/editor-work': { ...common, topic: 'AI illustration', title: 'Existing work', status: 'published', media: [{ file: 'wave-mobile-light.webp', alt: 'Test wave', label: 'Day' }] },
  'artwork/editor-review': { ...common, topic: 'Book review', title: 'Existing review', status: 'published', review: { kind: 'book', work: 'Test book', credit: 'Editor', label: 'Review' } },
  'artwork/editor-plain-note': { ...common, topic: 'AI illustration', title: 'Plain note', status: 'draft' },
  'artwork/editor-empty-media': { ...common, topic: 'AI illustration', title: 'Empty media note', status: 'draft', media: [] },
  'photography/editor-photo': { title: 'Existing photo', status: 'draft', alt: 'Photo alt', image: './reference-illustration.webp', credit: 'Editor', location: 'Local', focalPoint: '20% 40%' },
};
const body = '## Original heading\n\nRetain this **Markdown**.\n\n![Body asset](/assets/art/wave-mobile-light.webp)';
for (const [id, metadata] of Object.entries(seeded)) {
  source[`src/content/${id}.md`] = `---\n${YAML.stringify(metadata)}---\n\n${body}\n`;
}
const deletions = [
  ['Blog', 'blog/delete-post', seeded['blog/editor-report']],
  ['Gallery', 'artwork/delete-gallery', seeded['artwork/editor-work']],
  ['Reviews & notes', 'artwork/delete-note', seeded['artwork/editor-plain-note']],
  ['Photography', 'photography/delete-photo', { ...seeded['photography/editor-photo'], image: './unshared.webp' }],
];
for (const [label, id, data] of deletions) {
  source[`src/content/${id}.md`] = `---\n${YAML.stringify({ ...data, title: 'Remove ' + label })}---\n\n${body}\n`;
}
const sandbox = await mkdtemp(join(tmpdir(), 'ink-cms-'));
const project = join(sandbox, 'project');
const staticRoot = join(sandbox, 'editor');
const server = createWorkspaceServer({ projectRoot: project, staticRoot });
let browser;
try {
  for (const [path, content] of Object.entries(source)) {
    await mkdir(join(project, path, '..'), { recursive: true });
    await writeFile(join(project, path), content);
  }
  for (const path of ['public/assets/art/wave-mobile-light.webp', 'src/content/photography/reference-illustration.webp']) {
    await cp(path, join(project, path));
  }
  const photoImage = 'src/content/photography/reference-illustration.webp';
  const unsharedImage = join(project, 'src/content/photography/unshared.webp');
  await cp(photoImage, unsharedImage);
  await buildEditor(staticRoot);
  const address = await server.listen();
  const origin = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 2300 } });
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on('pageerror', error => errors.push(error.stack ?? error.message));

  await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  let pickerCalls = 0;
  await page.exposeFunction('unexpectedPicker', () => { pickerCalls++; });
  await page.addInitScript(() => {
    // Simulate a browser that enabled Git commits before the workspace stopped offering it.
    if (!localStorage.getItem('sveltia-cms.prefs')) {
      localStorage.setItem('sveltia-cms.prefs', JSON.stringify({
        localGitCommits: true, apiKeys: { openai: 'retained-test-value' },
      }));
    }
    window.showDirectoryPicker = async () => {
      await window.unexpectedPicker();
      throw new Error('Unexpected directory picker');
    };
  });
  await page.goto(origin);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC', 'base64');
  try { await page.getByRole('tree', { name: 'Collection List' }).getByText('Blog', { exact: true }).waitFor(); }
  catch (error) { throw new Error(`CMS collections did not initialize: ${await page.locator('body').innerText().then(text => text.slice(-1800))}; page errors: ${errors.join(' | ')}`, { cause: error }); }
  await page.getByRole('button', { name: 'Show Account Menu' }).click();
  await page.getByText('Settings', { exact: true }).filter({ visible: true }).last().click();
  await page.getByText('Developer', { exact: true }).click();
  await page.getByRole('switch', { name: 'Enable Developer Mode' }).waitFor();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('sveltia-cms.prefs'))?.localGitCommits === false);
  assert.equal(await page.getByRole('switch', { name: 'Commit Changes to Git' }).count(), 0);
  assert(await page.evaluate(() => JSON.parse(localStorage.getItem('sveltia-cms.prefs')).apiKeys.openai === 'retained-test-value'));
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  const field = label => page.getByLabel(label, { exact: true }).first();
  await page.getByRole('tree', { name: 'Collection List' }).getByText('Gallery', { exact: true }).click();
  await page.getByText('Existing work — published', { exact: true }).waitFor();
  const galleryListing = await page.locator('body').innerText();
  assert.match(galleryListing, /Existing work/);
  assert.doesNotMatch(galleryListing, /Existing review|Plain note|Empty media note/);
  await page.getByRole('tree', { name: 'Collection List' }).getByText('Reviews & notes', { exact: true }).click();
  await page.getByText('Existing review — published', { exact: true }).waitFor();
  const notesListing = await page.locator('body').innerText();
  assert.match(notesListing, /Existing review/);
  assert.match(notesListing, /Plain note/);
  assert.match(notesListing, /Empty media note/);
  assert.doesNotMatch(notesListing, /Existing work/);
  const open = async (group, title) => {
    if (group === 'Artwork') group = title.startsWith('Existing review') ? 'Reviews & notes' : 'Gallery';
    await page.getByRole('tree', { name: 'Collection List' }).getByText(group, { exact: true }).click();
    await page.getByText(title, { exact: true }).first().click();
  };

  // Intercept the provider APIs, not fetch: Chromium still enforces the real editor CSP.
  const text = 'Offline assistant reply';
  const chat = [{ choices: [{ delta: { content: text }, finish_reason: 'stop' }] }];
  const providers = [
    {
      label: 'Anthropic Claude', id: 'anthropic', key: 'sk-ant-api03-' + 'x'.repeat(48),
      endpoint: 'https://api.anthropic.com/v1/messages', header: 'x-api-key',
      events: [{ delta: { type: 'text_delta', text } }, { delta: { stop_reason: 'end_turn' } }],
    },
    {
      label: 'DeepSeek', id: 'deepseek', key: 'sk-' + 'x'.repeat(32),
      endpoint: 'https://api.deepseek.com/chat/completions', events: chat,
    },
    {
      label: 'Google Gemini', id: 'google-ai', key: 'AIza' + 'x'.repeat(35),
      endpoint: /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/[^/]+:streamGenerateContent\?alt=sse$/,
      header: 'x-goog-api-key',
      events: [{ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] }],
    },
    {
      label: 'Mistral', id: 'mistral', key: 'x'.repeat(32),
      endpoint: 'https://api.mistral.ai/v1/chat/completions', events: chat,
    },
    {
      label: 'OpenAI GPT', id: 'openai', key: 'sk-' + 'x'.repeat(48),
      endpoint: 'https://api.openai.com/v1/responses',
      events: [
        { type: 'response.output_text.delta', delta: text, output_index: 0 },
        { type: 'response.completed', response: { output_text: text } },
      ],
    },
  ];
  for (const { label, id, key, endpoint, header, events } of providers) {
    // Separate profiles ensure the assistant can only select the provider under test.
    const ai = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const unexpected = [];
    let authenticated = false;
    await ai.route('**/*', route => {
      const request = route.request();
      if (new URL(request.url()).origin === origin && request.method() === 'GET') return route.continue();
      unexpected.push(new URL(request.url()).pathname);
      return route.abort();
    });
    await ai.route(endpoint, route => {
      const request = route.request();
      const credential = request.headers()[header ?? 'authorization'];
      authenticated = request.method() === 'POST' && credential === (header ? key : `Bearer ${key}`);
      return route.fulfill({
        headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'text/event-stream',
        body: events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''),
      });
    });
    await ai.goto(origin);
    await ai.getByRole('button', { name: 'Show Account Menu' }).click();
    await ai.getByText('Settings', { exact: true }).filter({ visible: true }).last().click();
    await ai.getByText('AI', { exact: true }).click();
    await ai.getByRole('textbox', { name: new RegExp(`${label}.*API Key`) }).fill(key);
    await ai.getByRole('button', { name: 'Close', exact: true }).click();
    await ai.waitForFunction(({ id, key }) => JSON.parse(localStorage.getItem('sveltia-cms.prefs'))?.apiKeys?.[id] === key, { id, key });
    await ai.getByText('Draft baseline — draft', { exact: true }).first().click();
    await ai.locator('button[aria-label="AI Assistant"]').click();
    await ai.getByRole('textbox', { name: 'Message', exact: true }).fill('Reply OK');
    await ai.locator('button[aria-label="Send"]').click();
    await ai.getByText(text, { exact: true }).waitFor();
    assert(authenticated, label);
    assert.deepEqual(unexpected, [], label);
    await ai.close();
  }

  await open('Artwork', 'Existing review — published');
  await page.locator('section[data-field-type="markdown"]').getByRole('button', { name: 'Image', exact: true }).click();
  const pickerDialog = page.getByRole('dialog');
  // Intercept the two provider APIs, not the picker. Chromium still enforces the editor CSP.
  const headers = { 'Access-Control-Allow-Origin': '*' };
  await page.route('https://picsum.photos/v2/list?*', route => route.fulfill({
    headers, json: [{ id: route.request().url().match(/page=(\d+)/)?.[1], width: 900, height: 600 }],
  }));
  await page.route('https://commons.wikimedia.org/w/api.php?*', route => route.fulfill({
    headers, json: { query: { pages: [{
      pageid: 42, title: 'File:Fixture.jpg', index: 1,
      imageinfo: [{
        thumburl: 'https://thumb.wikimedia.org/1920px-Fixture.jpg',
        descriptionurl: 'https://commons.wikimedia.org/wiki/File:Fixture.jpg',
        extmetadata: { LicenseShortName: { value: 'CC0' } },
      }],
    }] } },
  }));
  for (const [provider, host] of [['Lorem Picsum', 'picsum.photos'], ['Wikimedia Commons', 'thumb.wikimedia.org']]) {
    await page.route(`https://${host}/**`, route => route.request().resourceType() === 'image'
      ? route.fulfill({ contentType: 'image/png', body: png, headers }) : route.fallback());
    await pickerDialog.getByText(provider, { exact: true }).click();
    const preview = pickerDialog.locator(`img[src^="https://${host}/"]`).first();
    await preview.waitFor();
    await preview.evaluate(image => image.decode());
  }
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  for (const host of ['picsum.photos', 'fastly.picsum.photos', 'commons.wikimedia.org', 'upload.wikimedia.org', 'thumb.wikimedia.org']) assert(csp.includes(`https://${host}`));
  await pickerDialog.getByText('Global Assets', { exact: true }).click();
  await pickerDialog.getByText('wave-mobile-light.webp', { exact: true }).waitFor();
  assert.match(await pickerDialog.innerText(), /wave-mobile-light\.webp/);
  await pickerDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  const save = async () => {
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    try { await page.waitForURL(/#\/collections\/[^/]+$/); }
    catch (error) { throw new Error(`Save did not return to collection list: ${await page.locator('#workspace-error').textContent().catch(() => '')}; ${await page.locator('body').innerText().then(text => text.slice(-1200))}`, { cause: error }); }
  };
  await page.goto(origin);
  await page.getByRole('tree', { name: 'Collection List' }).getByText('Blog', { exact: true }).waitFor();
  const saved = path => readFile(join(project, path), 'utf8');
  const savedBytes = async path => Array.from(await readFile(join(project, path)));
  const output = {};
  for (const [label, fields] of Object.entries({
    Blog: { Topic: 'Paper notes', Summary: 'Draft post', Publication: 'The DoGA Consortium Atlas' },
    Artwork: { Topic: 'AI illustration', Summary: 'Draft artwork', Status: 'published' },
    Photography: { 'Alt text': 'New photo', Status: 'published' },
  })) {
    await open(label, 'New');
    await field('Title').fill(`New ${label}`);
    assert.ok(await page.getByRole('radio', { name: 'draft', exact: true }).isChecked());
    for (const [name, value] of Object.entries(fields)) {
      if (name === 'Status') await page.getByRole('radio', { name: value, exact: true }).click();
      else if (name === 'Topic') {
        await field(name).click();
        await page.getByText(value, { exact: true }).last().click();
      } else if (name === 'Publication') {
        const relation = page.locator('section[data-field-type="relation"]').filter({ hasText: name }).last();
        await relation.getByRole('button', { name: 'Set Value' }).click();
        await field(name).click();
        await page.getByText(/DoGA Consortium Atlas/, { exact: false }).last().waitFor({ state: 'visible' });
        const options = page.getByRole('option');
        const unrelated = options.filter({ hasText: 'Temporary CMS search fixture' }).first();
        await unrelated.waitFor({ state: 'visible' });
        await page.getByRole('searchbox', { name: 'Filter Options' }).last().fill('enhancers');
        await unrelated.waitFor({ state: 'hidden' });
        const matchingOption = options.filter({ hasText: value });
        await matchingOption.click();
      } else await field(name).fill(value);
    }
    if (label === 'Artwork') {
      const mediaList = page.locator('section[data-field-type="list"]').first();
      if (await mediaList.getByRole('button', { name: 'Set Value' }).count()) await mediaList.getByRole('button', { name: 'Set Value' }).click();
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
    } else {
      assert.match(output[path], /^status: draft$/m);
      const metadata = YAML.parse(output[path].split(/^---\s*$/m)[1]);
      assert.equal(metadata.paper, 'doga');
      assert.equal(metadata.topic, 'Paper notes');
    }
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
  // The new document must read the previously saved tag from disk.
  await page.reload();
  await open('Photography', 'New Photography — published');
  await page.getByRole('button', { name: /Edit Metadata/ }).click();
  const reopenedMetadata = page.locator('[role="dialog"]');
  await reopenedMetadata.getByText('ocean', { exact: true }).waitFor();
  await reopenedMetadata.press('Escape');
  await reopenedMetadata.waitFor({ state: 'hidden' });
  await field('Alt text').fill('Tagged new photo');
  await save();
  // Create a published note, insert an existing Global Asset through the Body picker, then save it.
  await open('Reviews & notes', 'New');
  await field('Title').fill('Body image note');
  await field('Topic').click();
  await page.getByText('AI illustration', { exact: true }).last().click();
  await field('Summary').fill('A body image picker round-trip.');
  await page.getByRole('radio', { name: 'published', exact: true }).click();
  const bodyField = page.locator('section[data-field-type="markdown"]');
  if (await bodyField.getByRole('button', { name: 'Set Value' }).count()) await bodyField.getByRole('button', { name: 'Set Value' }).click();
  const bodyEditor = bodyField.locator('[contenteditable=true]').first();
  await bodyEditor.click();
  await page.keyboard.type('A saved note with a shared image.');
  await bodyField.getByRole('button', { name: 'Image', exact: true }).click();
  const bodyPicker = page.getByRole('dialog');
  await bodyPicker.getByText('Global Assets', { exact: true }).click();
  await bodyPicker.getByText('wave-mobile-light.webp', { exact: true }).click();
  await bodyPicker.getByRole('button', { name: 'Insert', exact: true }).click();
  await page.getByLabel('Alt Text', { exact: true }).first().fill('Test landscape');
  await field('Summary').click();
  await bodyEditor.locator('img').first().evaluate(image => image.decode());
  await save();
  const bodyImagePath = 'src/content/artwork/body-image-note.md';
  output[bodyImagePath] = await saved(bodyImagePath);
  assert.match(output[bodyImagePath], /!\[Test landscape\]\(\/assets\/art\/wave-mobile-light\.webp\)/);
  for (const [id, original] of Object.entries(seeded)) {
    if (id.endsWith('editor-plain-note') || id.endsWith('editor-empty-media')) continue;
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
    if (id === 'pages') {
      await field('About report').click();
      await page.getByText('Existing report — published', { exact: true }).last().waitFor({ state: 'visible' });
      await page.getByText('Existing report — published', { exact: true }).last().click();
    }
    await save();
    if (id === 'pages') {
      await open('Settings', 'Page copy');
      await page.getByText('Existing report — published', { exact: true }).last().waitFor({ state: 'visible' });
      await field('About report label').fill('Saved slug round-trip');
      await save();
    }
    const path = `settings/${id}.yaml`;
    output[path] = await saved(path);
    const expected = YAML.parse(source[path]);
    (Array.isArray(expected) ? expected[0] : expected)[key] = `Edited ${id}`;
    if (id === 'pages') {
      (Array.isArray(expected) ? expected[0] : expected).aboutReport = 'editor-report';
      (Array.isArray(expected) ? expected[0] : expected).aboutReportLabel = 'Saved slug round-trip';
    }
    const actual = YAML.parse(output[path]);
    assert.deepEqual(actual, expected);
  }
  // Create an external-only post with explicit independent dates and no Markdown body.
  await open('Blog', 'New');
  await field('Title').fill('External link fixture');
  await field('Topic').click();
  await page.getByText('Paper notes', { exact: true }).last().click();
  await field('Summary').fill('A link-only CMS fixture.');
  await page.getByRole('radio', { name: 'published', exact: true }).click();
  const linkField = page.locator('section[data-field-type="string"]').filter({ hasText: 'Link-only URL' }).last();
  await linkField.getByRole('button', { name: 'Set Value' }).click();
  await field('Link-only URL').fill('https://example.org/external-report');
  for (const label of ['Written date', 'Published date', 'Updated date']) {
    const dateSection = page.locator('section').filter({ hasText: label }).last();
    await dateSection.getByRole('button', { name: 'Set Value' }).click();
  }
  await field('Written date').fill('2024-02-03');
  await field('Published date').fill('2025-03-04');
  await field('Updated date').fill('2025-03-05');
  await save();
  const linkPath = 'src/content/blog/external-link-fixture.md';
  output[linkPath] = await saved(linkPath);
  const linkDoc = YAML.parse(output[linkPath].split(/^---\s*$/m)[1]);
  assert.equal(linkDoc.url, 'https://example.org/external-report');
  assert.equal(linkDoc.written, '2024-02-03');
  assert.equal(linkDoc.date, '2025-03-04');
  assert.equal(linkDoc.updated, '2025-03-05');
  assert.equal(output[linkPath].split(/^---\s*$/m)[2].trim(), '');
  // The confirmation dialog must remove only the chosen Markdown file, not shared assets.
  for (const [label, id, data] of deletions) {
    const file = `src/content/${id}.md`;
    const title = `Remove ${label} — ${data.status}`;
    await open(label, title);
    await field('Title').waitFor();
    assert.equal(await page.getByRole('radio', { name: 'sample', exact: true }).count(), 0);
    const requestDelete = async () => {
      await page.getByRole('button', { name: 'Show Editor Options' }).click();
      await page.getByText('Delete', { exact: true }).last().click();
      await page.getByText('Delete Entry', { exact: true }).waitFor();
    };
    await requestDelete();
    await page.getByRole('button', { name: 'Cancel', exact: true }).last().click();
    assert.equal(await saved(file), source[file]);
    await requestDelete();
    await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
    await page.waitForURL(/#\/collections\/[^/]+$/);
    await assert.rejects(saved(file), { code: 'ENOENT' });
    await page.reload();
    await page.getByRole('tree').getByText(label, { exact: true }).waitFor();
    assert.equal(await page.getByText(title, { exact: true }).count(), 0);
  }
  assert.deepEqual(await readFile(unsharedImage), await readFile(photoImage));
  const sharedImage = 'public/assets/art/wave-mobile-light.webp';
  assert.deepEqual(await readFile(join(project, sharedImage)), await readFile(sharedImage));
  // Editable category lists persist independently and feed searchable topic relations.
  await open('Settings', 'Categories');
  const categoryList = page.locator('section[data-field-type="list"]').first();
  await categoryList.getByRole('button', { name: /Add/ }).click();
  await categoryList.locator('input').last().fill('CMS-added topic');
  await save();
  output['settings/categories.yaml'] = await saved('settings/categories.yaml');
  assert(YAML.parse(output['settings/categories.yaml']).blogTopics.includes('CMS-added topic'));
  // Verify a Settings change becomes a Blog choice, then reuse the entry for conflict coverage.
  await open('Blog', 'New Blog — draft');
  await field('Topic').click();
  await page.getByText('CMS-added topic', { exact: true }).last().waitFor();
  await page.getByText('CMS-added topic', { exact: true }).last().click();
  // An external edit must survive a stale save, with a visible message and no silent success.
  await field('Summary').fill('Stale edit');
  const external = output['src/content/blog/new-blog.md'].replace('Draft post', 'Edited on disk');
  await writeFile(join(project, 'src/content/blog/new-blog.md'), external);
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.locator('#workspace-error').filter({ hasText: 'changed on disk' }).waitFor();
  assert.equal(await saved('src/content/blog/new-blog.md'), external);
  assert.equal(pickerCalls, 0);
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
  const reportHtml = await html('blog/editor-report');
  assert.match(reportHtml, /Written in the local editor\./);
  assert.match(reportHtml, /Written <time datetime="2024-01-02T00:00:00\.000Z">January 2, 2024<\/time>/);
  assert.match(reportHtml, /Published <time datetime="2025-03-04T12:34:56\.789Z">March 4, 2025<\/time>/);
  assert.match(reportHtml, /Updated <time datetime="2025-03-05T00:00:00\.000Z">March 5, 2025<\/time>/);
  assert.match(reportHtml, /The DoGA Consortium Atlas of Canine Enhancers/);
  const blogIndex = await html('blog');
  assert.match(blogIndex, /href="https:\/\/example\.org\/external-report"/);
  assert.match(blogIndex, /External link fixture/);
  assert.match(blogIndex, /Updated <time datetime="2025-03-05T00:00:00\.000Z">March 5, 2025<\/time>/);
  await assert.rejects(readFile(join(sandbox, 'dist/blog/external-link-fixture/index.html')), { code: 'ENOENT' });
  const rss = await readFile(join(sandbox, 'dist/rss.xml'), 'utf8');
  assert.match(rss, /<link>https:\/\/example\.org\/external-report<\/link>/);
  assert.match(rss, /<pubDate>Tue, 04 Mar 2025 00:00:00 GMT<\/pubDate>/);
  assert.doesNotMatch(YAML.parse(output['settings/categories.yaml']).artworkTopics.join('|'), /CMS-added topic/);
  assert.match(await html('artwork/editor-work'), /\/isiltakan\/assets\/art\/wave-mobile-light.webp/);
  assert.match(await html('artwork/editor-review'), /\/isiltakan\/assets\/art\/wave-mobile-light.webp/);
  assert.match(await html('artwork/body-image-note'), /src="\/isiltakan\/assets\/art\/wave-mobile-light\.webp"/);
  assert.match(await html('artwork/new-artwork'), /\/isiltakan\/assets\/art\/new-art\.png/);
  assert.match(await html('photography/new-photography'), /new-photo\.[a-zA-Z0-9_-]+\.webp/);
  assert.deepEqual(await readFile(join(sandbox, 'dist/assets/art/new-art.png')), png);
  await assert.rejects(readFile(join(sandbox, 'dist', sidecarPath)), { code: 'ENOENT' });
  assert.match(await html('blog'), /Edited pages/);
  assert.doesNotMatch(await html('blog'), /Existing work|Existing review|New Blog/);
  assert.doesNotMatch(await html('artwork'), /Existing report/);
  assert.match(await html('artwork'), /Existing review/);
  execFileSync(process.execPath, ['node_modules/astro/bin/astro.mjs', 'build', '--base', '/'], { cwd: sandbox, stdio: 'inherit' });
  const rootReview = await readFile(join(sandbox, 'dist/artwork/editor-review/index.html'), 'utf8');
  assert.match(rootReview, /src="\/assets\/art\/wave-mobile-light\.webp"/);
  console.log('Offline CMS saves, Markdown and YAML preservation, draft privacy and Astro rendering passed.');
} finally {
  await browser?.close();
  if (server.server.listening) await server.close();
  await rm(sandbox, { recursive: true, force: true });
}
