// One bootstrap per document. Never renew a stale tab's token against a different checkout.
const session = fetch('/__workspace/bootstrap').then(async response => {
  if (!response.ok) throw new Error('Cannot open this project. Restart npm run cms and reload the editor.');
  return response.json();
});
export const workspaceId = session.then(({ workspaceId }) => workspaceId);
let files;

export function showError(error) {
  const notice = document.getElementById('workspace-error') ?? document.createElement('div');
  notice.id = 'workspace-error';
  notice.setAttribute('role', 'alert');
  notice.style.cssText = 'position:fixed;inset:auto 0 0;z-index:2147483647;padding:1rem;background:#801c16;color:white;font:16px/1.5 system-ui';
  notice.textContent = error.message;
  document.body.append(notice);
}

async function request(path, options = {}) {
  const { token } = await session;
  const response = await fetch(`/__workspace/${path}`, {
    ...options, headers: { ...options.headers, 'X-Workspace-Token': token },
  });
  if (!response.ok) throw new Error((await response.json()).error);
  return response;
}

function missing(name) {
  throw new DOMException(`${name} not found`, 'NotFoundError');
}

// Only the read operations used by Sveltia's local scanner. Writes use one checked batch below.
class WorkspaceDirectory {
  kind = 'directory';
  constructor(path = '') {
    this.prefix = path ? `${path}/` : '';
    this.name = path.split('/').at(-1);
  }
  async *entries() {
    const directories = new Set();
    for (const [path, row] of files) {
      if (!path.startsWith(this.prefix)) continue;
      const [name, child] = path.slice(this.prefix.length).split('/');
      if (!child) yield [name, new WorkspaceFile(row)];
      else if (!directories.has(name)) {
        directories.add(name);
        yield [name, new WorkspaceDirectory(this.prefix + name)];
      }
    }
  }
  async *keys() {
    for await (const [name] of this.entries()) yield name;
  }
  async getDirectoryHandle(name) {
    const dir = new WorkspaceDirectory(this.prefix + name);
    if (![...files.keys()].some(path => path.startsWith(dir.prefix))) missing(name);
    return dir;
  }
  async getFileHandle(name) {
    const row = files.get(this.prefix + name);
    return row ? new WorkspaceFile(row) : missing(name);
  }
}

class WorkspaceFile {
  kind = 'file';
  constructor(row) {
    this.name = row.path.split('/').at(-1);
    this.row = row;
  }
  async getFile() {
    const response = await request(`file/${this.row.path.split('/').map(encodeURIComponent).join('/')}`);
    if (response.headers.get('X-Workspace-Revision') !== this.row.revision) {
      throw new Error(`${this.name} changed on disk. Reload the editor.`);
    }
    return new File([await response.blob()], this.name, { type: this.row.type });
  }
}

export async function openWorkspace() {
  try {
    const manifest = await (await request('manifest')).json();
    files = new Map(manifest.files.map(row => [row.path, row]));
    return new WorkspaceDirectory();
  } catch (error) {
    showError(error);
    throw error;
  }
}

function encode({ action, path, data }) {
  const revision = files.get(path)?.revision ?? null;
  if (action === 'delete') return { action, path, revision };
  if (!['create', 'update'].includes(action) || data == null) {
    throw new Error('This change is not supported. Rename files in the project folder instead.');
  }
  // FileReader handles binary uploads without spreading a large byte array onto the call stack.
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => resolve({ action, path, revision, data: String(reader.result).split(',')[1] });
    reader.readAsDataURL(new Blob([data]));
  });
}

export async function persistWorkspace(changes) {
  try {
    // Sveltia includes unshared entry-relative assets and their metadata in entry deletions.
    // Keep them on disk and out of the deletion results reported to the editor.
    const deletesEntry = changes.some(({ action, path }) => action === 'delete' && path.endsWith('.md'));
    const retained = deletesEntry
      ? changes.filter(({ action, path }) => action !== 'delete' || path.endsWith('.md'))
      : changes;
    const response = await request('save', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ changes: await Promise.all(retained.map(encode)) }),
    });
    for (const row of (await response.json()).saved) {
      if (row.revision === null) files.delete(row.path);
      else files.set(row.path, row);
    }
    document.getElementById('workspace-error')?.remove();
    return retained;
  } catch (error) {
    showError(new Error(`Save not confirmed. ${error.message}`));
    throw error;
  }
}
