import { chmodSync, closeSync, copyFileSync, existsSync, linkSync, mkdtempSync, openSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { projectPreference, projectScope, projectTrace, type Preference, type Scope, type Trace } from './ingress.ts';

export type LedgerControl = { path: string; datasetId: string; minimumEpoch: number };
export type Backup = { path: string; expiresAt: number };
type IndexJob = { scope: Scope; revision: number };
type StoredPreference = Preference & { revision: number };
type LifecycleErrorCode = 'LEDGER_UNAVAILABLE' | 'LEDGER_STALE' | 'BACKUP_EXPIRED' | 'DATASET_MISMATCH';

function lifecycleError(code: LifecycleErrorCode, cause?: unknown) {
  return Object.assign(new Error(code, { cause }), { code });
}

function transaction<T>(db: DatabaseSync, operation: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = operation();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function initialize(path: string, datasetId: string, schema: string) {
  closeSync(openSync(path, 'wx', 0o600));
  const db = new DatabaseSync(path);
  try {
    transaction(db, () => {
      db.exec('CREATE TABLE dataset (id TEXT PRIMARY KEY CHECK (length(id) > 0)) STRICT;');
      db.prepare('INSERT INTO dataset VALUES (?)').run(datasetId);
      db.exec(schema);
    });
  } finally {
    db.close();
  }
}

export function createDeletionLedger(path: string, datasetId: string) {
  initialize(path, datasetId, `
    CREATE TABLE watermark (epoch INTEGER NOT NULL CHECK (epoch >= 0)) STRICT;
    INSERT INTO watermark VALUES (0);
    CREATE TABLE tombstones (
      tenant_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      epoch INTEGER NOT NULL UNIQUE CHECK (epoch > 0),
      PRIMARY KEY (tenant_id, subject_id)
    ) STRICT;
  `);
}

export function createDataStore(path: string, datasetId: string) {
  initialize(path, datasetId, `
    CREATE TABLE memory (
      tenant_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK (revision > 0),
      language TEXT NOT NULL CHECK (language IN ('ru', 'en')),
      channel TEXT NOT NULL CHECK (channel IN ('mail', 'chat')),
      PRIMARY KEY (tenant_id, subject_id)
    ) STRICT;
    CREATE TABLE retrieval_index (
      tenant_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      revision INTEGER NOT NULL,
      channel TEXT NOT NULL CHECK (channel IN ('mail', 'chat')),
      PRIMARY KEY (tenant_id, subject_id)
    ) STRICT;
    CREATE TABLE trace (
      tenant_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      event TEXT NOT NULL CHECK (event IN ('preference-stored', 'preference-read')),
      result TEXT NOT NULL CHECK (result IN ('ok', 'miss'))
    ) STRICT;
  `);
}

function withLedger<T>(control: LedgerControl, operation: (ledger: DatabaseSync, epoch: number) => T): T {
  if (!Number.isSafeInteger(control.minimumEpoch) || control.minimumEpoch < 0) {
    throw new RangeError('minimumEpoch must be a non-negative integer');
  }
  if (!existsSync(control.path)) throw lifecycleError('LEDGER_UNAVAILABLE');
  const ledger = new DatabaseSync(control.path, { timeout: 1000 });
  try {
    return transaction(ledger, () => {
      let epoch: unknown;
      let ledgerDataset: unknown;
      try {
        ledgerDataset = ledger.prepare('SELECT id FROM dataset').get()?.id;
        epoch = ledger.prepare('SELECT epoch FROM watermark').get()?.epoch;
      } catch (cause) {
        throw lifecycleError('LEDGER_UNAVAILABLE', cause);
      }
      if (ledgerDataset !== control.datasetId) throw lifecycleError('DATASET_MISMATCH');
      if (typeof epoch !== 'number' || !Number.isSafeInteger(epoch) || epoch < 0) {
        throw lifecycleError('LEDGER_UNAVAILABLE');
      }
      if (epoch < control.minimumEpoch) throw lifecycleError('LEDGER_STALE');
      return operation(ledger, epoch);
    });
  } finally {
    ledger.close();
  }
}

function withData<T>(path: string, datasetId: string, operation: (db: DatabaseSync) => T): T {
  if (!existsSync(path)) throw new Error('Agent data store is missing');
  const db = new DatabaseSync(path, { timeout: 1000 });
  try {
    if (db.prepare('SELECT id FROM dataset').get()?.id !== datasetId) throw lifecycleError('DATASET_MISMATCH');
    return operation(db);
  } finally {
    db.close();
  }
}

function deletionEpoch(ledger: DatabaseSync, scope: Scope) {
  return ledger.prepare('SELECT epoch FROM tombstones WHERE tenant_id = ? AND subject_id = ?')
    .get(scope.tenantId, scope.subjectId)?.epoch as number | undefined;
}

function eraseRows(db: DatabaseSync, scope: Scope) {
  for (const table of ['retrieval_index', 'memory', 'trace']) {
    db.prepare(`DELETE FROM ${table} WHERE tenant_id = ? AND subject_id = ?`).run(scope.tenantId, scope.subjectId);
  }
}

function applyDeletions(db: DatabaseSync, ledger: DatabaseSync) {
  const scopes = ledger.prepare('SELECT tenant_id AS tenantId, subject_id AS subjectId FROM tombstones').all();
  for (const scope of scopes) eraseRows(db, projectScope(scope));
}

function rebuildIndex(db: DatabaseSync) {
  db.exec(`
    DELETE FROM retrieval_index;
    INSERT INTO retrieval_index (tenant_id, subject_id, revision, channel)
      SELECT tenant_id, subject_id, revision, channel FROM memory;
  `);
}

function currentPreference(db: DatabaseSync, scope: Scope) {
  return db.prepare('SELECT language, channel, revision FROM memory WHERE tenant_id = ? AND subject_id = ?')
    .get(scope.tenantId, scope.subjectId) as StoredPreference | undefined;
}

function indexPreference(db: DatabaseSync, scope: Scope, memory: StoredPreference) {
  db.prepare(`
    INSERT INTO retrieval_index VALUES (?, ?, ?, ?)
    ON CONFLICT (tenant_id, subject_id) DO UPDATE SET revision = excluded.revision, channel = excluded.channel
  `).run(scope.tenantId, scope.subjectId, memory.revision, memory.channel);
}

function safeTime(time: number) {
  if (!Number.isSafeInteger(time) || time < 0) throw new RangeError('Time must be a non-negative integer');
  return time;
}

export class AgentDataStore {
  readonly #path: string;
  readonly #control: LedgerControl;

  constructor(path: string, control: LedgerControl) {
    this.#path = path;
    this.#control = { ...control };
  }

  remember(scope: Scope, payload: unknown, mayRemember: boolean) {
    scope = projectScope(scope);
    if (mayRemember !== true) return 'permission-denied';
    return withLedger(this.#control, (ledger) => {
      if (deletionEpoch(ledger, scope) !== undefined) return 'subject-deleted';
      const preference = projectPreference(payload);
      return withData(this.#path, this.#control.datasetId, (db) => transaction(db, () => {
        const { tenantId, subjectId } = scope;
        const revision = (currentPreference(db, scope)?.revision ?? 0) + 1;
        db.prepare(`
          INSERT INTO memory VALUES (?, ?, ?, ?, ?)
          ON CONFLICT (tenant_id, subject_id) DO UPDATE SET
            revision = excluded.revision, language = excluded.language, channel = excluded.channel
        `).run(tenantId, subjectId, revision, preference.language, preference.channel);
        indexPreference(db, scope, { ...preference, revision });
        const trace = projectTrace(scope, 'preference-stored', 'ok');
        db.prepare('INSERT INTO trace VALUES (?, ?, ?, ?)').run(trace.tenantId, trace.subjectId, trace.event, trace.result);
        return 'stored';
      }));
    });
  }

  read(scope: Scope): Preference | undefined {
    scope = projectScope(scope);
    return withLedger(this.#control, (ledger) => {
      if (deletionEpoch(ledger, scope) !== undefined) return undefined;
      return withData(this.#path, this.#control.datasetId, (db) => {
        const memory = currentPreference(db, scope);
        return memory && projectPreference(memory);
      });
    });
  }

  search(scope: Scope, channel: Preference['channel']): Preference | undefined {
    scope = projectScope(scope);
    return withLedger(this.#control, (ledger) => {
      if (deletionEpoch(ledger, scope) !== undefined) return undefined;
      return withData(this.#path, this.#control.datasetId, (db) => {
        const row = db.prepare(`
          SELECT m.language, m.channel FROM retrieval_index AS i
          JOIN memory AS m USING (tenant_id, subject_id, revision)
          WHERE i.tenant_id = ? AND i.subject_id = ? AND i.channel = ?
        `).get(scope.tenantId, scope.subjectId, channel);
        return row && projectPreference(row);
      });
    });
  }

  indexJob(scope: Scope): IndexJob | undefined {
    scope = projectScope(scope);
    return withLedger(this.#control, (ledger) => {
      if (deletionEpoch(ledger, scope) !== undefined) return undefined;
      return withData(this.#path, this.#control.datasetId, (db) => {
        const memory = currentPreference(db, scope);
        return memory && { scope, revision: memory.revision };
      });
    });
  }

  runIndexJob(job: IndexJob) {
    const scope = projectScope(job.scope);
    return withLedger(this.#control, (ledger) => {
      if (deletionEpoch(ledger, scope) !== undefined) return 'subject-deleted';
      return withData(this.#path, this.#control.datasetId, (db) => {
        const memory = currentPreference(db, scope);
        if (!memory || memory.revision !== job.revision) return 'revision-mismatch';
        indexPreference(db, scope, memory);
        return 'indexed';
      });
    });
  }

  replayTrace(trace: Trace) {
    const event = projectTrace(trace, trace.event, trace.result);
    return withLedger(this.#control, (ledger) =>
      deletionEpoch(ledger, event) === undefined ? 'audit-only' : 'subject-deleted');
  }

  erase(scope: Scope) {
    scope = projectScope(scope);
    const epoch = withLedger(this.#control, (ledger, current) => {
      withData(this.#path, this.#control.datasetId, () => {});
      const erased = deletionEpoch(ledger, scope);
      if (erased !== undefined) return erased;
      const next = current + 1;
      ledger.prepare('INSERT INTO tombstones VALUES (?, ?, ?)').run(scope.tenantId, scope.subjectId, next);
      ledger.prepare('UPDATE watermark SET epoch = ?').run(next);
      return next;
    });
    // Commit the denial before scrubbing. On interruption, reads still obey the tombstone.
    const fresh = { ...this.#control, minimumEpoch: Math.max(this.#control.minimumEpoch, epoch) };
    withLedger(fresh, () => withData(this.#path, fresh.datasetId, (db) =>
      transaction(db, () => eraseRows(db, scope))));
    return epoch;
  }

  backup(path: string, now: number, retainFor: number): Backup {
    const expiresAt = safeTime(safeTime(now) + safeTime(retainFor));
    withLedger(this.#control, (ledger) => withData(this.#path, this.#control.datasetId, (db) => {
      transaction(db, () => applyDeletions(db, ledger));
      publishFile(path, (candidate) => db.prepare('VACUUM INTO ?').run(candidate));
    }));
    return { path, expiresAt };
  }
}

function publishFile(destination: string, prepare: (candidate: string) => void) {
  const staging = mkdtempSync(join(dirname(destination), '.agent-data-staging-'));
  const candidate = join(staging, 'candidate.sqlite');
  try {
    prepare(candidate);
    chmodSync(candidate, 0o600);
    // The staged file and destination share a filesystem. A hard link publishes without overwriting.
    linkSync(candidate, destination);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

export function restoreBackup(backup: Backup, destination: string, control: LedgerControl, now: number) {
  if (safeTime(now) >= safeTime(backup.expiresAt)) throw lifecycleError('BACKUP_EXPIRED');
  withLedger(control, (ledger) => publishFile(destination, (candidate) => {
    copyFileSync(backup.path, candidate);
    withData(candidate, control.datasetId, (db) => transaction(db, () => {
      applyDeletions(db, ledger);
      rebuildIndex(db);
    }));
  }));
}

export function expireBackup(backup: Backup, now: number): boolean {
  if (safeTime(now) < safeTime(backup.expiresAt)) return false;
  rmSync(backup.path, { force: true });
  return true;
}
