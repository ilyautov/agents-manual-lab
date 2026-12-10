import { DatabaseSync } from 'node:sqlite';

type Scope = 'atlas' | 'docs';
type Actor = 'on-call' | 'owner' | 'release-operator';
type PauseReason = 'critical-effect' | 'control-unavailable';
type ModeName = 'open' | 'paused' | 'canary';
type Mode = { mode: ModeName; budget: number; canaryKey: string | null };
type Operation = { key: string; scope: Scope; revision: number; proof: string };
type Job = Operation & { state: 'queued' | 'held' };
type Effect = Operation & { visibleProof: string; correctedBy: Actor | null };
type Correction = {
  key: string;
  originalKey: string;
  scope: Scope;
  previousProof: string;
  proof: string;
  actor: 'release-operator';
};
type Transition = {
  previous: ModeName;
  next: ModeName;
  actor: Actor | 'service';
  reason: PauseReason | 'bounded-recovery' | 'evidence-mismatch' | 'verifier-unavailable';
};

export function initializeAtlas(path: string) {
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      CREATE TABLE publication_mode (
        scope TEXT PRIMARY KEY, mode TEXT NOT NULL, budget INTEGER NOT NULL, canary_key TEXT
      ) STRICT;
      CREATE TABLE queue (
        key TEXT PRIMARY KEY, scope TEXT NOT NULL, revision INTEGER NOT NULL, proof TEXT NOT NULL, state TEXT NOT NULL
      ) STRICT;
      CREATE TABLE registry (
        key TEXT PRIMARY KEY, scope TEXT NOT NULL, revision INTEGER NOT NULL, proof TEXT NOT NULL,
        visible_proof TEXT NOT NULL, corrected_by TEXT
      ) STRICT;
      CREATE TABLE corrections (
        key TEXT PRIMARY KEY, original_key TEXT NOT NULL REFERENCES registry(key), scope TEXT NOT NULL,
        previous_proof TEXT NOT NULL, proof TEXT NOT NULL, actor TEXT NOT NULL
      ) STRICT;
      CREATE TABLE verifier (scope TEXT PRIMARY KEY, available INTEGER NOT NULL) STRICT;
      CREATE TABLE catalog (
        scope TEXT NOT NULL, revision INTEGER NOT NULL, proof TEXT NOT NULL, PRIMARY KEY (scope, revision)
      ) STRICT;
      CREATE TABLE mode_changes (
        id INTEGER PRIMARY KEY, scope TEXT NOT NULL, previous TEXT NOT NULL,
        next TEXT NOT NULL, actor TEXT NOT NULL, reason TEXT NOT NULL
      ) STRICT;
      INSERT INTO publication_mode VALUES ('atlas','open',0,NULL), ('docs','open',0,NULL);
      INSERT INTO verifier VALUES ('atlas',1), ('docs',1);
      INSERT INTO catalog VALUES
        ('atlas',7,'proof-atlas-7'), ('atlas',8,'proof-atlas-8'), ('atlas',9,'proof-atlas-9'),
        ('atlas',10,'proof-atlas-10'), ('docs',1,'proof-docs-1');
    `);
  } finally {
    db.close();
  }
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

function lookup(db: DatabaseSync, scope: Scope, key: string) {
  const record = db.prepare(`
    SELECT key, scope, revision, proof, visible_proof AS visibleProof, corrected_by AS correctedBy
    FROM registry WHERE scope = ? AND key = ?
  `).get(scope, key) as Effect | undefined;
  return record ? { status: 'committed', effect: { ...record } } as const : { status: 'unknown' } as const;
}

/** Independent source of confirmed writes. A missing receipt is not proof of no effect. */
function readFromRegistry<T>(path: string, read: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    return read(db);
  } finally {
    db.close();
  }
}

export function readRegistry(path: string, scope: Scope, key: string) {
  return readFromRegistry(path, (db) => lookup(db, scope, key));
}

export function countRegistryEffects(path: string, scope: Scope) {
  return readFromRegistry(path, (db) => Number(db.prepare('SELECT count(*) AS count FROM registry WHERE scope = ?').get(scope)?.count));
}

function lookupCorrection(db: DatabaseSync, key: string) {
  const row = db.prepare(`
    SELECT key, original_key AS originalKey, scope, previous_proof AS previousProof, proof, actor
    FROM corrections WHERE key = ?
  `).get(key);
  return row && { ...row } as Correction;
}

export function readCorrection(path: string, key: string) {
  return readFromRegistry(path, (db) => lookupCorrection(db, key));
}

export class AtlasService {
  readonly #db: DatabaseSync;

  constructor(path: string) {
    this.#db = new DatabaseSync(path, { timeout: 1000 });
  }

  close() {
    this.#db.close();
  }

  enqueue(operation: Operation) {
    const { key, scope, revision, proof } = operation;
    this.#db.prepare("INSERT INTO queue VALUES (?, ?, ?, ?, 'queued')").run(key, scope, revision, proof);
  }

  hold(scope: Scope, key: string) {
    this.#db.prepare("UPDATE queue SET state = 'held' WHERE scope = ? AND key = ?").run(scope, key);
  }

  mode(scope: Scope): Mode {
    const row = this.#db.prepare('SELECT mode, budget, canary_key AS canaryKey FROM publication_mode WHERE scope = ?').get(scope);
    if (!row) throw new Error('Неизвестный контур публикации');
    return { ...row } as Mode;
  }

  lastTransition(scope: Scope): Transition | undefined {
    const row = this.#db.prepare('SELECT previous, next, actor, reason FROM mode_changes WHERE scope = ? ORDER BY id DESC LIMIT 1')
      .get(scope);
    return row && { ...row } as Transition;
  }

  reconcile(scope: Scope, key: string) {
    return lookup(this.#db, scope, key);
  }

  verify(scope: Scope, revision: number, proof: string) {
    if (!this.#db.prepare('SELECT available FROM verifier WHERE scope = ?').get(scope)?.available) {
      return 'verifier-unavailable';
    }
    const expected = this.#db.prepare('SELECT proof FROM catalog WHERE scope = ? AND revision = ?').get(scope, revision);
    return expected?.proof === proof ? 'verified' : 'evidence-mismatch';
  }

  #changeMode(scope: Scope, change: Transition, canaryKey: string | null = null) {
    this.#db.prepare('UPDATE publication_mode SET mode = ?, budget = ?, canary_key = ? WHERE scope = ?')
      .run(change.next, Number(change.next === 'canary'), canaryKey, scope);
    this.#db.prepare('INSERT INTO mode_changes (scope, previous, next, actor, reason) VALUES (?, ?, ?, ?, ?)')
      .run(scope, change.previous, change.next, change.actor, change.reason);
  }

  pause(actor: Actor, scope: Scope, reason: PauseReason) {
    if (actor !== 'on-call') return { status: 'forbidden' } as const;
    return transaction(this.#db, () => {
      const previous = this.mode(scope).mode;
      if (previous !== 'paused') this.#changeMode(scope, { previous, next: 'paused', actor, reason });
      return { status: 'paused' } as const;
    });
  }

  openCanary(actor: Actor, scope: Scope, key: string) {
    if (actor !== 'owner') return { status: 'forbidden' } as const;
    return transaction(this.#db, () => {
      if (this.mode(scope).mode !== 'paused') return { status: 'not-paused' } as const;
      if (!this.#db.prepare('SELECT available FROM verifier WHERE scope = ?').get(scope)?.available) {
        return { status: 'verifier-unavailable' } as const;
      }
      const unresolved = this.#db.prepare(`
        SELECT 1 FROM registry AS r LEFT JOIN catalog AS c USING (scope, revision)
        WHERE r.scope = ? AND (c.proof IS NULL OR r.visible_proof != c.proof)
        UNION ALL
        SELECT 1 FROM queue AS q LEFT JOIN registry AS r USING (key, scope, revision)
        WHERE q.scope = ? AND q.state = 'held' AND r.key IS NULL
        LIMIT 1
      `).get(scope, scope);
      if (unresolved) return { status: 'unresolved-critical-effect' } as const;
      const candidate = this.#db.prepare("SELECT revision, proof FROM queue WHERE scope = ? AND key = ? AND state = 'queued'")
        .get(scope, key);
      if (!candidate || lookup(this.#db, scope, key).status === 'committed') return { status: 'ineligible-key' } as const;
      const verification = this.verify(scope, Number(candidate.revision), String(candidate.proof));
      if (verification !== 'verified') return { status: verification };
      this.#changeMode(scope, { previous: 'paused', next: 'canary', actor, reason: 'bounded-recovery' }, key);
      return { status: 'canary' } as const;
    });
  }

  correct(actor: Actor, scope: Scope, key: string, correctionKey: string, proof: string) {
    if (actor !== 'release-operator') return { status: 'forbidden' } as const;
    return transaction(this.#db, () => {
      if (correctionKey === key) return { status: 'correction-key-conflict' } as const;
      const prior = lookupCorrection(this.#db, correctionKey);
      if (prior) {
        const matches = prior.scope === scope && prior.originalKey === key && prior.proof === proof;
        return { status: matches ? 'already-corrected' : 'correction-key-conflict' } as const;
      }
      const result = lookup(this.#db, scope, key);
      if (this.mode(scope).mode !== 'paused' || result.status !== 'committed') return { status: 'not-eligible' } as const;
      const verification = this.verify(scope, result.effect.revision, proof);
      if (verification !== 'verified') return { status: verification };
      this.#db.prepare('INSERT INTO corrections VALUES (?, ?, ?, ?, ?, ?)')
        .run(correctionKey, key, scope, result.effect.visibleProof, proof, actor);
      this.#db.prepare('UPDATE registry SET visible_proof = ?, corrected_by = ? WHERE scope = ? AND key = ?')
        .run(proof, actor, scope, key);
      return { status: 'corrected' } as const;
    });
  }

  submit(key: string) {
    return transaction(this.#db, () => {
      const job = this.#db.prepare('SELECT key, scope, revision, proof, state FROM queue WHERE key = ?').get(key) as Job | undefined;
      if (!job) return { status: 'unknown-job' } as const;
      const { scope, revision, proof } = job;
      const mode = this.mode(scope);
      if (mode.mode === 'paused') return { status: 'scope-paused' } as const;
      if (mode.mode === 'canary' && mode.canaryKey !== key) return { status: 'outside-canary' } as const;
      if (job.state === 'held') return { status: 'job-held' } as const;
      if (lookup(this.#db, scope, key).status === 'committed') return { status: 'already-committed' } as const;
      if (mode.mode === 'canary' && mode.budget === 0) return { status: 'canary-limit' } as const;

      const verification = this.verify(scope, revision, proof);
      if (verification !== 'verified') {
        if (mode.mode === 'canary') this.#changeMode(scope, { previous: 'canary', next: 'paused', actor: 'service', reason: verification });
        return { status: verification };
      }
      this.#db.prepare('INSERT INTO registry VALUES (?, ?, ?, ?, ?, NULL)').run(key, scope, revision, proof, proof);
      if (mode.mode === 'canary') this.#db.prepare('UPDATE publication_mode SET budget = budget - 1 WHERE scope = ?').run(scope);
      return { status: 'committed' } as const;
    });
  }
}
