import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathTo, percentile, rootCause, sampleLatencies, summarize } from '../src/trace.ts';
import { scenarios } from '../src/agent.ts';
import { diagnosisExamples, methodNumbers, observedSignals } from '../labs/eval-methods/examples.ts';

test('перцентиль методом ближайшего ранга', () => {
  const v = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  assert.equal(percentile(v, 0.5), 5);
  assert.equal(percentile(v, 0.95), 10);
  assert.equal(percentile(v, 0.1), 1);
});

test('время ответа 200 прогонов: p50 6,1 с, p95 16,9 с, среднее 7,3 с', () => {
  const lat = sampleLatencies(200, 5);
  assert.equal((percentile(lat, 0.5) / 1000).toFixed(1), '6.1');
  assert.equal((percentile(lat, 0.95) / 1000).toFixed(1), '16.9');
  assert.equal((lat.reduce((a, b) => a + b, 0) / lat.length / 1000).toFixed(1), '7.3');
});

test('первый ошибочный спан при недоступном платёжном шлюзе', () => {
  const r = scenarios().outage;
  assert.deepEqual(r.spans.filter((s) => s.parentId === null).map((s) => s.name), ['agent.run']);
  const cause = rootCause(r.spans)!;
  assert.equal(cause.attrs.code, 'unavailable');
  assert.deepEqual(pathTo(r.spans, cause.id), ['agent.run', 'tool.create_refund', 'attempt']);
  assert.equal(r.spans.length, 26);
  assert.equal(r.spans.filter((s) => s.status === 'error').length, 16);
});

test('сводка по прогонам агента', () => {
  const runs = Object.values(scenarios()).map((r) => ({ success: r.state === 'done', steps: r.steps, cost: r.cost, ms: r.agentMs }));
  const s = summarize(runs);
  assert.equal(s.runs, 11);
  assert.equal(s.successRate.toFixed(3), (7 / 11).toFixed(3));
});

test('ранний таймаут после успешного повтора не объясняет провал проверки редакции', () => {
  const row = diagnosisExamples().find(({ id }) => id === 'recovered-then-stale')!;
  assert.equal(row.spans.find(({ name }) => name === 'read.revision')?.status, 'ok');
  assert.equal(row.early, 'read.attempt');
  assert.equal(row.signal, 'verify.revision');
  assert.equal(row.repair, 'use-current-revision');
  assert.equal(row.savedRevision, null);
  assert.deepEqual(row.replay, [
    { change: 'avoid-initial-timeout', producedExpectedDraft: false },
    { change: 'restore-registry', producedExpectedDraft: false },
    { change: 'use-current-revision', producedExpectedDraft: true },
  ]);
});

test('диагностика отделяет восстановление, отказ реестра и пробел наблюдений', () => {
  const rows = diagnosisExamples();
  const noSignal = rows.filter((row) => row.expectedSignal === null);
  assert.equal(noSignal.length, 3);
  assert.deepEqual(noSignal.filter((row) => !row.success).map((row) => row.id), ['unexplained-stop']);
  assert.deepEqual(rows.map(({ id, signal, repair }) => [id, signal, repair]), [
    ['clean', null, null],
    ['recovered', null, null],
    ['recovered-then-stale', 'verify.revision', 'use-current-revision'],
    ['registry-outage', 'read.attempt', 'restore-registry'],
    ['unexplained-stop', null, null],
  ]);
  assert.equal(methodNumbers().traceEarly, 2);
  assert.equal(methodNumbers().traceFiltered, 5);
  const observed = observedSignals().cases.find(({ id }) => id === 'retry-after-effect');
  assert.equal(observed?.state, 'done');
  assert.equal(observed?.refunds, 1);
  assert.equal(observed?.earlyCode, 'timeout');
  assert.equal(observed?.unrecovered, null);
});
