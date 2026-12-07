import { randomUUID } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { MemoryStore, type MemoryCandidate, type MemoryDraft, type MemoryScope } from './memory.ts';
import { Workspace, type Event } from './workspace.ts';

export interface ReviewInput {
  task: string;
  evidence: Event[];
}

export function draftPath(workspace: Workspace, id: string) {
  if (!/^[\w-]{1,100}$/u.test(id)) throw new Error('Неверный идентификатор черновика');
  return workspace.statePath(`draft-${id}.json`);
}

export function readDraft(workspace: Workspace, id: string): MemoryDraft {
  return JSON.parse(readFileSync(draftPath(workspace, id), 'utf8'));
}

export function storeDraft(workspace: Workspace, id: string, draft: MemoryDraft) {
  const path = draftPath(workspace, id);
  if (existsSync(path)) throw new Error('Черновик уже существует');
  const temporary = workspace.statePath(`temp-${randomUUID()}`);
  try {
    const fd = openSync(temporary, 'wx', 0o600);
    try {
      writeFileSync(fd, JSON.stringify(draft));
      fsyncSync(fd);
    } finally { closeSync(fd); }
    renameSync(temporary, path);
  } finally { rmSync(temporary, { force: true }); }
}

function candidatesFor(value: unknown, id: string, evidence: Event[]): MemoryCandidate[] {
  if (!Array.isArray(value) || value.length > 8) throw new Error('Ожидался список до восьми кандидатов');
  return value.map((raw: unknown) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Неверная запись черновика');
    const { scope, key, text, eventId } = raw as Record<string, unknown>;
    if (!['profile', 'project', 'procedure'].includes(String(scope)) || typeof key !== 'string'
      || !key.trim() || key.length > 80 || typeof text !== 'string' || !text.trim() || text.length > 800) {
      throw new Error('Неверная область, ключ или текст черновика');
    }
    if (!evidence.some(event => event.id === eventId)) throw new Error('Ссылка на событие вне списка доказательств');
    return { scope: scope as MemoryScope, key, text, source: `session:${id}#${eventId}` };
  });
}

export async function reviewSession(
  workspace: Workspace, id: string, propose: (input: ReviewInput) => Promise<unknown>, draftId: string,
): Promise<MemoryDraft> {
  return workspace.exclusive(async () => {
    if (existsSync(draftPath(workspace, draftId))) return readDraft(workspace, draftId);
    const task = workspace.task(id);
    const events = workspace.events(id);
    if (!events.some(event => event.type === 'finish' && event.data.status === 'verified')) {
      throw new Error('Для фонового разбора нужна завершённая проверенная сессия');
    }
    const prepared = new Map(events.filter(event => event.type === 'patch-prepared')
      .map(event => [event.data.operation, event.data]));
    const evidence = events.filter(event => event.type === 'tool-result' && event.data.ok === true
      && (event.data.kind === 'patch' || event.data.verified === true)).slice(-12)
      .map(event => {
        const patch = prepared.get(event.data.operation);
        return { ...event, data: { kind: event.data.kind, path: event.data.path, name: event.data.name,
          outcome: event.data.outcome, verified: event.data.verified,
          old: patch && String(patch.old).slice(0, 400),
          replacement: patch && String(patch.replacement).slice(0, 400),
          output: typeof event.data.output === 'string' ? event.data.output.slice(0, 400) : undefined,
        } };
      });
    const candidates = candidatesFor(await propose({ task, evidence }), id, evidence);
    const draft = new MemoryStore(workspace.statePath('memory.json')).prepare(candidates);
    storeDraft(workspace, draftId, draft);
    return draft;
  });
}
