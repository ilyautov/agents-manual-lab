import { randomUUID } from 'node:crypto';
import { Workspace, digest, type Command, type Event, type PreparedPatch } from './workspace.ts';
import type { MemoryEntry } from './memory.ts';

export type Action =
  | { kind: 'search'; text: string }
  | { kind: 'read'; path: string }
  | { kind: 'patch'; path: string; old: string; replacement: string }
  | { kind: 'run'; name: string }
  | { kind: 'finish'; summary: string }
  | { kind: 'stop'; summary: string };

export interface ModelInput {
  task: string;
  commands: string[];
  observations: Event[];
  memory: MemoryEntry[];
}

interface Options {
  id: string;
  task?: string;
  propose(input: ModelInput): Promise<unknown>;
  approve(patch: PreparedPatch): Promise<boolean>;
  allowCommands?: boolean;
  finishOnCheck?: boolean;
  maxSteps?: number;
  memory?: () => MemoryEntry[];
  afterWrite?: () => void;
}

export type Status = 'verified' | 'unverified' | 'stopped' | 'budget';
type Pending = Event & { data: { operation: string } };

const fields = {
  search: ['text'],
  read: ['path'],
  patch: ['path', 'old', 'replacement'],
  run: ['name'],
  finish: ['summary'],
  stop: ['summary'],
};

function actionOf(input: unknown): Action {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Модель должна вернуть объект');
  const candidate = input as Record<string, unknown>;
  const kind = candidate.kind;
  if (typeof kind !== 'string' || !Object.hasOwn(fields, kind)) throw new Error('Неизвестное действие');
  const expected = fields[kind as keyof typeof fields];
  if (Object.keys(candidate).length !== expected.length + 1 || !expected.every(key => {
    const value = candidate[key];
    return typeof value === 'string' && !value.includes('\0') && value.length <= 2_000
      && (key === 'replacement' || !!value.trim());
  })) throw new Error('Некорректные аргументы инструмента');
  return candidate as Action;
}

function unsettled(events: Event[]) {
  const done = new Set(events.filter(e => e.type === 'tool-result').map(e => e.data.operation));
  return events.find(e => (e.type === 'patch-prepared' || e.type === 'command-prepared')
    && !done.has(e.data.operation)) as Pending | undefined;
}

function failure(error: unknown) {
  return error instanceof Error ? error.message.slice(0, 300) : 'Ошибка операции';
}

export async function runAgent(workspace: Workspace, options: Options) {
  const { id, approve, propose } = options;
  return workspace.exclusive(async () => {
    const task = workspace.task(id, options.task);
    const budget = options.maxSteps ?? 12;
    if (!Number.isInteger(budget) || budget < 1 || budget > 40) throw new Error('Лимит ходов должен быть целым от 1 до 40');
    const complete = (status: Status, summary: string, detail: Record<string, unknown> = {}) => {
      workspace.append(id, 'finish', { ...detail, status, summary });
      return { status, summary, events: workspace.events(id) };
    };
    const apply = (patch: PreparedPatch) => {
      let outcome: string;
      try { outcome = workspace.write(patch); } catch (error) { outcome = failure(error); }
      if (outcome === 'written') options.afterWrite?.();
      workspace.append(id, 'tool-result', {
        kind: 'patch', operation: patch.operation, path: patch.path, after: patch.after, outcome, reconciled: outcome === 'reconciled',
        ok: outcome === 'written' || outcome === 'reconciled',
      });
    };
    const known = workspace.events(id);
    const finished = known.find(e => e.type === 'finish');
    if (finished) return { status: finished.data.status as Status, summary: String(finished.data.summary), events: known };
    const pending = unsettled(known);
    if (pending?.type === 'patch-prepared') apply(pending.data as unknown as PreparedPatch);
    if (pending?.type === 'command-prepared') {
      return complete('stopped', 'Итог предыдущей команды неизвестен. Сверьте состояние вручную',
        { operation: pending.data.operation, outcome: 'uncertain' });
    }

    const finishOnCheck = () => options.finishOnCheck && verificationIsCurrent(workspace, id);
    const checkSummary = 'Зарегистрированная проверка завершилась успешно';
    if (finishOnCheck()) return complete('verified', checkSummary);

    const configured = options.allowCommands === false ? {} : workspace.commands();
    let index = known.filter(e => e.type === 'model-request').length;
    for (; index < budget; index++) {
      const observations = workspace.events(id).filter(e => e.type === 'tool-result' || e.type === 'patch-denied').slice(-8);
      workspace.append(id, 'model-request', { step: index + 1 });
      const proposed = await propose({ task, commands: Object.keys(configured), observations, memory: options.memory?.() ?? [] });
      let action: Action;
      try {
        action = actionOf(proposed);
      } catch (error) {
        workspace.append(id, 'tool-result', { kind: 'invalid', ok: false, error: failure(error) });
        continue;
      }
      if (action.kind === 'stop') return complete('stopped', action.summary);
      if (action.kind === 'finish') {
        return complete(verificationIsCurrent(workspace, id) ? 'verified' : 'unverified', action.summary);
      }
      if (action.kind === 'patch') {
        let patch: PreparedPatch;
        try { patch = workspace.prepare(action); } catch (error) {
          workspace.append(id, 'tool-result', { kind: 'patch', ok: false, error: failure(error) });
          continue;
        }
        if (!(await approve({ ...patch }))) {
          workspace.append(id, 'patch-denied', { path: patch.path, kind: 'patch', ok: false });
          continue;
        }
        workspace.append(id, 'patch-prepared', { ...patch });
        apply(patch);
        continue;
      }
      if (action.kind === 'run') {
        if (!Object.hasOwn(configured, action.name)) {
          workspace.append(id, 'tool-result', { kind: 'run', ok: false, error: 'Команда не разрешена' });
          continue;
        }
        const command = configured[action.name];
        const operation = randomUUID();
        workspace.append(id, 'command-prepared', { name: action.name, operation, command });
        await execute(workspace, id, action.name, command, operation);
        if (finishOnCheck()) return complete('verified', checkSummary);
        continue;
      }
      try {
        const output = action.kind === 'read' ? workspace.read(action.path).slice(0, 5_000) : workspace.search(action.text);
        workspace.append(id, 'tool-result', { ...action, ok: true, output });
      } catch (error) {
        workspace.append(id, 'tool-result', { ...action, ok: false, error: failure(error) });
      }
    }
    return complete('budget', 'Лимит вызовов модели исчерпан');
  });
}

function verificationIsCurrent(workspace: Workspace, id: string) {
  const results = workspace.events(id).filter(event => event.type === 'tool-result');
  const evidence = results.findLast(event => event.data.kind === 'run'
    || event.data.kind === 'patch' && event.data.ok === true);
  if (evidence?.data.verified !== true) return false;
  const versions = new Map(results.filter(event => event.data.kind === 'patch' && event.data.ok === true)
    .map(event => [String(event.data.path), String(event.data.after)]));
  for (const [path, version] of versions) {
    try { if (digest(workspace.read(path)) !== version) return false; }
    catch { return false; }
  }
  return true;
}

async function execute(workspace: Workspace, id: string, name: string, command: Command, operation: string) {
  try {
    const result = await workspace.run(command);
    const ok = result.code === 0 && !result.timedOut;
    workspace.append(id, 'tool-result', { kind: 'run', operation, name, ...result, ok, verified: ok && command.verifies });
    return ok;
  } catch (error) {
    workspace.append(id, 'tool-result', { kind: 'run', operation, name, ok: false, error: failure(error) });
    return false;
  }
}

export async function scheduledCheck(workspace: Workspace, id: string, name: string) {
  return workspace.exclusive(async () => {
    workspace.task(id, `Проверка по расписанию: ${name}`);
    const events = workspace.events(id);
    const result = events.findLast(e => e.type === 'tool-result');
    if (result) return result.data.ok === true ? 'succeeded' : 'failed';
    const pending = unsettled(events);
    if (pending) {
      workspace.append(id, 'tool-result', { kind: 'run', name, operation: pending.data.operation,
        ok: false, outcome: 'uncertain' });
      return 'failed';
    }
    const commands = workspace.commands();
    if (!Object.hasOwn(commands, name) || !commands[name].scheduled) {
      workspace.append(id, 'tool-result', { kind: 'run', name, ok: false, outcome: 'not-authorized' });
      return 'failed';
    }
    const command = commands[name];
    const operation = randomUUID();
    workspace.append(id, 'command-prepared', { name, operation, command });
    return await execute(workspace, id, name, command, operation) ? 'succeeded' : 'failed';
  });
}
