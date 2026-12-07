import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { Scheduler, type FinishedJob } from '../labs/workspace-agent/scheduler.ts';
import { createTelegramNotifier } from '../labs/workspace-agent/telegram.ts';

const dueAt = '2026-12-07T09:00:00.000Z';
const now = new Date(dueAt);
const unexpected = async () => assert.fail('Unexpected callback');

async function setup(t: TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'workspace-agent-jobs-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return { dir, scheduler: new Scheduler(dir) };
}

async function interruptTick(t: TestContext, dir: string, callback: 'run' | 'notify') {
  const moduleUrl = new URL('../labs/workspace-agent/scheduler.ts', import.meta.url);
  const source = [
    'import { Scheduler } from ' + JSON.stringify(moduleUrl.href) + ';',
    'const scheduler = new Scheduler(process.argv[1]);',
    'const block = () => { console.log("started"); setInterval(() => {}, 1000); return new Promise(() => {}); };',
    'await scheduler.tick({ now: new Date(' + JSON.stringify(dueAt) + '),',
    '  run: ' + (callback === 'run' ? 'block' : 'async () => "succeeded"') + ',',
    '  resume: async () => { throw new Error("Unexpected resume"); },',
    '  notify: block });',
  ].join('\n');
  const child = spawn(process.execPath, ['--input-type=module', '-e', source, dir], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = once(child, 'exit');
  t.after(async () => {
    child.kill('SIGKILL');
    await exited;
  });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
  const ready = await Promise.race([
    once(child.stdout, 'data').then(([chunk]) => String(chunk).trim()),
    exited.then(() => assert.fail(stderr || 'Worker exited before the callback')),
  ]);
  assert.equal(ready, 'started');
  return {
    async kill() {
      child.kill('SIGKILL');
      await exited;
    },
  };
}

test('a one-shot job survives a restart, waits until due and records its claim before running', async (t) => {
  const { dir, scheduler } = await setup(t);
  const scheduled = await scheduler.schedule({ task: 'verify', dueAt });
  assert.equal(scheduled.status, 'scheduled');
  assert.equal(scheduled.notification, 'disabled');

  const restarted = new Scheduler(dir);
  assert.deepEqual(await restarted.list(), [scheduled]);
  assert.deepEqual(await restarted.tick({ now: new Date(now.getTime() - 1), run: unexpected, resume: unexpected }), {
    busy: false,
    changed: [],
  });
  const result = await restarted.tick({
    now,
    async run(job) {
      assert.equal(job.id, scheduled.id);
      assert.ok(job.runId);
      assert.deepEqual(await scheduler.list(), [job]);
      return 'succeeded';
    },
    resume: unexpected,
  });
  assert.equal(result.changed[0]?.status, 'succeeded');
  assert.deepEqual(await scheduler.list(), result.changed);
  assert.deepEqual(await restarted.tick({ now, run: unexpected, resume: unexpected }), { busy: false, changed: [] });
});

test('an interrupted worker blocks competing ticks while alive, then recovery resumes the same run', { timeout: 10_000 }, async (t) => {
  const { dir, scheduler } = await setup(t);
  const scheduled = await scheduler.schedule({ task: 'verify', dueAt });
  const worker = await interruptTick(t, dir, 'run');
  assert.deepEqual(await scheduler.tick({ now, run: unexpected, resume: unexpected }), { busy: true, changed: [] });
  const [claimed] = await scheduler.list();
  assert.equal(claimed?.status, 'running');
  assert.equal(claimed?.id, scheduled.id);
  assert.ok(claimed?.runId);
  await worker.kill();

  const restarted = new Scheduler(dir);
  const result = await restarted.tick({
    now,
    run: unexpected,
    async resume(job) {
      assert.deepEqual(job, claimed);
      return 'failed';
    },
  });
  assert.equal(result.changed[0]?.status, 'failed');
  assert.equal(result.changed[0]?.runId, claimed.runId);
});

test('an interrupted callback leaves its claim recoverable and lets other due jobs finish', async (t) => {
  const { scheduler } = await setup(t);
  const interrupted = await scheduler.schedule({ task: 'interrupted', dueAt: '2026-12-07T08:00:00Z' });
  const unaffected = await scheduler.schedule({ task: 'verify', dueAt, notify: true });

  await assert.rejects(scheduler.tick({
    now,
    async run(job) {
      if (job.id === interrupted.id) throw new Error('Private callback error');
      return 'succeeded';
    },
    resume: unexpected,
    notify: async () => 'sent',
  }), (error: Error) => error.message.includes(interrupted.id) && !error.message.includes('Private callback error'));

  const [running, succeeded] = await scheduler.list();
  assert.equal(running?.status, 'running');
  assert.equal(running?.id, interrupted.id);
  assert.equal(succeeded?.status, 'succeeded');
  assert.equal(succeeded?.id, unaffected.id);
  assert.equal(succeeded?.notification, 'sent');
});

test('an enabled notification stays pending until a notifier is available', async (t) => {
  const { dir, scheduler } = await setup(t);
  await scheduler.schedule({ task: 'verify', dueAt, notify: true });
  const ran = await scheduler.tick({ now, run: async () => 'succeeded', resume: unexpected });
  assert.equal(ran.changed[0]?.notification, 'pending');

  const restarted = new Scheduler(dir);
  const notified = await restarted.tick({
    now,
    run: unexpected,
    resume: unexpected,
    async notify(job) {
      assert.equal(job.notification, 'sending');
      assert.deepEqual(await restarted.list(), [job]);
      return 'sent';
    },
  });
  assert.equal(notified.changed[0]?.notification, 'sent');
  assert.deepEqual(await restarted.tick({ now, run: unexpected, resume: unexpected, notify: unexpected }), {
    busy: false,
    changed: [],
  });
});

test('an interrupted notification is marked ambiguous on restart without attempting a second send', { timeout: 10_000 }, async (t) => {
  const { dir, scheduler } = await setup(t);
  await scheduler.schedule({ task: 'verify', dueAt, notify: true });
  const worker = await interruptTick(t, dir, 'notify');
  const [sending] = await scheduler.list();
  assert.equal(sending?.status, 'succeeded');
  assert.equal(sending?.notification, 'sending');
  await worker.kill();

  const result = await new Scheduler(dir).tick({ now, run: unexpected, resume: unexpected, notify: unexpected });
  assert.equal(result.changed[0]?.notification, 'ambiguous');
  assert.deepEqual(await scheduler.list(), result.changed);
});

test('scheduler accepts a named task and a calendar timestamp with an explicit time zone', async (t) => {
  const { scheduler } = await setup(t);
  await assert.rejects(scheduler.schedule({ task: 'npm test && exit', dueAt }), /task name/);
  await assert.rejects(scheduler.schedule({ task: 'verify', dueAt: '2026-12-07T09:00' }), /time zone/);
  await assert.rejects(scheduler.schedule({ task: 'verify', dueAt: '2026-02-30T09:00:00Z' }), /timestamp/);
  const job = await scheduler.schedule({ task: 'verify', dueAt: '2026-12-07T12:00:00+03:00' });
  assert.equal(job.dueAt, dueAt);
});

const token = '123456:fake-test-token';
const chatId = '-1000123456789';
const job: FinishedJob = {
  id: 'e1197639-8a57-4bbb-9c0d-f3c7826c29cd',
  runId: '72204209-48ae-4b7c-b61c-904a7380b121',
  task: 'private-task-name',
  dueAt,
  status: 'succeeded',
  notification: 'sending',
};

test('Telegram sends only the job ID and fixed status text to the configured chat', async () => {
  const notify = createTelegramNotifier({
    token,
    chatId,
    async fetch(url, options) {
      assert.equal(url, 'https://api.telegram.org/bot' + token + '/sendMessage');
      assert.equal(options?.method, 'POST');
      assert.equal(options?.redirect, 'error');
      assert.deepEqual(JSON.parse(String(options?.body)), {
        chat_id: chatId,
        text: 'Проверка завершена успешно. Задание ' + job.id,
      });
      return Response.json({ ok: true, result: { message_id: 2 } });
    },
  });
  assert.equal(await notify(job), 'sent');
});

test('Telegram distinguishes explicit rejection from network and malformed response ambiguity', async () => {
  const rejected = createTelegramNotifier({
    token,
    chatId,
    fetch: async () => Response.json({ ok: false, description: token }, { status: 403 }),
  });
  const interrupted = createTelegramNotifier({
    token,
    chatId,
    fetch: async () => { throw new Error('Failed URL includes ' + token); },
  });
  const malformed = createTelegramNotifier({ token, chatId, fetch: async () => new Response('gateway error', { status: 502 }) });
  assert.equal(await rejected(job), 'rejected');
  assert.equal(await interrupted(job), 'ambiguous');
  assert.equal(await malformed(job), 'ambiguous');
});

test('Telegram accepts an explicit numeric chat ID and an explicit bot token', () => {
  assert.throws(() => createTelegramNotifier({ token, chatId: '@unverified-chat' }), /chat ID/);
  assert.throws(() => createTelegramNotifier({ token: 'secret/token', chatId }), /bot token/);
});
