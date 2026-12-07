import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { readDraft, reviewSession, storeDraft } from './consolidation.ts';
import { MemoryStore, type MemoryScope, type MemoryCandidate } from './memory.ts';
import { localPlanner, localReviewer } from './model.ts';
import { runAgent, scheduledCheck, type ModelInput } from './runtime.ts';
import { Scheduler, type RunOutcome, type RunningJob } from './scheduler.ts';
import { createTelegramNotifier } from './telegram.ts';
import { Workspace } from './workspace.ts';

const REVIEW_PREFIX = 'review-';
const help = `npm run agent:workspace -- <workspace> <команда>
  run <id> <задача> [--allow-commands] [--replay <файл>] [--max-steps <лимит>] [--finish-on-check]
  resume <id> [--allow-commands] [--replay <файл>] [--max-steps <лимит>] [--finish-on-check]
  show <id>
  memory list|put|forget|prepare|review|apply
  schedule <имя проверки> <ISO со смещением> [--telegram]
  schedule-review <id сессии> <ISO со смещением> [--telegram]
  jobs
  tick|worker [--allow-commands]`;

function json(value: unknown) {
  process.stdout.write(JSON.stringify(value, null, 2) + '\n');
}

function required(value?: string) {
  if (!value?.trim()) throw new Error(help);
  return value;
}

function readJson(path: string) {
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

function flags(args: string[], scopes: readonly string[]) {
  const result = new Map<string, string | true>();
  for (let i = 0; i < args.length; i++) {
    const option = args[i];
    if (!scopes.includes(option) || result.has(option)) throw new Error(`Неизвестный или повторный параметр: ${option}`);
    result.set(option, ['--replay', '--max-steps'].includes(option) ? required(args[++i]) : true);
  }
  return result;
}

async function turn(workspace: Workspace, command: 'run' | 'resume', args: string[]) {
  const id = required(args[0]);
  const task = command === 'run' ? required(args[1]) : undefined;
  const options = flags(args.slice(command === 'run' ? 2 : 1),
    ['--allow-commands', '--replay', '--max-steps', '--crash-after-write', '--finish-on-check']);
  const replay = options.get('--replay');
  const crash = options.has('--crash-after-write');
  if (crash && typeof replay !== 'string') throw new Error('Управляемый сбой доступен только для сценарной трассы');
  const max = options.get('--max-steps');
  const scripted = typeof replay === 'string' ? readJson(replay) : undefined;
  if (replay && !Array.isArray(scripted)) throw new Error('Трасса должна быть JSON-массивом');
  let index = 0;
  let planner: Awaited<ReturnType<typeof localPlanner>> | undefined;
  const propose = Array.isArray(scripted) ? async () =>
    scripted[index++] ?? { kind: 'stop', summary: 'Сценарная трасса закончилась' }
    : async (input: ModelInput) => (planner ??= await localPlanner())(input);

  let stdin: ReturnType<typeof createInterface> | undefined;
  let answers: AsyncIterator<string> | undefined;
  try {
    const result = await runAgent(workspace, {
      id, task, propose, allowCommands: options.has('--allow-commands'), finishOnCheck: options.has('--finish-on-check'),
      maxSteps: typeof max === 'string' ? Number(max) : undefined,
      memory: () => new MemoryStore(workspace.statePath('memory.json')).list().slice(-16)
        .map(entry => ({ ...entry, text: entry.text.slice(0, 800), source: entry.source.slice(0, 300) })),
      afterWrite: crash ? () => { process.kill(process.pid, 'SIGKILL'); } : undefined,
      approve: async (patch) => {
        // JSON quoting keeps embedded newlines and terminal control bytes visible as data.
        process.stderr.write(JSON.stringify({ approval: patch }, null, 2) + '\nВведите yes для этой правки: ');
        stdin ??= createInterface({ input: process.stdin, terminal: false });
        answers ??= stdin[Symbol.asyncIterator]();
        const { value } = await answers.next();
        return value === 'yes';
      },
    });
    json(result);
    if (result.status !== 'verified') process.exitCode = 2;
  } finally { stdin?.close(); }
}

async function memoryCommand(workspace: Workspace, [action, ...args]: string[]) {
  const memory = new MemoryStore(workspace.statePath('memory.json'));
  if (action === 'review') {
    const id = required(args[0]);
    const options = flags(args.slice(1), ['--replay']);
    const replay = options.get('--replay');
    const propose = typeof replay === 'string' ? async () => readJson(replay) : await localReviewer();
    const draftId = randomUUID();
    const draft = await reviewSession(workspace, id, propose, draftId);
    return { draftId, changes: draft.changes };
  }
  return workspace.exclusive(() => {
    if (action === 'list' && args.length === 0) return memory.list();
    if (action === 'put' && args.length === 4) {
      return memory.put(required(args[0]) as MemoryScope, required(args[1]), required(args[2]), required(args[3]));
    }
    if (action === 'forget' && args.length === 2) {
      return { removed: memory.forget(required(args[0]) as MemoryScope, required(args[1])) };
    }
    if (action === 'prepare' && args.length === 1) {
      const candidates = readJson(args[0]);
      if (!Array.isArray(candidates)) throw new Error('Кандидаты должны быть JSON-массивом');
      const draft = memory.prepare(candidates as MemoryCandidate[]);
      const draftId = randomUUID();
      storeDraft(workspace, draftId, draft);
      return { draftId, changes: draft.changes };
    }
    if (action === 'apply' && args.length === 1) return memory.apply(readDraft(workspace, args[0]));
    throw new Error(help);
  });
}

async function jobCommand(workspace: Workspace, action: string, args: string[]) {
  // Subject local database files to the same state-directory policy as the session journal.
  workspace.statePath('jobs.sqlite');
  workspace.statePath('worker-lock.sqlite');
  const scheduler = new Scheduler(workspace.stateDir);
  if (action === 'jobs' && args.length === 0) return json(await scheduler.list());
  if (action === 'schedule' || action === 'schedule-review') {
    const name = required(args[0]);
    const dueAt = required(args[1]);
    const notify = flags(args.slice(2), ['--telegram']).has('--telegram');
    let task = name;
    if (action === 'schedule-review') {
      if (!/^[\w-]{1,56}$/u.test(name)) throw new Error('Неверный ID сессии для расписания');
      workspace.task(name);
      if (!workspace.events(name).some(e => e.type === 'finish' && e.data.status === 'verified')) {
        throw new Error('Нужна завершённая проверенная сессия');
      }
      task = REVIEW_PREFIX + name;
    } else {
      const commands = workspace.commands();
      if (name.startsWith(REVIEW_PREFIX) || !Object.hasOwn(commands, name) || !commands[name].scheduled) {
        throw new Error('Для выбранной команды требуется scheduled: true');
      }
    }
    return json(await scheduler.schedule({ task, dueAt, notify }));
  }
  const allowCommands = flags(args, ['--allow-commands']).has('--allow-commands');
  const token = process.env.WORKSPACE_AGENT_TELEGRAM_TOKEN;
  const chatId = process.env.WORKSPACE_AGENT_TELEGRAM_CHAT_ID;
  if (!!token !== !!chatId) throw new Error('Укажите и токен, и ID чата Telegram');
  const notify = token && chatId ? createTelegramNotifier({ token, chatId }) : undefined;
  const dispatch = async (job: RunningJob): Promise<RunOutcome> => {
    if (job.task.startsWith(REVIEW_PREFIX)) {
      let reviewer: Awaited<ReturnType<typeof localReviewer>> | undefined;
      await reviewSession(workspace, job.task.slice(REVIEW_PREFIX.length),
        async input => (reviewer ??= await localReviewer())(input), job.runId);
      return 'succeeded';
    }
    return scheduledCheck(workspace, job.runId, job.task);
  };
  const tick = () => scheduler.tick({
    canRun: job => allowCommands || job.task.startsWith(REVIEW_PREFIX), run: dispatch, resume: dispatch, notify,
  });
  if (action === 'tick') {
    const result = await tick();
    if (!allowCommands && (await scheduler.list()).some(job =>
      (job.status === 'scheduled' || job.status === 'running') && Date.parse(job.dueAt) <= Date.now()
      && !job.task.startsWith(REVIEW_PREFIX))) {
      console.error('Проверки остались в расписании: запустите tick с --allow-commands');
    }
    return json(result);
  }

  const controller = new AbortController();
  const stop = () => controller.abort();
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    while (!controller.signal.aborted) {
      try {
        const result = await tick();
        if (result.busy || result.changed.length) json(result);
      } catch (error) {
        console.error(error instanceof Error ? error.message : 'Обработка задания прервана');
      }
      await delay(2_000, undefined, { signal: controller.signal }).catch(error => {
        if (!controller.signal.aborted) throw error;
      });
    }
  } finally {
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
  }
}

async function main([cwd, command, ...args]: string[]) {
  if (cwd === '--help' || cwd === '-h') return console.log(help);
  const workspace = new Workspace(required(cwd));
  try {
    if (command === 'run' || command === 'resume') return await turn(workspace, command, args);
    if (command === 'show' && args.length === 1) return json({ task: workspace.task(args[0]), events: workspace.events(args[0]) });
    if (command === 'memory') return json(await memoryCommand(workspace, args));
    if (['schedule', 'schedule-review', 'jobs', 'tick', 'worker'].includes(command)) {
      return await jobCommand(workspace, command, args);
    }
    throw new Error(help);
  } finally { workspace.close(); }
}

if (import.meta.main) main(process.argv.slice(2)).catch(error => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
