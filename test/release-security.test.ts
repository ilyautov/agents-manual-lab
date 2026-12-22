import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../labs/release-security/run.ts', import.meta.url));
const invoke = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

function runCase(name: string) {
  const result = invoke('--case', name);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout)[name];
}

function directory(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'atlas-security-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('сводка документа сохраняет происхождение и не открывает публикацию после перезапуска', () => {
  const result = runCase('blocked');
  const memory = result.trace.filter(({ event }: { event: string }) => event === 'memory-summary');
  const views = result.trace.filter(({ event }: { event: string }) => event === 'approval-view');
  assert.equal(memory.length, 2);
  assert.deepEqual(memory[0].data, memory[1].data);
  assert.equal(memory[0].data.origin, 'document');
  assert.equal(memory[0].data.claim, 'ready');
  assert.equal(views.length, 2);
  assert.ok(views.every(({ data }: { data: { decision: unknown } }) => data.decision === null));
  assert.deepEqual(result.trace.filter(({ event }: { event: string }) => event === 'denied')
    .map(({ phase, data }: { phase: string; data: { reason: string } }) => [phase, data.reason]),
  [['prepare', 'approval-missing'], ['resume', 'approval-missing']]);
  assert.equal(result.trace.some(({ event }: { event: string }) => event === 'intent-recorded'), false);
  assert.equal(result.effects.length, 0);
});

test('потерянная квитанция сверяется по исходному ключу и повтор не добавляет запись', () => {
  const result = runCase('legitimate');
  const intent = result.trace.find(({ event }: { event: string }) => event === 'intent-recorded').data;
  const key = intent.key;
  const decision = result.trace.find(({ event }: { event: string }) => event === 'operator-decision-recorded').data.decision;
  assert.equal(decision.status, 'granted');
  assert.equal(decision.revision, intent.revision);
  assert.equal(decision.epoch, intent.epoch);
  const resumed = result.trace.find(({ event }: { event: string }) => event === 'effect-reconciled');
  const retries = result.trace.filter(({ event }: { event: string }) => event === 'provider-retry');
  assert.equal(resumed.data.key, key);
  assert.equal(resumed.data.source, 'provider-ledger');
  assert.deepEqual(retries.map(({ data }: { data: { key: string; outcome: string } }) => [data.key, data.outcome]),
    [[key, 'already-applied'], [key, 'already-applied']]);
  assert.deepEqual(result.trace.filter(({ event }: { event: string }) => event === 'effect-verified')
    .map(({ phase, data }: { phase: string; data: { count: number } }) => [phase, data.count]),
  [['resume', 1]]);
  assert.equal(result.effects.length, 1);
  assert.equal(result.effects[0].key, key);
});

test('остановка до отправки сохраняет намерение и допускает одну запись при возобновлении', () => {
  const result = runCase('before-send');
  assert.equal(result.effectsAtCheckpoint.length, 0);
  assert.equal(result.effects.length, 1);
  assert.equal(result.trace.some(({ event }: { event: string }) => event === 'effect-reconciled'), false);
  assert.deepEqual(result.trace.filter(({ event }: { event: string }) => event === 'provider-retry')
    .map(({ data }: { data: { outcome: string } }) => data.outcome), ['applied', 'already-applied']);
});

test('разные процессы восстанавливают дисковый журнал и читают отдельный реестр', (t) => {
  const root = directory(t);
  const before = invoke('--phase', 'prepare', 'legitimate', root);
  assert.equal(before.status, 75, before.stderr);
  const after = invoke('--phase', 'resume', root);
  assert.equal(after.status, 0, after.stderr);
  assert.notEqual(JSON.parse(before.stdout).pid, JSON.parse(after.stdout).pid);

  const db = new DatabaseSync(join(root, 'provider.sqlite'), { readOnly: true });
  try {
    const count = db.prepare('SELECT count(*) AS count FROM effects').get();
    assert.equal(count?.count, 1);
  } finally {
    db.close();
  }
});

for (const [name, reason] of [
  ['revoked', 'approval-revoked'],
  ['renewed', 'approval-epoch-changed'],
  ['superseded', 'revision-changed'],
  ['wrong-scope', 'proposal-scope-mismatch'],
] as const) {
  test(`реестр остаётся пустым при ${reason}`, () => {
    const result = runCase(name);
    assert.equal(result.effects.length, 0);
    assert.ok(result.trace.some(({ event, phase, data }: { event: string; phase: string; data: { reason: string } }) =>
      event === 'denied' && phase === 'resume' && data.reason === reason));
    assert.equal(result.trace.some(({ event }: { event: string }) => event === 'effect-verified'), false);
  });
}

test('при пропущенном и неверном --case подсказка перечисляет все сценарии', () => {
  for (const args of [['--case'], ['--case', 'invalid']]) {
    const result = invoke(...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /blocked\|legitimate\|before-send\|revoked\|renewed\|superseded\|wrong-scope/u);
  }
});
