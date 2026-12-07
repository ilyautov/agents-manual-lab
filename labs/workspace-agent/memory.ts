import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export type MemoryScope = 'profile' | 'project' | 'procedure';

export interface MemoryCandidate {
  scope: MemoryScope;
  key: string;
  text: string;
  source: string;
}

export interface MemoryEntry extends MemoryCandidate {
  revision: number;
}

type MemoryTombstone = Pick<MemoryEntry, 'scope' | 'key' | 'revision'> & { text: null };
type MemoryRecord = MemoryEntry | MemoryTombstone;
type MemoryChange = MemoryCandidate & { expectedRevision: number };

export interface MemoryDraft {
  storePath: string;
  changes: MemoryChange[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isScope(value: unknown): value is MemoryScope {
  return value === 'profile' || value === 'project' || value === 'procedure';
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function nextRevision(previous: number): number {
  const next = previous + 1;
  if (!Number.isSafeInteger(next)) throw new Error('Memory revision exhausted');
  return next;
}

function address(scope: MemoryScope, key: string): string {
  if (!isScope(scope) || !isText(key)) throw new Error('Invalid memory scope or key');
  return `${scope}:${key}`;
}

function candidateFrom(value: unknown): MemoryCandidate {
  if (!isObject(value) || !isScope(value.scope) || !isText(value.key) ||
      !isText(value.text) || !isText(value.source)) {
    throw new Error('Invalid memory candidate');
  }
  const { scope, key, text, source } = value;
  return { scope, key, text, source };
}

function recordFrom(value: unknown): MemoryRecord {
  if (!isObject(value) || !isScope(value.scope) || !isText(value.key) ||
      !isRevision(value.revision) || value.revision === 0) {
    throw new Error('Invalid memory record');
  }
  const { scope, key, revision } = value;
  if (value.text === null) return { scope, key, revision, text: null };
  return { ...candidateFrom(value), revision };
}

function ensureUnique(records: MemoryCandidate[]): void {
  const addresses = records.map(({ scope, key }) => address(scope, key));
  if (new Set(addresses).size !== addresses.length) throw new Error('Duplicate memory key in draft');
}

/** Foreground caller owns approvals. Multi-process callers must serialize mutations for each store. */
export class MemoryStore {
  private readonly path: string;

  constructor(filePath: string) {
    this.path = resolve(filePath);
  }

  list(): MemoryEntry[] {
    return [...this.read().values()].filter((record): record is MemoryEntry => record.text !== null);
  }

  put(scope: MemoryScope, key: string, text: string, source: string): MemoryEntry {
    const candidate = candidateFrom({ scope, key, text, source });
    const records = this.read();
    const recordKey = address(scope, key);
    const entry = { ...candidate, revision: nextRevision(records.get(recordKey)?.revision ?? 0) };
    records.set(recordKey, entry);
    this.write(records);
    return entry;
  }

  forget(scope: MemoryScope, key: string): boolean {
    const recordKey = address(scope, key);
    const records = this.read();
    const previous = records.get(recordKey);
    // Forget advances the revision even for an absent key to invalidate pending creation.
    records.set(recordKey, { scope, key, revision: nextRevision(previous?.revision ?? 0), text: null });
    this.write(records);
    return previous !== undefined && previous.text !== null;
  }

  prepare(candidates: MemoryCandidate[]): MemoryDraft {
    const checked = candidates.map(candidateFrom);
    ensureUnique(checked);
    const records = this.read();
    return {
      storePath: this.path,
      changes: checked.map((candidate) => ({
        ...candidate,
        expectedRevision: records.get(address(candidate.scope, candidate.key))?.revision ?? 0,
      })),
    };
  }

  apply(draft: MemoryDraft): { applied: number; conflicts: number } {
    if (!isObject(draft) || !Array.isArray(draft.changes) || !isText(draft.storePath)) {
      throw new Error('Invalid memory draft');
    }
    if (draft.storePath !== this.path) return { applied: 0, conflicts: draft.changes.length };
    const changes = draft.changes.map((change): MemoryChange => {
      if (!isObject(change) || !isRevision(change.expectedRevision)) {
        throw new Error('Invalid memory draft revision');
      }
      return { ...candidateFrom(change), expectedRevision: change.expectedRevision };
    });
    ensureUnique(changes);

    const records = this.read();
    let applied = 0;
    for (const { expectedRevision, ...candidate } of changes) {
      const recordKey = address(candidate.scope, candidate.key);
      if ((records.get(recordKey)?.revision ?? 0) !== expectedRevision) continue;
      records.set(recordKey, { ...candidate, revision: nextRevision(expectedRevision) });
      applied += 1;
    }
    if (applied > 0) this.write(records);
    return { applied, conflicts: changes.length - applied };
  }

  private read(): Map<string, MemoryRecord> {
    let contents: string;
    try {
      contents = readFileSync(this.path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Map();
      throw error;
    }
    const data: unknown = JSON.parse(contents);
    if (!isObject(data) || data.format !== 1 || !Array.isArray(data.records)) {
      throw new Error('Invalid memory store');
    }
    const records = new Map<string, MemoryRecord>();
    for (const raw of data.records) {
      const record = recordFrom(raw);
      const recordKey = address(record.scope, record.key);
      if (records.has(recordKey)) throw new Error('Duplicate key in memory store');
      records.set(recordKey, record);
    }
    return records;
  }

  private write(records: Map<string, MemoryRecord>): void {
    mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 });
    const temporaryPath = `${this.path}.${randomUUID()}.tmp`;
    const contents = JSON.stringify({ format: 1, records: [...records.values()] }, null, 2);
    try {
      writeFileSync(temporaryPath, `${contents}\n`, { mode: 0o600, flag: 'wx', flush: true });
      renameSync(temporaryPath, this.path);
    } finally {
      rmSync(temporaryPath, { force: true });
    }
  }
}
