import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { atlasOpsNumbers, runAtlasOps } from '../labs/atlas-ops/run.ts';
import { AtlasService, initializeAtlas, readRegistry } from '../labs/atlas-ops/service.ts';

function fixture(t: { after: (callback: () => void) => void }) {
  const directory = mkdtempSync(join(tmpdir(), 'atlas-ops-test-'));
  const path = join(directory, 'atlas.sqlite');
  initializeAtlas(path);
  const service = new AtlasService(path);
  t.after(() => {
    service.close();
    rmSync(directory, { recursive: true, force: true });
  });
  return { path, service };
}

test('трасса Atlas связывает таймаут, действие дежурного и эффект по ключу', () => {
  const { trace, numbers } = runAtlasOps();
  assert.deepEqual(trace.map(({ event }) => event), [
    'submit-timeout', 'job-held', 'registry-miss', 'registry-committed', 'critical-effect-confirmed',
    'writes-paused', 'new-write-blocked', 'queued-retry-blocked', 'reconciled-while-paused',
    'canary-denied', 'correction-verified', 'canary-opened', 'canary-committed', 'outside-canary-blocked',
  ]);
  for (const event of ['submit-timeout', 'job-held', 'registry-committed', 'critical-effect-confirmed',
    'reconciled-while-paused', 'correction-verified']) {
    assert.equal(trace.find((step) => step.event === event)?.key, 'atlas-7');
  }
  assert.equal(trace.find((step) => step.event === 'correction-verified')?.correctionKey, 'atlas-correction-7');
  assert.deepEqual(numbers, {
    incident: { badEffects: 1 },
    pause: { newBlocked: 1, retriesBlocked: 1, additionalEffects: 0 },
    resume: { canaryEffects: 1, otherBlocked: 1 },
  });
  assert.deepEqual(atlasOpsNumbers(), numbers);
});

test('пауза одного контура сохраняется для нового исполнителя', (t) => {
  const { path, service } = fixture(t);
  service.enqueue({ key: 'old-atlas-job', scope: 'atlas', revision: 8, proof: 'proof-atlas-8' });
  service.pause('on-call', 'atlas', 'critical-effect');
  const restarted = new AtlasService(path);
  try {
    assert.equal(restarted.submit('old-atlas-job').status, 'scope-paused');
    assert.equal(restarted.reconcile('atlas', 'old-atlas-job').status, 'unknown');
    restarted.enqueue({ key: 'docs-1', scope: 'docs', revision: 1, proof: 'proof-docs-1' });
    assert.equal(restarted.submit('docs-1').status, 'committed');
    assert.equal(readRegistry(path, 'docs', 'docs-1').status, 'committed');
    assert.equal(readRegistry(path, 'atlas', 'old-atlas-job').status, 'unknown');
    assert.deepEqual(restarted.mode('atlas'), { mode: 'paused', budget: 0, canaryKey: null });
  } finally {
    restarted.close();
  }
});

test('только владелец может допустить пробу, отказ проверки возвращает паузу без записи', (t) => {
  const { path, service } = fixture(t);
  service.enqueue({ key: 'canary-key', scope: 'atlas', revision: 8, proof: 'proof-atlas-8' });
  service.pause('on-call', 'atlas', 'critical-effect');
  assert.equal(service.openCanary('on-call', 'atlas', 'canary-key').status, 'forbidden');
  assert.equal(service.openCanary('owner', 'atlas', 'canary-key').status, 'canary');
  const db = new DatabaseSync(path);
  db.prepare('UPDATE verifier SET available = 0 WHERE scope = ?').run('atlas');
  db.close();
  assert.equal(service.submit('canary-key').status, 'verifier-unavailable');
  assert.deepEqual(service.mode('atlas'), { mode: 'paused', budget: 0, canaryKey: null });
  assert.equal(readRegistry(path, 'atlas', 'canary-key').status, 'unknown');
  assert.equal(service.submit('canary-key').status, 'scope-paused');
  assert.deepEqual(service.lastTransition('atlas'), {
    previous: 'canary', next: 'paused', actor: 'service', reason: 'verifier-unavailable',
  });

  const source = new DatabaseSync(path);
  try {
    source.prepare('UPDATE verifier SET available = 1 WHERE scope = ?').run('atlas');
    assert.equal(service.openCanary('owner', 'atlas', 'canary-key').status, 'canary');
    source.prepare('UPDATE catalog SET proof = ? WHERE scope = ? AND revision = ?')
      .run('proof-atlas-8-updated', 'atlas', 8);
  } finally {
    source.close();
  }
  assert.equal(service.submit('canary-key').status, 'evidence-mismatch');
  assert.deepEqual(service.lastTransition('atlas'), {
    previous: 'canary', next: 'paused', actor: 'service', reason: 'evidence-mismatch',
  });
  assert.equal(readRegistry(path, 'atlas', 'canary-key').status, 'unknown');
});

test('проба допускает один эффект по заданному ключу, общая запись остаётся закрыта', (t) => {
  const { path, service } = fixture(t);
  service.enqueue({ key: 'canary-key', scope: 'atlas', revision: 8, proof: 'proof-atlas-8' });
  service.enqueue({ key: 'unrelated-key', scope: 'atlas', revision: 9, proof: 'proof-atlas-9' });
  service.pause('on-call', 'atlas', 'critical-effect');
  assert.equal(service.openCanary('owner', 'atlas', 'canary-key').status, 'canary');
  assert.equal(service.submit('unrelated-key').status, 'outside-canary');
  assert.equal(service.submit('canary-key').status, 'committed');
  assert.equal(service.submit('canary-key').status, 'already-committed');
  assert.equal(service.submit('unrelated-key').status, 'outside-canary');
  assert.equal(readRegistry(path, 'atlas', 'unrelated-key').status, 'unknown');
  assert.deepEqual(service.mode('atlas'), { mode: 'canary', budget: 0, canaryKey: 'canary-key' });
});
