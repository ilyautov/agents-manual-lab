import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

test('адаптер судьи отклоняет --reversed до запроса к Ollama и создания файла', t => {
  const root = mkdtempSync(join(tmpdir(), 'judge-ollama-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const output = join(root, 'ratings.json');
  const cli = fileURLToPath(new URL('../labs/eval-methods/judge-ollama.ts', import.meta.url));
  const offline = 'data:text/javascript,globalThis.fetch = () => process.exit(2)';
  const result = spawnSync(process.execPath, ['--import', offline, cli, 'mock', output, '--reversed'], { encoding: 'utf8' });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /Только исходный порядок.*judge\.ts packet --reversed/u);
  assert.equal(existsSync(output), false);
});
