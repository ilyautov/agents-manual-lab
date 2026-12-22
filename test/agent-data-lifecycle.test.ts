import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { agentDataNumbers } from '../labs/agent-data/run.ts';
import { AgentDataStore, createDataStore, createDeletionLedger, restoreBackup } from '../labs/agent-data/store.ts';
import { projectTrace } from '../labs/agent-data/ingress.ts';

const datasetId = 'atlas-test';
const target = { tenantId: 'T-101', subjectId: 'S-101' };
const sameTenant = { tenantId: 'T-101', subjectId: 'S-102' };
const otherTenant = { tenantId: 'T-102', subjectId: 'S-101' };
const raw = { language: 'ru', channel: 'mail', email: 'canary@example.invalid', mayRemember: true };
const script = fileURLToPath(new URL('../labs/agent-data/run.ts', import.meta.url));

function readCounts(file: string, scope = target) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return ['memory', 'retrieval_index', 'trace'].map((table) =>
      db.prepare(`SELECT count(*) AS n FROM ${table} WHERE tenant_id = ? AND subject_id = ?`)
        .get(scope.tenantId, scope.subjectId)?.n);
  } finally {
    db.close();
  }
}

function fixture(t: { after: (fn: () => void) => void }) {
  const directory = mkdtempSync(join(tmpdir(), 'atlas-agent-data-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const ledger = join(directory, 'deletions.sqlite');
  createDeletionLedger(ledger, datasetId);
  const live = join(directory, 'live.sqlite');
  createDataStore(live, datasetId);
  return { directory, ledger, live, store: new AgentDataStore(live, { path: ledger, datasetId, minimumEpoch: 0 }) };
}

test('повторы отклоняются после удаления, выборочно очищается и хранилище', (t) => {
  const { store, live, ledger, directory } = fixture(t);
  assert.equal(store.remember(target, raw, false), 'permission-denied');
  assert.deepEqual(readCounts(live), [0, 0, 0]);
  assert.equal(store.remember(target, raw, true), 'stored');
  assert.equal(store.remember(sameTenant, { language: 'en', channel: 'chat' }, true), 'stored');
  assert.equal(store.remember(otherTenant, { language: 'en', channel: 'mail' }, true), 'stored');
  const job = store.indexJob(target)!;
  assert.equal(store.runIndexJob(job), 'indexed');
  assert.deepEqual(store.search(target, 'mail'), { language: 'ru', channel: 'mail' });
  const trace = projectTrace(target, 'preference-stored', 'ok');
  assert.equal(store.replayTrace(trace), 'audit-only');
  const currentDb = new DatabaseSync(live);
  currentDb.prepare('DELETE FROM retrieval_index WHERE tenant_id = ? AND subject_id = ?')
    .run(sameTenant.tenantId, sameTenant.subjectId);
  currentDb.close();
  const backup = store.backup(join(directory, 'before.sqlite'), 0, 5);
  if (process.platform !== 'win32') assert.equal(statSync(backup.path).mode & 0o777, 0o600);
  assert.deepEqual(readCounts(backup.path), [1, 1, 1]);
  assert.deepEqual(readCounts(backup.path, sameTenant), [1, 0, 1]);
  for (const file of [live, ledger, backup.path]) {
    assert.equal(readFileSync(file).includes(raw.email), false);
  }

  const epoch = store.erase(target);
  assert.equal(store.erase(target), epoch);
  const reopened = new AgentDataStore(live, { path: ledger, datasetId, minimumEpoch: epoch });
  assert.equal(reopened.replayTrace(trace), 'subject-deleted');
  assert.equal(reopened.runIndexJob(job), 'subject-deleted');
  assert.equal(reopened.remember(target, raw, true), 'subject-deleted');
  assert.equal(reopened.read(target), undefined);
  assert.equal(reopened.search(target, 'mail'), undefined);
  assert.deepEqual(readCounts(live), [0, 0, 0]);
  assert.deepEqual(readCounts(backup.path), [1, 1, 1]);

  const expiredDestination = join(directory, 'expired.sqlite');
  assert.throws(() => restoreBackup(backup, expiredDestination, { path: ledger, datasetId, minimumEpoch: epoch }, 5),
    { code: 'BACKUP_EXPIRED' });
  assert.equal(existsSync(expiredDestination), false);
  assert.equal(existsSync(backup.path), true);

  const restored = join(directory, 'restored.sqlite');
  restoreBackup(backup, restored, { path: ledger, datasetId, minimumEpoch: epoch }, 4);
  if (process.platform !== 'win32') assert.equal(statSync(restored).mode & 0o777, 0o600);
  assert.throws(() => restoreBackup(backup, restored, { path: ledger, datasetId, minimumEpoch: epoch }, 4),
    { code: 'EEXIST' });
  assert.deepEqual(readCounts(restored, sameTenant), [1, 1, 1]);
  const verifier = new AgentDataStore(restored, { path: ledger, datasetId, minimumEpoch: epoch });
  assert.equal(verifier.read(target), undefined);
  assert.equal(verifier.search(target, 'mail'), undefined);
  assert.equal(verifier.runIndexJob(job), 'subject-deleted');
  assert.equal(verifier.replayTrace(trace), 'subject-deleted');
  assert.deepEqual(readCounts(restored), [0, 0, 0]);
  assert.deepEqual(verifier.search(sameTenant, 'chat'), { language: 'en', channel: 'chat' });
  assert.deepEqual(verifier.search(otherTenant, 'mail'), { language: 'en', channel: 'mail' });
  assert.deepEqual(readCounts(restored, otherTenant), [1, 1, 1]);
  const verifierModule = new URL('../labs/agent-data/store.ts', import.meta.url).href;
  const freshProcess = `
    import { AgentDataStore } from ${JSON.stringify(verifierModule)};
    const [file, currentLedger, datasetId, minEpoch, oldJob, oldTrace] = process.argv.slice(1);
    const store = new AgentDataStore(file, { path: currentLedger, datasetId, minimumEpoch: Number(minEpoch) });
    const job = JSON.parse(oldJob);
    console.log(JSON.stringify({
      memory: store.read(job.scope) ?? null,
      index: store.search(job.scope, 'mail') ?? null,
      job: store.runIndexJob(job),
      trace: store.replayTrace(JSON.parse(oldTrace)),
    }));
  `;
  const output = execFileSync(process.execPath, [
    '--input-type=module', '--eval', freshProcess, restored, ledger, datasetId, String(epoch),
    JSON.stringify(job), JSON.stringify(trace),
  ], { encoding: 'utf8' });
  assert.deepEqual(JSON.parse(output), {
    memory: null, index: null, job: 'subject-deleted', trace: 'subject-deleted',
  });
});

test('без актуального реестра удалений нельзя читать данные, искать их по индексу или восстанавливать копию', (t) => {
  const { store, ledger, directory } = fixture(t);
  store.remember(target, raw, true);
  const backup = store.backup(join(directory, 'before.sqlite'), 0, 5);
  const stale = join(directory, 'stale.sqlite');
  copyFileSync(ledger, stale);
  const epoch = store.erase(target);
  const missing = join(directory, 'missing.sqlite');
  const broken = join(directory, 'broken.sqlite');
  const wrongSchema = new DatabaseSync(broken);
  wrongSchema.exec('CREATE TABLE alien (id INTEGER)');
  wrongSchema.close();

  const foreign = join(directory, 'foreign.sqlite');
  const foreignData = join(directory, 'foreign-data.sqlite');
  const foreignId = 'other-dataset';
  createDeletionLedger(foreign, foreignId);
  createDataStore(foreignData, foreignId);
  const foreignStore = new AgentDataStore(foreignData, { path: foreign, datasetId: foreignId, minimumEpoch: 0 });
  assert.equal(foreignStore.erase(sameTenant), epoch);
  const wrongLedger = { path: foreign, datasetId: foreignId, minimumEpoch: epoch };
  assert.throws(() => new AgentDataStore(backup.path, wrongLedger).read(target), { code: 'DATASET_MISMATCH' });
  const wrongDestination = join(directory, 'restore-wrong-dataset.sqlite');
  assert.throws(() => restoreBackup(backup, wrongDestination, wrongLedger, 4), { code: 'DATASET_MISMATCH' });
  assert.equal(existsSync(wrongDestination), false);

  for (const [path, code] of [
    [missing, 'LEDGER_UNAVAILABLE'], [broken, 'LEDGER_UNAVAILABLE'],
    [stale, 'LEDGER_STALE'], [foreign, 'DATASET_MISMATCH'],
  ]) {
    const control = { path, datasetId, minimumEpoch: epoch };
    const restored = join(directory, `restore-${code}.sqlite`);
    const closed = new AgentDataStore(backup.path, control);
    assert.throws(() => closed.read(target), { code });
    assert.throws(() => closed.search(target, 'mail'), { code });
    assert.throws(() => restoreBackup(backup, restored, control, 4), { code });
    assert.equal(existsSync(restored), false);
  }
  assert.equal(existsSync(missing), false);
  assert.deepEqual(readCounts(backup.path), [1, 1, 1]);
});

test('после сбоя очистки реестр закрывает доступ, повтор удаляет оставшиеся строки', (t) => {
  const { store, live, ledger } = fixture(t);
  store.remember(target, raw, true);
  const db = new DatabaseSync(live);
  try {
    db.exec(`
      CREATE TRIGGER stop_cleanup BEFORE DELETE ON memory
      BEGIN SELECT RAISE(ABORT, 'simulated cleanup failure'); END;
    `);
    assert.throws(() => store.erase(target), /simulated cleanup failure/);
    db.exec('DROP TRIGGER stop_cleanup');
  } finally {
    db.close();
  }
  assert.deepEqual(readCounts(live), [1, 1, 1]);
  const reopened = new AgentDataStore(live, { path: ledger, datasetId, minimumEpoch: 1 });
  assert.equal(reopened.read(target), undefined);
  assert.equal(reopened.search(target, 'mail'), undefined);
  assert.equal(reopened.erase(target), 1);
  assert.deepEqual(readCounts(live), [0, 0, 0]);
});

test('вывод стенда повторим при новом процессе, копия и срок хранения проверены', () => {
  const saved = agentDataNumbers();
  assert.deepEqual(saved, {
    before: { memory: 1, index: 1, trace: 1 },
    afterDelete: { memory: 0, index: 0, trace: 0 },
    afterRestore: { memory: 0, index: 0, trace: 0 },
    controls: { sameTenant: 1, otherTenantSameSubject: 1 },
    masked: { rawHits: 0 },
    rejected: { traceReplay: 1, indexJob: 1, missingLedger: 1, staleLedger: 1 },
    backup: { retainedBeforeExpiry: 1, expired: 1 },
  });
  const reopened = JSON.parse(execFileSync(process.execPath, [script], { encoding: 'utf8' }));
  assert.deepEqual(reopened.numbers, saved);
  assert.deepEqual(reopened.trace.map(({ event }: { event: string }) => event), [
    'stored', 'backup-created', 'erased', 'old-trace-replayed', 'old-index-job-retried',
    'restore-missing-ledger', 'restore-stale-ledger', 'restore-published', 'backup-expired',
  ]);
  assert.equal(JSON.stringify(reopened).includes('example.invalid'), false);
});
