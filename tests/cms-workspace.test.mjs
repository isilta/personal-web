import assert from 'node:assert/strict';
import { request } from 'node:http';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { createWorkspaceServer, isAllowedPath } from '../tools/editor/workspace-server.mjs';

async function workspace(t) {
  const root = await mkdtemp(join(tmpdir(), 'cms-workspace-'));
  const app = createWorkspaceServer({ projectRoot: root });
  t.after(async () => {
    if (app.server.listening) await app.close();
    await rm(root, { recursive: true, force: true });
  });
  const address = await app.listen();
  const origin = `http://127.0.0.1:${address.port}`;
  const base = `${origin}/__workspace`;
  const { token } = await (await fetch(`${base}/bootstrap`, { headers: { Connection: 'close' } })).json();
  const headers = { 'X-Workspace-Token': token };
  const get = path => fetch(`${base}/${path}`, { headers });
  const save = changes => fetch(`${base}/save`, {
    method: 'POST', headers: { ...headers, Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ changes }),
  });
  const put = async (path, data) => {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), data);
  };
  return { root, app, origin, base, headers, get, save, put };
}

const path = 'src/content/blog/new.md';
const write = (value, revision = null, target = path) => ({
  action: revision ? 'update' : 'create', path: target, revision, data: Buffer.from(value).toString('base64'),
});

test('only the configured entries, settings, media and matching metadata are in scope', () => {
  for (const name of ['../package.json', '.git/config', 'settings/../site.yaml', 'src/content/blog/x.html',
    'src/content/blog/sub/x.md', 'src/content/blog/uploads/x.js', 'src/content/photography/uploads/x.md',
    'public/assets/art/a.svg', 'src/content/blog/..\\other.md', 'src/content/blog/.hidden.md',
    '.sveltia/media/settings/site.yaml.json', 'public/assets/art/a.png:extra.png']) {
    assert.equal(isAllowedPath(name), false, name);
  }
  for (const name of ['settings/site.yaml', 'settings/categories.yaml', path, 'src/content/photography/uploads/photo.png',
    'public/assets/art/a.mp4', '.sveltia/media/src/content/blog/uploads/a.png.json']) {
    assert.equal(isAllowedPath(name), true, name);
  }
});

test('check host, browser origin, session and operation independently', async t => {
  const { base, headers, get } = await workspace(t);
  // Use native HTTP because fetch can silently replace a caller-supplied Host header.
  const status = await new Promise((resolve, reject) => {
    request(`${base}/bootstrap`, { headers: { Host: 'untrusted.invalid' } }, res => {
      res.resume();
      resolve(res.statusCode);
    }).on('error', reject).end();
  });
  assert.equal(status, 403);
  assert.equal((await fetch(`${base}/manifest`)).status, 403);
  assert.equal((await fetch(`${base}/manifest`, { headers: { 'X-Workspace-Token': 'wrong' } })).status, 403);
  for (const origin of [undefined, 'https://other.invalid']) {
    const requestHeaders = origin ? { ...headers, Origin: origin } : headers;
    assert.equal((await fetch(`${base}/save`, { headers: requestHeaders, method: 'POST' })).status, 403);
  }
  assert.equal((await get('manifest')).status, 200);
  assert.equal(isAllowedPath('settings/categories.yaml'), true);
  assert.equal(isAllowedPath('settings/other.yaml'), false);
  assert.equal((await get('file/.git/config')).status, 400);
});

test('existing beside-entry photo and its nested tag metadata are discoverable and readable', async t => {
  const { put, get, save } = await workspace(t);
  const photo = 'src/content/photography/reference-illustration.webp';
  const sidecar = `.sveltia/media/${photo}.json`;
  await put(photo, 'original photo');
  await put(sidecar, '{"tags":["blue"]}');
  const { files } = await (await get('manifest')).json();
  assert.deepEqual(files.map(f => f.path).sort(), [sidecar, photo]);
  assert.equal(files.find(f => f.path === photo).type, 'image/webp');
  assert.equal(await (await get(`file/${photo}`)).text(), 'original photo');
  const revision = files.find(f => f.path === sidecar).revision;
  assert.equal((await save([{ action: 'delete', path: sidecar, revision }])).status, 200);
  assert.equal((await get(`file/${sidecar}`)).status, 404);
  assert.equal(await (await get(`file/${photo}`)).text(), 'original photo');
});

test('reject invalid batches and stale changes before writing any file', async t => {
  const { root, put, save, get } = await workspace(t);
  await put(path, 'original');
  const { revision } = (await (await get('manifest')).json()).files[0];
  const edit = write('not saved', revision);
  for (const invalid of [write('bad', null, '../package.json'), edit, { action: 'delete', path: 'settings/site.yaml' }]) {
    assert.equal((await save([edit, invalid])).status, 400);
    assert.equal(await readFile(join(root, path), 'utf8'), 'original');
  }
  await put(path, 'external edit');
  assert.equal((await save([edit])).status, 409);
  assert.equal(await readFile(join(root, path), 'utf8'), 'external edit');
});

test('entry deletion requires the current revision and cannot remove settings', async t => {
  const { put, get, save } = await workspace(t);
  const art = 'src/content/artwork/work.md';
  const photo = 'src/content/photography/example.md';
  const settings = 'settings/site.yaml';
  const image = 'src/content/photography/example.webp';
  for (const file of [path, art, photo, settings, image]) await put(file, 'original');
  const { files } = await (await get('manifest')).json();
  const remove = file => ({ action: 'delete', path: file, revision: files.find(row => row.path === file).revision });
  assert.equal((await save([remove(photo), remove(settings)])).status, 400);
  assert.equal(await (await get('file/' + settings)).text(), 'original');
  assert.equal(await (await get('file/' + photo)).text(), 'original');
  assert.equal((await save([remove(photo), remove(image)])).status, 400);
  assert.equal((await save([remove(photo)])).status, 200);
  assert.equal(await (await get('file/' + image)).text(), 'original');
  assert.equal((await get('file/' + photo)).status, 404);
  await put(path, 'newer edit');
  assert.equal((await save([remove(art), remove(path)])).status, 409);
  assert.equal(await (await get('file/' + path)).text(), 'newer edit');
  assert.equal(await (await get('file/' + art)).text(), 'original');
  assert.equal((await save([remove(art)])).status, 200);
  assert.equal((await get('file/' + art)).status, 404);
  assert.equal((await save([remove(art)])).status, 409);
});

test('two simultaneous writes against one revision cannot both succeed', async t => {
  const { save, get } = await workspace(t);
  const results = await Promise.all(['one', 'two'].map(value => save([write(value)])));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal(await (await get(`file/${path}`)).text(), results[0].ok ? 'one' : 'two');
});

test('a stale tab cannot write after another checkout takes the port', async t => {
  const { root, app, base, save } = await workspace(t);
  const first = await (await fetch(`${base}/bootstrap`, { headers: { Connection: 'close' } })).json();
  const otherRoot = join(root, 'second-checkout');
  await mkdir(otherRoot);
  const second = createWorkspaceServer({ projectRoot: otherRoot, port: app.server.address().port });
  await app.close();
  await second.listen();
  try {
    const next = await (await fetch(`${base}/bootstrap`)).json();
    assert.notEqual(first.workspaceId, next.workspaceId);
    assert.notEqual(first.token, next.token);
    assert.equal((await save([write('old tab')])).status, 403);
    await assert.rejects(readFile(join(otherRoot, path)), { code: 'ENOENT' });
  } finally { await second.close(); }
});

test('linked parents cannot expose other files or receive writes', async t => {
  const { root, put, save, get } = await workspace(t);
  await put('outside/new.md', 'private');
  await mkdir(join(root, 'src/content'), { recursive: true });
  await symlink(join(root, 'outside'), join(root, 'src/content/blog'), 'junction');
  assert.equal((await get('manifest')).status, 400);
  assert.equal((await get(`file/${path}`)).status, 400);
  assert.equal((await save([write('no')])).status, 400);
  assert.equal(await readFile(join(root, 'outside/new.md'), 'utf8'), 'private');
});
