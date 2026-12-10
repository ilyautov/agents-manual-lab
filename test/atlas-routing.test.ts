import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { routingPrompt } from '../labs/atlas-routing/collect.ts';
import { comparePair, replayAtlasRouting, verifyCandidate } from '../labs/atlas-routing/run.ts';
import { releaseTasks } from '../labs/release-engineer/corpus.ts';

const task = releaseTasks.find(({ id }) => id === 'node-lts')!;
const small = {
  taskId: task.id, seed: 17, tier: 'small',
  answer: { status: 'confirmed', date: '2024-04-24', evidence: ['node-22-april'] },
  inputTokens: 100, outputTokens: 20, latencyMs: 35,
} as const;
const large = {
  ...small, tier: 'large',
  answer: { status: 'confirmed', date: '2024-10-29', evidence: ['node-22-october'] },
  inputTokens: 120, outputTokens: 30, latencyMs: 80,
} as const;

test('Atlas допускает структурно верный ответ и независимо выявляет семантическую ошибку', () => {
  const row = comparePair(task, small, large);
  assert.equal(row.firstGate, 'valid-confirmation');
  assert.equal(row.escalated, false);
  assert.deepEqual(row.cascade.answer, small.answer);
  assert.equal(row.cascade.score.reason, 'wrong_date');
  assert.equal(row.cascade.calls.length, 1);
  assert.equal(row.large.score.pass, true);
  assert.equal(row.exploratoryRouting.routeReason, 'other-question');
  assert.deepEqual(row.exploratoryRouting.calls.map(({ tier }) => tier), ['small']);

  const stage = comparePair({ ...task, question: 'Когда статус функции изменился на Stable?' }, small, large);
  assert.equal(stage.escalated, false);
  assert.equal(stage.exploratoryRouting.routeReason, 'stage-cue');
  assert.deepEqual(stage.exploratoryRouting.calls.map(({ tier }) => tier), ['large']);
  assert.equal(stage.exploratoryRouting.costUsd, stage.large.costUsd);
});

test('Atlas учитывает обе ступени и различает воздержание от заблокированного ответа', () => {
  const cutoff = releaseTasks.find(({ id }) => id === 'node-esm-stable-cutoff')!;
  const abstain = { status: 'abstain', evidence: [] } as const;
  const cheap = { ...small, taskId: cutoff.id, answer: abstain };
  const strong = { ...large, taskId: cutoff.id, answer: abstain };
  const row = comparePair(cutoff, cheap, strong);
  assert.equal(row.firstGate, 'abstained-with-documents');
  assert.equal(row.escalated, true);
  assert.deepEqual(row.cascade.calls.map(({ tier }) => tier), ['small', 'large']);
  assert.equal(row.cascade.inputTokens, 220);
  assert.equal(row.cascade.outputTokens, 50);
  assert.equal(row.cascade.latencyMs, 115);
  assert.ok(Math.abs(row.cascade.costUsd - (100 * 0.20 + 20 * 0.80 + 120 * 2 + 30 * 8) / 1_000_000) < 1e-12);
  assert.equal(row.cascade.score.reason, 'abstained');
  const blocked = comparePair(cutoff, cheap, { ...strong, answer: null }).cascade;
  assert.equal(blocked.answer, null);
  assert.equal(blocked.score.reason, 'invalid_answer');
  assert.equal(blocked.calls.length, 2);
});

test('Atlas отсекает ссылки вне видимого среза, повторы, пустое доказательство и невозможную дату', () => {
  const cutoff = releaseTasks.find(({ id }) => id === 'ts-using-cutoff')!;
  const answer = { status: 'confirmed', date: '2023-08-09', evidence: ['ts-52-rc'] };
  assert.equal(verifyCandidate(cutoff, { ...answer, evidence: ['ts-52'] }).reason, 'bad-evidence');
  assert.equal(verifyCandidate(cutoff, { ...answer, evidence: ['ts-52-rc', 'ts-52-rc'] }).reason, 'bad-evidence');
  assert.equal(verifyCandidate(cutoff, { ...answer, evidence: [] }).reason, 'missing-evidence');
  assert.equal(verifyCandidate(cutoff, { ...answer, date: '2023-08-30' }).reason, 'after-cutoff');
  assert.equal(verifyCandidate(cutoff, { ...answer, date: '2023-06-31' }).reason, 'malformed');
});

test('Atlas требует полный парный снимок исходных запросов и считает расхождения по задачам', () => {
  const runs = releaseTasks.flatMap(({ id }) => [
    { ...small, taskId: id, answer: id === task.id ? small.answer : null },
    { ...large, taskId: id, answer: id === task.id ? large.answer : null },
  ]);
  const snapshot = {
    protocol: 'atlas-routing-v1',
    seeds: [17],
    inputSha256: createHash('sha256').update(JSON.stringify(releaseTasks.map(routingPrompt))).digest('hex'),
    runs,
  } as const;
  assert.throws(() => replayAtlasRouting({ ...snapshot, inputSha256: '000' }), /не соответствует/u);
  assert.throws(() => replayAtlasRouting({ ...snapshot, runs: runs.slice(1) }), /Нет пары/u);
  assert.throws(() => replayAtlasRouting({ ...snapshot, runs: [...runs, runs[0]] }), /Некорректная строка/u);
  const { holdout } = replayAtlasRouting(snapshot);
  assert.equal(holdout.pairs, holdout.cases);
  assert.equal(holdout.paired.loss, 1);
  assert.equal(holdout.paired.newWrongConfirmations, 1);
  assert.equal(holdout.paired.gain, 0);
  assert.equal(holdout.cascade.calls, holdout.pairs + holdout.escalations);
  assert.equal(holdout.cascade.largeCalls, holdout.escalations);
  assert.equal(holdout.exploratoryRouting.calls, holdout.pairs);
});
