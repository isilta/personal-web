import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const fixtureScript = fileURLToPath(new URL('./content-fixture-browser.mjs', import.meta.url));

test('browser fixtures refuse collisions without deleting existing content', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'isil-fixture-preservation-'));
  try {
    const source = path.join(root, 'src/content/blog/browser-fixture.md');
    const original = 'Editor-owned content must remain unchanged.\n';
    fs.mkdirSync(path.dirname(source), { recursive: true });
    fs.writeFileSync(source, original, { flag: 'wx' });

    const result = spawnSync(process.execPath, [fixtureScript], {
      cwd: root,
      encoding: 'utf8',
      timeout: 15000,
    });

    assert.equal(result.error, undefined);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /refusing to overwrite existing content source/);
    assert.equal(fs.readFileSync(source, 'utf8'), original);
    assert.deepEqual(fs.readdirSync(path.dirname(source)), ['browser-fixture.md']);
    assert.equal(fs.existsSync(path.join(root, 'dist')), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
