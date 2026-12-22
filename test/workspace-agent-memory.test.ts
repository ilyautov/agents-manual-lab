import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { MemoryStore } from '../labs/workspace-agent/memory.ts';

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'workspace-memory-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'memory.json');
  return { dir, path, store: new MemoryStore(path) };
}

const candidate = {
  scope: 'project',
  key: 'release',
  text: 'Deploy on Tuesday.',
  source: 'run:review-notes#17',
} as const;

test('после повторного открытия хранилища у записи сохраняются источник и версия', (t) => {
  const { path, store } = fixture(t);
  const entry = store.put(candidate.scope, candidate.key, candidate.text, candidate.source);
  assert.deepEqual(entry, { ...candidate, revision: 1 });
  assert.deepEqual(new MemoryStore(path).list(), [entry]);
});

test('подготовка не меняет список записей, а черновик можно применить после сериализации и повторного открытия хранилища', (t) => {
  const { path, store } = fixture(t);
  const draft = store.prepare([candidate]);
  assert.deepEqual(store.list(), []);
  const reopened = new MemoryStore(path);
  assert.deepEqual(reopened.apply(JSON.parse(JSON.stringify(draft))), { applied: 1, conflicts: 0 });
  assert.deepEqual(reopened.list(), [{ ...candidate, revision: 1 }]);
});

test('свежая ручная правка защищена, остальные записи черновика применяются', (t) => {
  const { path, store } = fixture(t);
  store.put(candidate.scope, candidate.key, 'Deploy on Monday.', 'operator:1');
  const other = { ...candidate, key: 'release-notes', text: 'Use Markdown.' };
  const draft = store.prepare([candidate, other]);
  const edited = new MemoryStore(path).put(candidate.scope, candidate.key, 'Deploy on Friday.', 'operator:2');
  assert.deepEqual(store.apply(draft), { applied: 1, conflicts: 1 });
  assert.deepEqual(store.list(), [edited, { ...other, revision: 1 }]);
  assert.equal(edited.revision, 2);
});

test('удаление стирает значение и переживает попытку применить старый черновик', (t) => {
  const { path, store } = fixture(t);
  store.put(candidate.scope, candidate.key, 'Previous decision.', 'operator:1');
  const draft = store.prepare([candidate]);
  assert.equal(store.forget(candidate.scope, candidate.key), true);
  const reopened = new MemoryStore(path);
  assert.deepEqual(reopened.apply(draft), { applied: 0, conflicts: 1 });
  assert.deepEqual(reopened.list(), []);
  assert.doesNotMatch(readFileSync(path, 'utf8'), /Previous decision|operator:1/);
  assert.equal(reopened.put(candidate.scope, candidate.key, 'New decision.', 'operator:2').revision, 3);
});

test('удаление отсутствующей записи отклоняет уже подготовленное создание', (t) => {
  const { store } = fixture(t);
  const draft = store.prepare([candidate]);
  assert.equal(store.forget(candidate.scope, candidate.key), false);
  assert.deepEqual(store.apply(draft), { applied: 0, conflicts: 1 });
  const nextDraft = store.prepare([candidate]);
  assert.equal(store.forget(candidate.scope, candidate.key), false);
  assert.deepEqual(store.apply(nextDraft), { applied: 0, conflicts: 1 });
  assert.deepEqual(store.list(), []);
});

test('повторное применение черновика не меняет файл или версию записи', (t) => {
  const { path, store } = fixture(t);
  const draft = store.prepare([candidate]);
  assert.deepEqual(store.apply(draft), { applied: 1, conflicts: 0 });
  const applied = readFileSync(path, 'utf8');
  assert.deepEqual(store.apply(draft), { applied: 0, conflicts: 1 });
  assert.equal(readFileSync(path, 'utf8'), applied);
});

test('ключи областей и черновики разных рабочих пространств изолированы', (t) => {
  const { dir, store } = fixture(t);
  const other = new MemoryStore(join(dir, 'other.json'));
  const draft = store.prepare([candidate]);
  assert.deepEqual(other.apply(draft), { applied: 0, conflicts: 1 });
  const profile = store.put('profile', candidate.key, 'Show the release day.', 'operator:1');
  const procedure = store.put('procedure', candidate.key, 'Run tests first.', 'operator:2');
  assert.deepEqual(store.apply(draft), { applied: 1, conflicts: 0 });
  assert.deepEqual(store.list(), [profile, procedure, { ...candidate, revision: 1 }]);
  assert.equal(store.forget('profile', candidate.key), true);
  assert.deepEqual(store.list(), [procedure, { ...candidate, revision: 1 }]);
  assert.deepEqual(other.list(), []);
});

test('две операции с одним ключом в одном черновике отклоняются', (t) => {
  const { store } = fixture(t);
  assert.throws(() => store.prepare([candidate, { ...candidate, text: 'Another value.' }]), /Duplicate/);
  assert.deepEqual(store.list(), []);
});

test('повреждённый журнал памяти нельзя перезаписать как пустой', (t) => {
  const { path, store } = fixture(t);
  writeFileSync(path, '{"format":1,"records":[{"scope":"project","key":"release"}]}');
  assert.throws(() => store.put(candidate.scope, candidate.key, candidate.text, candidate.source));
  assert.equal(readFileSync(path, 'utf8'), '{"format":1,"records":[{"scope":"project","key":"release"}]}');
});
