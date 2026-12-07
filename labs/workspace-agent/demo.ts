import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Scheduler } from './scheduler.ts';
import { scheduledCheck } from './runtime.ts';
import { createTelegramNotifier } from './telegram.ts';
import { Workspace } from './workspace.ts';

const before = 'project=demo\nmaxWorkers=9\nlogLevel=warn\n';
const after = before.replace('maxWorkers=9', 'maxWorkers=4');
const task = 'Замени maxWorkers с 9 на 4 в settings.conf, сохрани остальные строки и запусти check.';
const steps = [
  { kind: 'search', text: 'maxWorkers' },
  { kind: 'read', path: 'settings.conf' },
  { kind: 'patch', path: 'settings.conf', old: 'maxWorkers=9', replacement: 'maxWorkers=4' },
  { kind: 'run', name: 'check' },
  { kind: 'finish', summary: 'Проверка прошла' },
];
const cli = fileURLToPath(new URL('./cli.ts', import.meta.url));

function fixture(parent: string, name: string) {
  const dir = join(parent, name);
  mkdirSync(dir);
  writeFileSync(join(dir, 'settings.conf'), before);
  writeFileSync(join(dir, 'check.mjs'), [
    'import { readFileSync } from "node:fs";',
    `if (readFileSync("settings.conf", "utf8") !== ${JSON.stringify(after)}) process.exit(1);`,
    'console.log("config check: OK");',
  ].join('\n'));
  writeFileSync(join(dir, 'workspace-agent.config.json'), JSON.stringify({
    commands: { check: { executable: process.execPath, args: ['check.mjs'], verifies: true, scheduled: true } },
  }));
  return dir;
}

function call(dir: string, args: string[], answer = '') {
  return spawnSync(process.execPath, [cli, dir, ...args], { input: answer, encoding: 'utf8', timeout: 15_000 });
}

function checked(dir: string, args: string[], answer = '') {
  const result = call(dir, args, answer);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

export async function demo() {
  const root = mkdtempSync(join(tmpdir(), 'workspace-agent-demo-'));
  try {
    const standard = fixture(root, 'standard');
    const crash = fixture(root, 'crash');
    const all = join(root, 'full.json');
    const start = join(root, 'start.json');
    const rest = join(root, 'rest.json');
    writeFileSync(all, JSON.stringify(steps));
    writeFileSync(start, JSON.stringify(steps.slice(0, 3)));
    writeFileSync(rest, JSON.stringify(steps.slice(3)));

    const first = checked(standard, ['run', 'normal', task, '--allow-commands', '--replay', all], 'yes\n');
    assert.equal(first.status, 'verified');
    const interrupted = call(crash, ['run', 'recovery', task, '--allow-commands', '--replay', start,
      '--crash-after-write'], 'yes\n');
    assert.equal(interrupted.signal, 'SIGKILL', interrupted.stderr);
    const recovered = checked(crash, ['resume', 'recovery', '--allow-commands', '--replay', rest]);
    assert.equal(recovered.status, 'verified');
    const evidence = recovered.events.find((event: { data: { verified?: boolean } }) => event.data.verified === true);
    const reconciled = recovered.events.some((event: { data: { reconciled?: boolean } }) => event.data.reconciled);
    assert(reconciled);
    assert.equal(readFileSync(join(crash, 'settings.conf'), 'utf8'), after);
    assert.equal(readFileSync(join(standard, 'settings.conf'), 'utf8'), after);

    const proposals = join(root, 'review.json');
    writeFileSync(proposals, JSON.stringify([{
      scope: 'procedure', key: 'verification', text: 'Запускать check после правки settings.conf', eventId: evidence.id,
    }]));
    const draft = checked(crash, ['memory', 'review', 'recovery', '--replay', proposals]);
    checked(crash, ['memory', 'put', 'procedure', 'verification', 'Проверять конфигурацию по команде владельца', 'operator']);
    const memory = checked(crash, ['memory', 'apply', draft.draftId]);
    assert.deepEqual(memory, { applied: 0, conflicts: 1 });

    const dueAt = '2000-01-01T00:00:00Z';
    checked(crash, ['schedule', 'check', dueAt]);
    const tick = checked(crash, ['tick', '--allow-commands']);
    assert.equal(tick.changed[0].status, 'succeeded');
    assert.deepEqual(checked(crash, ['tick', '--allow-commands']).changed, []);

    const workspace = new Workspace(crash);
    try {
      const scheduler = new Scheduler(workspace.stateDir);
      await scheduler.schedule({ task: 'check', dueAt, notify: true });
      let telegramCalls = 0;
      const notify = createTelegramNotifier({
        token: '42:fake-token', chatId: '42',
        fetch: async (_url, options) => {
          telegramCalls++;
          const request = JSON.parse(String(options?.body));
          assert.equal(request.chat_id, '42');
          assert.match(request.text, /Проверка завершена успешно/u);
          return Response.json({ ok: true });
        },
      });
      const check = (job: { runId: string; task: string }) => scheduledCheck(workspace, job.runId, job.task);
      const delivery = await scheduler.tick({ run: check, resume: check, notify });
      assert.equal(delivery.changed.find(job => job.notification === 'sent')?.status, 'succeeded');
      assert.equal(telegramCalls, 1);
      return {
        standard: first.status, interrupted: interrupted.signal, recovered: recovered.status, reconciled, memory,
        scheduled: { status: tick.changed[0].status },
        telegram: { transport: 'fixture', requests: telegramCalls, status: 'sent' },
      };
    } finally { workspace.close(); }
  } finally { rmSync(root, { recursive: true, force: true }); }
}

if (import.meta.main) {
  demo().then(result => console.log(JSON.stringify(result, null, 2))).catch(error => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
