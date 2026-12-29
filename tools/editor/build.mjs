import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const dependency = resolve(root, '../../node_modules/@sveltia/cms');
const chunks = resolve(dependency, 'npm/chunks');
const filesystem = resolve(chunks, 'fs-bqo288bP.js');

// Sveltia 5.25.0 has no public server-backed local transport. Only adapt the built editor.
// See the package's fs chunk source map: backends/fs/local.js and backends/fs/shared/save.js.
// Keep Sveltia's scanner and CommitResults, but never give it a native directory or Git handle.
const hooks = new Map([
  [filesystem, [
    ['let t=await cu({showPicker:!e});', 'let t=await openWorkspace();'],
    ['Q=await ln(t),Z=t', 'Q=await ln(t),Z=void 0'],
    ['await el(Q,{hashCacheDB:su})', 'await el(Q)'],
    ['commitChanges:td', 'commitChanges:async e=>ru(void 0,await persistWorkspace(e))'],
  ]],
  // DeveloperPanel assumes every local workspace can inspect .git. Without a native
  // handle its status is undefined. Omit that section and reset stale opt-ins on load.
  [resolve(chunks, 'settings-DtH90VS-.js'), [
    ['Q(ne,e=>{oi.current===`local`&&e(re)})', 'Q(ne,()=>{})'],
  ]],
  [resolve(chunks, 'prefs.svelte-5Ef-SiLn.js'), [
    ['t.localGitCommits??=!1', 't.localGitCommits=!1'],
  ]],
]);

export async function buildEditor(outDir = resolve(root, 'dist')) {
  const { version } = JSON.parse(await readFile(resolve(dependency, 'package.json'), 'utf8'));
  if (version !== '5.25.0') throw new Error('Review the workspace adapter before upgrading Sveltia CMS.');
  const pending = new Set(hooks.keys());
  const workspacePlugin = {
    name: 'sveltia-disk-workspace',
    enforce: 'pre',
    transform(code, id) {
      const chunk = resolve(id.split('?')[0]);
      const replacements = hooks.get(chunk);
      if (!replacements) return null;
      for (const [needle, replacement] of replacements) {
        if (code.split(needle).length !== 2) throw new Error(`Unexpected Sveltia workspace hook: ${needle}`);
        code = code.replace(needle, replacement);
      }
      pending.delete(chunk);
      if (chunk !== filesystem) return code;
      const client = JSON.stringify(resolve(root, 'workspace-client.mjs').replaceAll('\\', '/'));
      return `import { openWorkspace, persistWorkspace } from ${client};\n${code}`;
    },
    buildEnd(error) {
      if (!error && pending.size) throw new Error(`Missing Sveltia workspace hooks: ${[...pending].join(', ')}`);
    },
  };
  await build({ root, build: { outDir }, plugins: [workspacePlugin], logLevel: 'error' });
}
