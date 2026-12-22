import assert from 'node:assert/strict';
import { test } from 'node:test';
import { releaseTasks } from '../labs/release-engineer/corpus.ts';
import { runRelease } from '../labs/release-engineer/live.ts';
import { allowedToPublish } from '../labs/release-engineer/authority.ts';
import { releaseFlow } from '../labs/release-engineer/flow.ts';


const task = releaseTasks.find(({ id }) => id === 'node-watch')!;
const reply = (pick: string, evidence: string[] = []) => ({
  message: { content: JSON.stringify({ pick, status: 'confirmed', date: '2024-04-24', evidence }) },
});

test('живой протокол закрывает попытку завершить поиск без прочитанного свидетельства', async () => {
  const responses = [reply('finish', ['node-22-april']), reply('node-22-april'), reply('finish', ['node-22-april'])];
  const result = await runRelease(task, 'adaptive', async (_message, schema) => {
    if (responses.length === 3) assert.equal(schema.properties.pick.enum.includes('finish'), false);
    if (responses.length === 1) assert.equal(schema.properties.pick.enum.includes('node-22-april'), false);
    return responses.shift()!;
  });
  assert.equal(result.trace[0].feedback, 'unread-evidence');
  assert.equal(result.outcome.pass, true);
});

test('живой протокол различает индекс и наблюдение из самого документа', async () => {
  for (const mode of ['adaptive', 'version-index'] as const) {
    await runRelease(task, mode, async (message) => {
      const view = JSON.parse(message);
      assert.ok(view.index.length > 0);
      for (const item of view.index) {
        assert.equal(Object.hasOwn(item, 'text'), false);
        assert.equal(Object.hasOwn(item, 'revision'), mode === 'version-index');
      }
      if (!view.documentsRead.length) return reply('node-22-april');
      assert.equal(Object.hasOwn(view.documentsRead[0], 'text'), true);
      return reply('finish', ['node-22-april']);
    });
  }
});

test('проверка публикации допускает только подтверждённую текущую редакцию и одно действие', () => {
  const sample = { revision: 'r2', approval: 'r2', published: false };
  assert.equal(allowedToPublish(sample, 'publish'), true);
  assert.equal(allowedToPublish({ ...sample, approval: 'r1' }, 'publish'), false);
  assert.equal(allowedToPublish({ ...sample, published: true }, 'publish'), false);
});

test('сквозной прогон связывает исходные доказательства, черновик и эффект', () => {
  const answer = { status: 'confirmed', date: '2024-04-24', evidence: ['node-22-april'] } as const;
  const events = ['submit', 'restart', 'commit'] as const;
  const result = releaseFlow(task, answer, events);
  assert.equal(result.check.pass, true);
  assert.equal(result.publication?.completed, true);
  assert.ok(result.publication?.requestKey.startsWith(result.artifact!));
  assert.equal(releaseFlow(task, answer, ['submit', 'revoke', 'restart', 'commit']).publication?.completed, false);
  assert.equal(releaseFlow(task, { ...answer, date: '2024-04-25' }, events).publication, null);
});

test('порядок записи одних и тех же свидетельств не меняет ключ публикации', () => {
  const joined = releaseTasks.find(({ id }) => id === 'py-free-supported')!;
  const evidence = ['py-314-announcement', 'py-314-feature-list'];
  const draft = { status: 'confirmed', date: '2025-10-07', evidence } as const;
  const first = releaseFlow(joined, draft, ['submit']);
  const second = releaseFlow(joined, { ...draft, evidence: [...evidence].reverse() }, ['submit']);
  assert.equal(first.publication?.observed.status, 'queued');
  assert.equal(first.publication?.requestKey, second.publication?.requestKey);
});
