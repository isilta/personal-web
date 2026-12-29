import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { lstat, mkdir, open, readFile, readdir, rename, rm } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';

const host = '127.0.0.1';
const settings = ['site', 'pages', 'research', 'publications', 'categories'].map(name => `settings/${name}.yaml`);
const collections = ['blog', 'artwork', 'photography'].map(name => `src/content/${name}`);
const mediaDirs = [...collections.map(dir => `${dir}/uploads`), 'src/content/photography', 'public/assets/art'];
const metadata = '.sveltia/media/';
const types = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.avif': 'image/avif', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.yaml': 'text/yaml', '.md': 'text/markdown',
  '.json': 'application/json', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript',
  '.css': 'text/css', '.woff': 'font/woff', '.woff2': 'font/woff2', '.svg': 'image/svg+xml',
};
const mime = path => types[extname(path).toLowerCase()] ?? 'application/octet-stream';
const digest = data => createHash('sha256').update(data).digest('hex');
const problem = (status, message) => Object.assign(new Error(message), { status });
const conflict = path => problem(409, `Conflict: ${path} changed on disk. Copy your edits, then reload the editor.`);
const safeName = name => !!name && !name.startsWith('.') && !/[\\/:\x00-\x1f]/.test(name) && !/[. ]$/.test(name);

function isMedia(path) {
  const dir = path.slice(0, path.lastIndexOf('/'));
  if (!mediaDirs.includes(dir) || !safeName(path.slice(dir.length + 1))) return false;
  return /\.(?:png|jpe?g|gif|webp|avif)$/i.test(path) ||
    (dir === 'public/assets/art' && /\.(?:mp3|ogg|mp4|webm)$/i.test(path));
}

export function isAllowedPath(path) {
  if (typeof path !== 'string') return false;
  if (settings.includes(path) || isMedia(path)) return true;
  if (path.startsWith(metadata) && path.endsWith('.json')) return isMedia(path.slice(metadata.length, -5));
  return collections.some(dir => path.startsWith(`${dir}/`) && path.endsWith('.md') && safeName(path.slice(dir.length + 1)));
}

// Only callers that already checked the relative path may use this helper.
async function inspect(root, path, directory = false) {
  let current = root;
  const parts = path.split('/');
  for (const [i, part] of parts.entries()) {
    current = join(current, part);
    let stat;
    try { stat = await lstat(current); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    const folder = directory || i < parts.length - 1;
    if (stat.isSymbolicLink() || (folder ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1)) {
      throw problem(400, 'The editor cannot use linked or special files.');
    }
    if (i === parts.length - 1) return stat;
  }
}

async function snapshot(root, path) {
  if (!isAllowedPath(path)) throw problem(400, 'File outside the editor workspace.');
  const stat = await inspect(root, path);
  if (!stat) return null;
  const data = await readFile(join(root, path));
  return { data, mode: stat.mode & 0o777, row: { path, size: data.length, type: mime(path), revision: digest(data) } };
}

async function manifest(root) {
  const files = [];
  const dirs = new Set(['settings', ...collections, ...mediaDirs, ...mediaDirs.map(dir => metadata + dir)]);
  for (const dir of dirs) {
    if (!await inspect(root, dir, true)) continue;
    for (const entry of await readdir(join(root, dir), { withFileTypes: true })) {
      const path = `${dir}/${entry.name}`;
      if (!entry.isFile() || !isAllowedPath(path)) continue;
      const file = await snapshot(root, path);
      if (file) files.push(file.row);
    }
  }
  return files;
}

async function parseChanges(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 64 * 1024 * 1024) throw problem(413, 'Save exceeds 64 MiB including encoding. Upload fewer or smaller files.');
    chunks.push(chunk);
  }
  let changes;
  try { ({ changes } = JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
  catch { throw problem(400, 'Invalid save request.'); }
  if (!Array.isArray(changes) || !changes.length || changes.length > 100) throw problem(400, 'Invalid batch size.');
  return changes;
}

async function stage(item, bytes, owned) {
  const temp = join(dirname(item.disk), `.cms-${randomBytes(16).toString('hex')}`);
  const file = await open(temp, 'wx', item.before?.mode ?? 0o600);
  owned.add(temp);
  try { await file.writeFile(bytes); } finally { await file.close(); }
  return temp;
}

async function save(root, changes) {
  const items = [];
  const paths = new Set();
  const deletesEntry = changes.some(change => change?.action === 'delete' && typeof change.path === 'string' && change.path.endsWith('.md'));
  for (const change of changes) {
    const { path, action, revision, data } = change ?? {};
    if (!isAllowedPath(path) || paths.has(path)) throw problem(400, 'Invalid or duplicate file path.');
    paths.add(path);
    // isAllowedPath already restricts Markdown to the configured collection folders.
    const remove = action === 'delete';
    if (remove && !path.endsWith('.md') && (deletesEntry || settings.includes(path))) {
      throw problem(400, 'Delete entries separately from media. Settings cannot be deleted.');
    }
    if (!remove && (!['create', 'update'].includes(action) || typeof data !== 'string')) {
      throw problem(400, 'Unsupported file change.');
    }
    const before = await snapshot(root, path);
    if (revision !== (before?.row.revision ?? null) || (remove && !before)) throw conflict(path);
    const bytes = remove ? null : Buffer.from(data, 'base64');
    if (bytes && bytes.toString('base64') !== data) throw problem(400, 'Invalid file encoding.');
    items.push({ path, disk: join(root, path), before, bytes, revision });
  }

  // Stage all uploads before publishing their references. Serialize batches in the HTTP handler.
  const owned = new Set();
  const applied = [];
  try {
    for (const item of items) {
      if (!item.bytes) continue;
      await mkdir(dirname(item.disk), { recursive: true });
      item.temp = await stage(item, item.bytes, owned);
    }
    for (const item of items) {
      const current = await snapshot(root, item.path);
      if ((current?.row.revision ?? null) !== item.revision) throw conflict(item.path);
      if (item.bytes) {
        await rename(item.temp, item.disk);
        owned.delete(item.temp);
      } else await rm(item.disk);
      applied.push(item);
    }
  } catch (error) {
    for (const item of applied.reverse()) {
      const current = await snapshot(root, item.path);
      if (item.bytes ? !current?.data.equals(item.bytes) : current) continue;
      if (item.before) {
        const backup = await stage(item, item.before.data, owned);
        await rename(backup, item.disk);
        owned.delete(backup);
      } else await rm(item.disk);
    }
    throw error;
  } finally {
    await Promise.all([...owned].map(path => rm(path, { force: true })));
  }
  return items.map(({ path, bytes }) => bytes
    ? { path, revision: digest(bytes), size: bytes.length, type: mime(path) }
    : { path, revision: null });
}

export function createWorkspaceServer({ projectRoot, port = 0, staticRoot }) {
  const root = resolve(projectRoot);
  const token = randomBytes(32).toString('base64url');
  const workspaceId = digest(root).slice(0, 24);
  let tail = Promise.resolve();
  const server = createServer(async (req, res) => {
    const authority = `${host}:${server.address().port}`;
    const origin = `http://${authority}`;
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    const json = value => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(value));
    };
    try {
      if (req.headers.host !== authority || (req.headers.origin && req.headers.origin !== origin)) {
        throw problem(403, 'Use the editor URL printed by npm run cms.');
      }
      if (req.url.startsWith('/__workspace/')) {
        const site = req.headers['sec-fetch-site'];
        if (site && site !== 'same-origin') throw problem(403, 'Use the local editor.');
        if (req.method === 'GET' && req.url === '/__workspace/bootstrap') return json({ token, workspaceId });
        if (req.headers['x-workspace-token'] !== token || (req.method === 'POST' && req.headers.origin !== origin)) {
          throw problem(403, 'Editor session expired. Copy any unsaved text, then reload the editor.');
        }
        if (req.method === 'GET' && req.url === '/__workspace/manifest') return json({ files: await manifest(root) });
        if (req.method === 'GET' && req.url.startsWith('/__workspace/file/')) {
          const file = await snapshot(root, decodeURIComponent(req.url.slice('/__workspace/file/'.length)));
          if (!file) throw problem(404, 'File not found. Reload the editor.');
          res.setHeader('Content-Type', 'application/octet-stream');
          res.setHeader('X-Workspace-Revision', file.row.revision);
          return res.end(file.data);
        }
        if (req.method === 'POST' && req.url === '/__workspace/save') {
          const changes = await parseChanges(req);
          const result = tail.then(() => save(root, changes));
          tail = result.catch(() => {});
          return json({ saved: await result });
        }
        throw problem(404, 'Unknown workspace operation.');
      }
      if (req.method !== 'GET' || !staticRoot) throw problem(404, 'Not found.');
      const pathname = req.url.split('?')[0];
      const path = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
      if (!(path === 'index.html' || path.startsWith('assets/')) || !path.split('/').every(safeName) ||
          !await inspect(staticRoot, path)) throw problem(404, 'Not found.');
      const data = await readFile(join(staticRoot, path));
      res.setHeader('Content-Type', mime(path));
      res.end(data);
    } catch (error) {
      res.statusCode = error.status ?? (error instanceof URIError ? 400 : 500);
      json({ error: error.status ? error.message : 'Workspace request failed. Check the project files and permissions.' });
    }
  });
  return {
    server, token,
    listen: () => new Promise((resolveListen, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => { server.removeListener('error', reject); resolveListen(server.address()); });
    }),
    close: () => new Promise((done, reject) => server.close(error => error ? reject(error) : done())),
  };
}
