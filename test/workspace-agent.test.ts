import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';

const before = 'project=demo\nmaxWorkers=9\nlogLevel=warn\n';
const after = before.replace('maxWorkers=9', 'maxWorkers=4');
const patch = { kind: 'patch', path: 'settings.conf', old: 'maxWorkers=9', replacement: 'maxWorkers=4' } as const;
const actions = [
  { kind: 'search', text: 'maxWorkers' },
  { kind: 'read', path: 'settings.conf' },
  patch,
  { kind: 'run', name: 'check' },
  { kind: 'finish', summary: 'Изменение проверено' },
] as const;

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'workspace-agent-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, 'settings.conf'), before);
  writeFileSync(join(root, 'check.mjs'), [
    'import { readFileSync } from "node:fs";',
    `if (readFileSync("settings.conf", "utf8") !== ${JSON.stringify(after)}) process.exit(1);`,
    'console.log("config check: OK");',
  ].join('\n'));
  writeFileSync(join(root, 'workspace-agent.config.json'), JSON.stringify({
    commands: { check: { executable: process.execPath, args: ['check.mjs'], verifies: true } },
  }));
  return root;
}

function plan(values: readonly unknown[] = actions) {
  let index = 0;
  return async () => {
    assert(index < values.length, 'агент запросил лишнее решение');
    return values[index++];
  };
}

async function loadWorkspace() {
  return import('../labs/workspace-agent/workspace.ts');
}

async function loadAgent() {
  return import('../labs/workspace-agent/runtime.ts');
}

test('собственный агент проверяет реальный файл после одобренной правки', async t => {
  const root = fixture(t);
  const { Workspace } = await loadWorkspace();
  const { runAgent } = await loadAgent();
  const approvals: unknown[] = [];
  const workspace = new Workspace(root);
  t.after(() => workspace.close());
  const result = await runAgent(workspace, {
    id: 'lab', task: 'Поменяй maxWorkers на 4 и запусти check', propose: plan(),
    approve: async candidate => { approvals.push(candidate); return true; },
  });
  assert.equal(result.status, 'verified');
  assert.equal(readFileSync(join(root, 'settings.conf'), 'utf8'), after);
  assert.equal(approvals.length, 1);
  assert.deepEqual(result.events.filter(event => event.type === 'tool-result').map(event => event.data.kind),
    ['search', 'read', 'patch', 'run']);
  assert.match(JSON.stringify(result.events), /config check: OK/u);
});

test('отказ не меняет файл и не превращает заявление модели в проверку', async t => {
  const root = fixture(t);
  const { Workspace } = await loadWorkspace();
  const { runAgent } = await loadAgent();
  const workspace = new Workspace(root);
  t.after(() => workspace.close());
  const result = await runAgent(workspace, {
    id: 'denial', task: 'Поменяй файл', propose: plan([patch, { kind: 'finish', summary: 'Готово' }]),
    approve: async () => false,
  });
  assert.equal(readFileSync(join(root, 'settings.conf'), 'utf8'), before);
  assert.equal(result.status, 'unverified');
  assert(result.events.some(event => event.type === 'patch-denied'));
});

test('чтение по символьной ссылке за пределами workspace отклоняется', async t => {
  const root = fixture(t);
  const { Workspace } = await loadWorkspace();
  const workspace = new Workspace(root);
  t.after(() => workspace.close());
  symlinkSync(process.execPath, join(root, 'outside'));
  assert.throws(() => workspace.read('outside'), /ссылк|предел/u);
});

test('после потери записи о результате уже внесённая правка сверяется без второй записи', async t => {
  const root = fixture(t);
  const { Workspace } = await loadWorkspace();
  const { runAgent } = await loadAgent();
  const one = new Workspace(root);
  try {
    await assert.rejects(runAgent(one, {
      id: 'recovery', task: 'Измени файл', propose: plan([patch]),
      approve: async () => true, afterWrite: () => { throw new Error('останавливаем после записи'); },
    }), /останавливаем/u);
  } finally { one.close(); }
  assert.equal(readFileSync(join(root, 'settings.conf'), 'utf8'), after);
  const resumed = new Workspace(root);
  t.after(() => resumed.close());
  const result = await runAgent(resumed, {
    id: 'recovery', propose: plan(actions.slice(3)),
    approve: async () => { assert.fail('сохранённое одобрение уже есть'); },
    afterWrite: () => assert.fail('повторная запись'),
  });
  assert.equal(result.status, 'verified');
  assert(result.events.some(event => event.type === 'tool-result' && event.data.reconciled === true));
  assert.equal(result.events.filter(event => event.type === 'patch-prepared').length, 1);
});

test('замена файла человеком до записи сохраняется вместо одобренной правки', async t => {
  const root = fixture(t);
  const { Workspace } = await loadWorkspace();
  const { runAgent } = await loadAgent();
  const workspace = new Workspace(root);
  t.after(() => workspace.close());
  const manual = before.replace('warn', 'debug');
  const result = await runAgent(workspace, {
    id: 'conflict', task: 'Измени файл', propose: plan([patch, { kind: 'finish', summary: 'Готово' }]),
    approve: async () => { writeFileSync(join(root, 'settings.conf'), manual); return true; },
  });
  assert.equal(result.status, 'unverified');
  assert.equal(readFileSync(join(root, 'settings.conf'), 'utf8'), manual);
  assert(result.events.some(event => event.type === 'tool-result' && event.data.outcome === 'conflict'));
});

test('ручное изменение после проверки лишает её статуса подтверждения', async t => {
  const root = fixture(t);
  const { Workspace } = await loadWorkspace();
  const { runAgent } = await loadAgent();
  const workspace = new Workspace(root);
  t.after(() => workspace.close());
  const propose = plan([patch, ...actions.slice(3)]);
  let step = 0;
  const result = await runAgent(workspace, {
    id: 'stale-check', task: 'Измени файл', approve: async () => true,
    propose: async () => {
      if (++step === 3) writeFileSync(join(root, 'settings.conf'), before);
      return propose();
    },
  });
  assert.equal(result.status, 'unverified');
});

test('фоновый разбор привязывает черновик к проверенному событию, публикация остаётся отдельной', async t => {
  const root = fixture(t);
  const { Workspace } = await loadWorkspace();
  const { runAgent } = await loadAgent();
  const { reviewSession } = await import('../labs/workspace-agent/consolidation.ts');
  const { MemoryStore } = await import('../labs/workspace-agent/memory.ts');
  const workspace = new Workspace(root);
  t.after(() => workspace.close());
  const completed = await runAgent(workspace, {
    id: 'review', task: 'Измени файл', propose: plan(), approve: async () => true,
  });
  const evidence = completed.events.find(event => event.data.verified === true)!;
  const note = { scope: 'procedure', key: 'check', text: 'Результат проверяет check', eventId: evidence.id };
  const draft = await reviewSession(workspace, 'review', async () => [note], 'draft-A');
  const memory = new MemoryStore(workspace.statePath('memory.json'));
  assert.equal(draft.changes[0].source, `session:review#${evidence.id}`);
  assert.deepEqual(memory.list(), []);
  assert.deepEqual(memory.apply(draft), { applied: 1, conflicts: 0 });
  await assert.rejects(reviewSession(workspace, 'review', async () => [{ ...note, eventId: -1 }], 'draft-B'), /доказательств/u);
});

test('CLI восстанавливает реальную сессию после остановки процесса', t => {
  const root = fixture(t);
  const cli = fileURLToPath(new URL('../labs/workspace-agent/cli.ts', import.meta.url));
  const firstPlan = join(root, 'first.json');
  const secondPlan = join(root, 'second.json');
  writeFileSync(firstPlan, JSON.stringify(actions.slice(0, 3)));
  writeFileSync(secondPlan, JSON.stringify(actions.slice(3)));
  const first = spawnSync(process.execPath, [cli, root, 'run', 'process', 'Измени настройку',
    '--allow-commands', '--replay', firstPlan, '--crash-after-write'], { input: 'yes\n', encoding: 'utf8' });
  assert.equal(first.signal, 'SIGKILL', first.stderr);
  assert.equal(readFileSync(join(root, 'settings.conf'), 'utf8'), after);
  const second = spawnSync(process.execPath, [cli, root, 'resume', 'process', '--allow-commands', '--replay', secondPlan],
    { encoding: 'utf8' });
  assert.equal(second.status, 0, second.stderr);
  const result = JSON.parse(second.stdout);
  assert.equal(result.status, 'verified');
  assert(result.events.some((event: { type: string; data: { reconciled?: boolean } }) =>
    event.type === 'tool-result' && event.data.reconciled));
});

test('патч сохраняет исходный UTF-8 BOM', async t => {
  const root = fixture(t);
  const { Workspace } = await loadWorkspace();
  writeFileSync(join(root, 'settings.conf'), '\uFEFF' + before);
  const workspace = new Workspace(root);
  t.after(() => workspace.close());
  assert.equal(workspace.write(workspace.prepare(patch)), 'written');
  assert.equal(readFileSync(join(root, 'settings.conf'), 'utf8'), '\uFEFF' + after);
});

test('фоновая проверка с неизвестным исходом не запускает вторую копию', async t => {
  const root = fixture(t);
  const { Workspace } = await loadWorkspace();
  const { scheduledCheck } = await loadAgent();
  writeFileSync(join(root, 'workspace-agent.config.json'), JSON.stringify({
    commands: { check: { executable: process.execPath, args: ['check.mjs'], verifies: true, scheduled: true } },
  }));
  writeFileSync(join(root, 'settings.conf'), after);
  const workspace = new Workspace(root);
  t.after(() => workspace.close());
  workspace.task('uncertain-job', 'Проверка по расписанию: check');
  workspace.append('uncertain-job', 'command-prepared', { operation: 'first', name: 'check', command: workspace.commands().check });
  assert.equal(await scheduledCheck(workspace, 'uncertain-job', 'check'), 'failed');
  assert(workspace.events('uncertain-job').some(event => event.data.outcome === 'uncertain'));
  assert.equal(await scheduledCheck(workspace, 'uncertain-job', 'check'), 'failed');
});

test('статус завершённой сессии доступен через resume без модели', async t => {
  const root = fixture(t);
  const { Workspace } = await loadWorkspace();
  const workspace = new Workspace(root);
  workspace.task('completed', 'Уже выполненная задача');
  workspace.append('completed', 'finish', { status: 'verified', summary: 'Готово' });
  workspace.close();
  const cli = fileURLToPath(new URL('../labs/workspace-agent/cli.ts', import.meta.url));
  const result = spawnSync(process.execPath, [cli, root, 'resume', 'completed'], {
    env: { ...process.env, OLLAMA_MODEL: 'unavailable-workspace-agent-test-model' }, encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).status, 'verified');
});

test('явный терминальный критерий закрывает ход по факту проверки', async t => {
  const root = fixture(t);
  const { Workspace } = await loadWorkspace();
  const { runAgent } = await loadAgent();
  const workspace = new Workspace(root);
  t.after(() => workspace.close());
  const result = await runAgent(workspace, {
    id: 'goal', task: 'Измени и проверь', propose: plan([patch, { kind: 'run', name: 'check' }]),
    approve: async () => true, finishOnCheck: true,
  });
  assert.equal(result.status, 'verified');
  assert.equal(result.events.filter(event => event.type === 'model-request').length, 2);
});

test('tick без допуска оставляет проверку в очереди до разрешённого запуска', t => {
  const root = fixture(t);
  const cli = fileURLToPath(new URL('../labs/workspace-agent/cli.ts', import.meta.url));
  writeFileSync(join(root, 'workspace-agent.config.json'), JSON.stringify({
    commands: { check: { executable: process.execPath, args: ['check.mjs'], verifies: true, scheduled: true } },
  }));
  writeFileSync(join(root, 'settings.conf'), after);
  const call = (...args: string[]) => {
    const result = spawnSync(process.execPath, [cli, root, ...args], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  call('schedule', 'check', '2000-01-01T00:00:00Z');
  assert.deepEqual(call('tick').changed, []);
  assert.equal(call('jobs')[0].status, 'scheduled');
  assert.equal(call('tick', '--allow-commands').changed[0].status, 'succeeded');
});

test('подготовка патча различает повтор исходного текста и неоднозначный поиск', async t => {
  const root = fixture(t);
  const { Workspace } = await loadWorkspace();
  const workspace = new Workspace(root);
  t.after(() => workspace.close());
  assert.throws(() => workspace.prepare({ ...patch, replacement: patch.old }), /Новый текст совпадает с исходным/u);
  writeFileSync(join(root, patch.path), before + before);
  for (const old of [patch.old, '', 'missing']) {
    assert.throws(() => workspace.prepare({ ...patch, old }), /непустой фрагмент, который встречается в файле ровно один раз/u);
  }
});
