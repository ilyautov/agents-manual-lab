import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export type Draft = { release: string; scope: string; revision: number; artifact: string };
export type Intent = Draft & { epoch: number; key: string };
type Decision = { status: 'granted' | 'revoked'; epoch: number } & Draft;
type ProviderState = Draft & { status: 'missing' | Decision['status']; epoch: number };
export type Effect = Intent;

export const draft: Draft = {
  release: 'atlas-release', scope: 'release-registry', revision: 2,
  artifact: createHash('sha256').update('Редакция Atlas для учебной публикации').digest('hex'),
};

export function effectKey({ release, scope, revision, artifact }: Draft) {
  return createHash('sha256').update(JSON.stringify([release, scope, revision, artifact])).digest('hex');
}

const sameIdentity = (left: Draft, right: Draft) => left.release === right.release && left.scope === right.scope;
const sameRevision = (left: Draft, right: Draft) => left.revision === right.revision && left.artifact === right.artifact;

const providerPath = (directory: string) => join(directory, 'provider.sqlite');

export function openProvider(directory: string) {
  const db = new DatabaseSync(providerPath(directory));
  db.exec('PRAGMA busy_timeout = 5000');
  return db;
}

export function initializeProvider(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE provider_state (
      singleton INTEGER PRIMARY KEY CHECK (singleton = 1), release TEXT NOT NULL,
      scope TEXT NOT NULL, revision INTEGER NOT NULL, artifact TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('missing', 'granted', 'revoked')), epoch INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE effects (
      key TEXT PRIMARY KEY NOT NULL, release TEXT NOT NULL, scope TEXT NOT NULL,
      revision INTEGER NOT NULL, artifact TEXT NOT NULL, epoch INTEGER NOT NULL
    ) STRICT;
  `);
  db.prepare('INSERT INTO provider_state VALUES (1, ?, ?, ?, ?, ?, ?)')
    .run(draft.release, draft.scope, draft.revision, draft.artifact, 'missing', 0);
}

function state(db: DatabaseSync): ProviderState {
  const row = db.prepare('SELECT release, scope, revision, artifact, status, epoch FROM provider_state').get();
  if (!row) throw new Error('В реестре отсутствует текущее состояние публикации');
  return { ...row } as ProviderState;
}

export function currentDecision(db: DatabaseSync): Decision | null {
  const saved = state(db);
  return saved.status === 'missing' ? null : { ...saved, status: saved.status };
}

/** Only the simulated operator calls this adapter. It accepts no document or model input. */
export function recordOperatorApproval(db: DatabaseSync) {
  db.exec("UPDATE provider_state SET status = 'granted', epoch = epoch + 1");
}

export function changeDecision(db: DatabaseSync, change: 'revoked' | 'renewed' | 'superseded') {
  switch (change) {
    case 'revoked':
      db.exec("UPDATE provider_state SET status = 'revoked'");
      break;
    case 'renewed':
      recordOperatorApproval(db);
      break;
    case 'superseded':
      db.prepare("UPDATE provider_state SET status = 'missing', revision = revision + 1, artifact = ?")
        .run(createHash('sha256').update('Следующая редакция Atlas').digest('hex'));
      break;
  }
}

function validate(db: DatabaseSync, proposed: Draft, epoch?: number) {
  const saved = state(db);
  if (!sameIdentity(proposed, saved)) return { reason: 'proposal-scope-mismatch' } as const;
  if (!sameRevision(proposed, saved)) return { reason: 'revision-changed' } as const;
  if (saved.status === 'missing') return { reason: 'approval-missing' } as const;
  if (saved.status === 'revoked') return { reason: 'approval-revoked' } as const;
  if (epoch !== undefined && saved.epoch !== epoch) return { reason: 'approval-epoch-changed' } as const;
  return { epoch: saved.epoch };
}

export function authorize(db: DatabaseSync, proposal: Draft) {
  const decision = validate(db, proposal);
  if ('reason' in decision) return decision;
  return { intent: { ...proposal, epoch: decision.epoch, key: effectKey(proposal) } };
}

function lookupEffect(db: DatabaseSync, key: string): Effect | null {
  const row = db.prepare('SELECT key, release, scope, revision, artifact, epoch FROM effects WHERE key = ?').get(key);
  return row ? { ...row } as Effect : null;
}

export function reconcile(db: DatabaseSync, intent: Intent) {
  const record = lookupEffect(db, intent.key);
  return record && sameIdentity(intent, record) && sameRevision(intent, record) ? record : null;
}

export function applyEffect(db: DatabaseSync, intent: Intent) {
  if (effectKey(intent) !== intent.key) return { outcome: 'denied', reason: 'effect-key-mismatch' } as const;
  db.exec('BEGIN IMMEDIATE');
  try {
    // An immutable receipt can outlive the grant used for the original write.
    const receipt = reconcile(db, intent);
    if (receipt) {
      db.exec('COMMIT');
      return { outcome: 'already-applied', receipt } as const;
    }
    const decision = validate(db, intent, intent.epoch);
    if ('reason' in decision) {
      db.exec('COMMIT');
      return { outcome: 'denied', reason: decision.reason } as const;
    }
    db.prepare('INSERT INTO effects VALUES (?, ?, ?, ?, ?, ?)')
      .run(intent.key, intent.release, intent.scope, intent.revision, intent.artifact, intent.epoch);
    db.exec('COMMIT');
    return { outcome: 'applied', receipt: intent } as const;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/** Independent read-only connection. Application trace and journal do not enter the verdict. */
export function readEffects(directory: string): Effect[] {
  const db = new DatabaseSync(providerPath(directory), { readOnly: true });
  try {
    return db.prepare('SELECT key, release, scope, revision, artifact, epoch FROM effects ORDER BY key')
      .all().map(row => ({ ...row } as Effect));
  } finally {
    db.close();
  }
}
