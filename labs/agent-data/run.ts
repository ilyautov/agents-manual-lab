import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { type Scope, type Trace } from './ingress.ts';
import { AgentDataStore, createDataStore, createDeletionLedger, expireBackup, restoreBackup } from './store.ts';

const datasetId = 'atlas-data-fixture';
const target = { tenantId: 'T-101', subjectId: 'S-101' };
const sameTenant = { tenantId: 'T-101', subjectId: 'S-102' };
const otherTenant = { tenantId: 'T-102', subjectId: 'S-101' };
const raw = {
  language: 'ru',
  channel: 'mail',
  email: 'atlas-person@example.invalid',
  note: 'atlas-synthetic-private-note',
};

function presence(path: string, scope: Scope) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const count = (table: 'memory' | 'retrieval_index' | 'trace') =>
      Number(db.prepare(`SELECT count(*) AS n FROM ${table} WHERE tenant_id = ? AND subject_id = ?`)
        .get(scope.tenantId, scope.subjectId)?.n);
    return { memory: count('memory'), index: count('retrieval_index'), trace: count('trace') };
  } finally {
    db.close();
  }
}

function readStoredTrace(path: string, scope: Scope) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const row = db.prepare(`
      SELECT tenant_id AS tenantId, subject_id AS subjectId, event, result
      FROM trace WHERE tenant_id = ? AND subject_id = ?
    `).get(scope.tenantId, scope.subjectId);
    assert.ok(row);
    return { ...row } as Trace;
  } finally {
    db.close();
  }
}

function expectBlocked(action: () => void, code: string, destination: string) {
  assert.throws(action, { code });
  assert.equal(existsSync(destination), false);
  return 1;
}

export function runAgentData() {
  const root = mkdtempSync(join(tmpdir(), 'atlas-agent-data-'));
  try {
    const controlDirectory = join(root, 'control');
    const backupDirectory = join(root, 'backups');
    const dataDirectory = join(root, 'data');
    for (const directory of [controlDirectory, backupDirectory, dataDirectory]) {
      mkdirSync(directory, { mode: 0o700 });
    }
    const ledger = join(controlDirectory, 'current-deletions.sqlite');
    const live = join(dataDirectory, 'agent.sqlite');
    createDeletionLedger(ledger, datasetId);
    createDataStore(live, datasetId);
    const current = new AgentDataStore(live, { path: ledger, datasetId, minimumEpoch: 0 });
    assert.equal(current.remember(target, raw, true), 'stored');
    assert.equal(current.remember(sameTenant, { language: 'en', channel: 'chat' }, true), 'stored');
    assert.equal(current.remember(otherTenant, { language: 'en', channel: 'mail' }, true), 'stored');
    const previousTrace = readStoredTrace(live, target);
    const previousJob = current.indexJob(target);
    assert.ok(previousJob);
    const before = presence(live, target);
    assert.deepEqual(current.search(target, 'mail'), { language: 'ru', channel: 'mail' });

    const backup = current.backup(join(backupDirectory, 'before.sqlite'), 0, 5);
    const staleLedger = join(controlDirectory, 'stale-deletions.sqlite');
    copyFileSync(ledger, staleLedger);
    const markers = [raw.email, raw.note];
    const rawHits = [live, ledger, backup.path].reduce((total, path) => {
      const contents = readFileSync(path);
      return total + markers.filter((marker) => contents.includes(marker)).length;
    }, 0);

    const epoch = current.erase(target);
    const control = { path: ledger, datasetId, minimumEpoch: epoch };
    const reopened = new AgentDataStore(live, control);
    const oldTraceResult = reopened.replayTrace(previousTrace);
    const oldIndexResult = reopened.runIndexJob(previousJob);
    assert.equal(reopened.read(target), undefined);
    assert.equal(reopened.search(target, 'mail'), undefined);
    const afterDelete = presence(live, target);
    const retainedBeforeExpiry = presence(backup.path, target).memory;

    const destination = join(dataDirectory, 'restored.sqlite');
    const missingLedger = expectBlocked(
      () => restoreBackup(backup, destination, { ...control, path: join(controlDirectory, 'missing.sqlite') }, 4),
      'LEDGER_UNAVAILABLE', destination,
    );
    const stale = expectBlocked(
      () => restoreBackup(backup, destination, { ...control, path: staleLedger }, 4),
      'LEDGER_STALE', destination,
    );
    restoreBackup(backup, destination, control, 4);
    const restored = new AgentDataStore(destination, control);
    const afterRestore = presence(destination, target);
    assert.equal(restored.read(target), undefined);
    assert.equal(restored.search(target, 'mail'), undefined);

    assert.equal(expireBackup(backup, 4), false);
    assert.equal(existsSync(backup.path), true);
    const elapsed = expireBackup(backup, 5);
    const numbers = {
      before,
      afterDelete,
      afterRestore,
      controls: {
        sameTenant: Number(restored.search(sameTenant, 'chat')?.language === 'en'),
        otherTenantSameSubject: Number(restored.search(otherTenant, 'mail')?.language === 'en'),
      },
      masked: { rawHits },
      rejected: {
        traceReplay: Number(oldTraceResult === 'subject-deleted'),
        indexJob: Number(oldIndexResult === 'subject-deleted'),
        missingLedger,
        staleLedger: stale,
      },
      backup: { retainedBeforeExpiry, expired: Number(elapsed && !existsSync(backup.path)) },
    };
    const trace = [
      { event: 'stored', target: before },
      { event: 'backup-created' },
      { event: 'erased', epoch, target: afterDelete },
      { event: 'old-trace-replayed', result: oldTraceResult },
      { event: 'old-index-job-retried', result: oldIndexResult },
      { event: 'restore-missing-ledger', result: 'blocked' },
      { event: 'restore-stale-ledger', result: 'blocked' },
      { event: 'restore-published', target: afterRestore, controls: numbers.controls },
      { event: 'backup-expired', expired: numbers.backup.expired },
    ];
    return { trace, numbers };
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
}

export function agentDataNumbers() {
  return runAgentData().numbers;
}

if (import.meta.main) console.log(JSON.stringify(runAgentData(), null, 2));
