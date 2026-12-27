import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const dependency = resolve(root, '../../node_modules/@sveltia/cms');
const chunk = resolve(dependency, 'npm/chunks/fs-bqo288bP.js');

// Sveltia 5.25.0 has no public server-backed local transport. Only adapt the built editor.
// See the package's fs chunk source map: backends/fs/local.js and backends/fs/shared/save.js.
// Keep Sveltia's scanner and CommitResults, but never give it a native directory or Git handle.
const hooks = [
  ['let t=await cu({showPicker:!e});', 'let t=await openWorkspace();'],
  ['Q=await ln(t),Z=t', 'Q=await ln(t),Z=void 0'],
  ['await el(Q,{hashCacheDB:su})', 'await el(Q)'],
  ['commitChanges:td', 'commitChanges:async e=>{await persistWorkspace(e);return ru(void 0,e)}'],
];

export async function buildEditor(outDir = resolve(root, 'dist')) {
  const { version } = JSON.parse(await readFile(resolve(dependency, 'package.json'), 'utf8'));
  if (version !== '5.25.0') throw new Error('Review the workspace adapter before upgrading Sveltia CMS.');
  let adapted = false;
  const workspacePlugin = {
    name: 'sveltia-disk-workspace',
    enforce: 'pre',
    transform(code, id) {
      if (resolve(id.split('?')[0]) !== chunk) return null;
      for (const [needle, replacement] of hooks) {
        if (code.split(needle).length !== 2) throw new Error(`Unexpected Sveltia workspace hook: ${needle}`);
        code = code.replace(needle, replacement);
      }
      adapted = true;
      const client = JSON.stringify(resolve(root, 'workspace-client.mjs').replaceAll('\\', '/'));
      return `import { openWorkspace, persistWorkspace } from ${client};\n${code}`;
    },
    buildEnd(error) {
      if (!error && !adapted) throw new Error('Sveltia filesystem adapter was not installed.');
    },
  };
  await build({ root, build: { outDir }, plugins: [workspacePlugin], logLevel: 'error' });
}
