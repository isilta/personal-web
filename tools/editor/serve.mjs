import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEditor } from './build.mjs';
import { createWorkspaceServer } from './workspace-server.mjs';

const projectRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
await buildEditor();
const app = createWorkspaceServer({ projectRoot, staticRoot: resolve(projectRoot, 'tools/editor/dist'), port: 4179 });
const address = await app.listen().catch(error => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error('Port 4179 is busy. Stop the other editor before switching projects.');
  process.exit(1);
});
const url = `http://127.0.0.1:${address.port}/`;
console.log(`Project folder: ${projectRoot}\n${url}`);
if (process.stdout.isTTY && process.env.BROWSER !== 'none') {
  const command = { win32: 'explorer.exe', darwin: 'open' }[process.platform] ?? 'xdg-open';
  const browser = spawn(command, [url], { stdio: 'ignore', detached: true });
  browser.on('error', () => console.warn(`Open ${url} in your browser.`));
  browser.unref();
}
const close = async () => { await app.close(); };
process.once('SIGINT', close);
process.once('SIGTERM', close);
