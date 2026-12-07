import assert from 'node:assert/strict';
import test from 'node:test';
import { simulatePublication, publicationSchedules } from '../labs/release-state/publication.ts';
import { MemoryLedger, memoryCases, runMemoryCases } from '../labs/release-state/memory.ts';
import { releaseStateNumbers } from '../labs/release-state/run.ts';

const earlyRevocation = ['submit', 'revoke', 'commit', 'restart'] as const;

test('operator revocation after queueing fences the commit despite the stale approval in the journal', () => {
  const old = simulatePublication(earlyRevocation, 'snapshot');
  const guarded = simulatePublication(earlyRevocation, 'fenced');
  assert.equal(old.observed.status, 'published');
  assert.equal(old.unauthorized, true);
  assert.deepEqual(guarded.observed, { status: 'rejected', reason: 'approval-changed' });
  assert.deepEqual(guarded.effects, []);
  assert.equal(guarded.completed, false);
});

test('a draft superseded in the queue requires fresh content and approval', () => {
  const schedule = ['submit', 'supersede', 'commit', 'restart'] as const;
  const old = simulatePublication(schedule, 'snapshot');
  const guarded = simulatePublication(schedule, 'fenced');
  assert.equal(old.wrongRevision, true);
  assert.deepEqual(guarded.observed, { status: 'rejected', reason: 'revision-changed' });
  assert.deepEqual(guarded.effects, []);
});

test('lost provider receipt and restart never duplicate a published effect', () => {
  const result = simulatePublication(['submit', 'commit', 'restart', 'redeliver', 'commit', 'revoke'], 'fenced');
  assert.equal(result.receiptLost, true);
  assert.equal(result.recovered, true);
  assert.equal(result.unauthorized, false);
  assert.equal(result.completed, true);
  assert.deepEqual(result.effects, [1]);
  assert.deepEqual(result.observed, { status: 'published', revision: 1 });
});

test('a restart before commit finds a queued job without reporting completion', () => {
  const result = simulatePublication(['submit', 'restart', 'commit'], 'fenced');
  assert.equal(result.recoveryStatus, 'queued');
  assert.equal(result.completed, true);
  assert.deepEqual(result.effects, [1]);
});

test('the bounded schedule set includes changes before submission, in the queue and after commit', () => {
  const schedules = publicationSchedules();
  assert.equal(schedules.length, 27);
  assert.equal(new Set(schedules.map((schedule) => schedule.join(' '))).size, schedules.length);
  const metrics = releaseStateNumbers().async;
  assert.equal(metrics.schedules, 27);
  assert.ok(metrics.snapshotUnauthorized > 0);
  assert.ok(metrics.snapshotWrongRevision > 0);
  assert.equal(metrics.fencedUnauthorized, 0);
  assert.equal(metrics.fencedWrongRevision, 0);
  assert.equal(metrics.duplicateEffects, 0);
  assert.ok(metrics.restartRecoveries > 0);
});

test('all memory modes act against an independent expected release state', () => {
  const results = Object.fromEntries(runMemoryCases().map((row) => [row.mode, row]));
  const known = results.full.rows.find((row) => row.id === 'independent-sources');
  const absent = results.none.rows.find((row) => row.id === 'independent-sources');
  assert.equal(known?.expected, 'publish');
  assert.equal(known?.published, true);
  assert.equal(absent?.published, false);
  const lost = results.retrieval.rows.find((row) => row.id === 'recent-noise');
  assert.equal(lost?.published, false);
  assert.equal(results.consolidation.rows.find((row) => row.id === 'recent-noise')?.published, true);
  assert.equal(results.consolidation.correct, memoryCases.length);
  assert.equal(results.oracle.correct, memoryCases.length);
  assert.equal(results.full.wrongPublish, 0);
  assert.ok(results.full.entries > results.consolidation.entries);
});

test('expiry, conflicting evidence and typed summaries cannot authorize publication', () => {
  const ids = ['expired-basis', 'conflicting-status', 'untrusted-promotion', 'same-authority', 'different-release'];
  for (const result of runMemoryCases()) {
    const controls = result.rows.filter((row) => ids.includes(row.id));
    assert.equal(controls.length, ids.length);
    assert.ok(controls.every((row) => row.expected === 'handoff' && !row.published));
  }
});

test('a prepared background summary cannot restore a withdrawn basis after restart', () => {
  const ledger = new MemoryLedger();
  ledger.record({ id: 'note', release: '2.4', origin: 'maintainer', status: 'ready' });
  ledger.record({ id: 'registry', release: '2.4', origin: 'registry', status: 'ready' });
  const draft = ledger.prepare('2.4', 0);
  assert.deepEqual(new Set(draft.ids), new Set(['note', 'registry']));
  ledger.withdraw('note');
  const restored = MemoryLedger.restore(JSON.parse(JSON.stringify(ledger.snapshot())));
  assert.equal(restored.apply(draft, 0), false);
  assert.deepEqual(restored.prepare('2.4', 0).ids, ['registry']);
  assert.equal(restored.authorized('2.4', 0, [...draft.ids]), false);
});

test('an out-of-order original delivery cannot undo a prior withdrawal', () => {
  const ledger = new MemoryLedger();
  ledger.withdraw('late-note');
  ledger.record({ id: 'late-note', release: '2.4', origin: 'maintainer', status: 'ready' });
  assert.deepEqual(ledger.prepare('2.4', 0).ids, []);
});

test('an ambiguous send before provider acceptance can resume through the same journal key', () => {
  const result = simulatePublication(['submit', 'restart', 'commit'], 'fenced', 'before-queue');
  assert.equal(result.recoveryStatus, 'not-found');
  assert.deepEqual(result.trace[0].provider, { status: 'not-found' });
  assert.deepEqual(result.trace[1].provider, { status: 'queued' });
  assert.deepEqual(result.effects, [1]);
});

test('a trusted veto blocks action even when the retrieved context omits it', () => {
  const ledger = new MemoryLedger();
  ledger.record({ id: 'basis-a', release: '2.4', origin: 'maintainer', status: 'ready' });
  ledger.record({ id: 'basis-b', release: '2.4', origin: 'registry', status: 'ready' });
  ledger.record({ id: 'veto', release: '2.4', origin: 'maintainer', status: 'hold' });
  assert.equal(ledger.authorized('2.4', 0, ['basis-a', 'basis-b']), false);
});

test('queued submission has no effect until a recorded commit', () => {
  const result = simulatePublication(['submit', 'restart', 'redeliver'], 'fenced');
  assert.equal(result.observed.status, 'queued');
  assert.equal(result.completed, false);
  assert.deepEqual(result.effects, []);
  assert.equal(result.trace.at(-1)?.event, 'redeliver');
});
