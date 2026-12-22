import assert from 'node:assert/strict';
import { test } from 'node:test';
import { humanSnapshot, majority, normalizedChoice, observedMtBench, summarizeJudgments } from '../labs/eval-methods/mt-bench.ts';

test('MT-Bench использует первый ход и отдельные опубликованные человеческие голоса', () => {
  assert.equal(humanSnapshot.revision, 'f7d2896d2cc5d80f8b55c2bbc722613555233c25');
  assert.deepEqual(humanSnapshot.rows.map(({ questionId }) => questionId), [82, 86, 101, 105, 112, 155]);
  assert.equal(humanSnapshot.rows.reduce((n, row) => n + row.votes.length, 0), 28);
  for (const row of humanSnapshot.rows) {
    assert.equal(row.turn, 1);
    assert.equal(new Set(row.votes.map(({ judge }) => judge)).size, row.votes.length);
  }
  assert.equal(majority(humanSnapshot.rows.find(({ questionId }) => questionId === 105)!.votes), 'tie');
  assert.equal(majority(humanSnapshot.rows.find(({ questionId }) => questionId === 155)!.votes), null);
});

test('после перестановки левый ответ меняет исходный идентификатор', () => {
  assert.equal(normalizedChoice('{"winner":"left"}', 'ab'), 'a');
  assert.equal(normalizedChoice('{"winner":"left"}', 'ba'), 'b');
  assert.equal(normalizedChoice('{"winner":"tie"}', 'ba'), 'tie');
  assert.equal(normalizedChoice('{"winner":"A"}', 'ab'), null);
  assert.equal(normalizedChoice('{', 'ab'), null);
});

test('калибровка показывает позиционный контроль и учитывает ответы без большинства', () => {
  const allFirst = humanSnapshot.rows.flatMap(({ questionId }) =>
    (['ab', 'ba'] as const).map((order) => ({ questionId, order, raw: '{"winner":"left"}' })));
  const results = summarizeJudgments(allFirst);
  assert.equal(results.consensusMatches, 4);
  assert.equal(results.majorityQuestions, 5);
  assert.equal(results.flipsToOpposite, 6);
  assert.equal(results.stableQuestions, 0);
  assert.equal(results.controls.prefersFirst, results.consensusMatches);
  assert.throws(() => summarizeJudgments(allFirst.slice(1)), /один вердикт/u);
  assert.throws(() => summarizeJudgments([...allFirst.slice(1), allFirst.at(-1)!]), /один вердикт/u);
});

test('сохранённые вердикты воспроизводят сравнение с людьми без Ollama', () => {
  const qwen = observedMtBench('qwen');
  const gemma = observedMtBench('gemma');
  for (const result of [qwen, gemma]) {
    assert.equal(result.attempts, 12);
    assert.equal(result.consensusAttempts, 10);
    assert.equal(result.controls.prefersFirst, 4);
    assert.equal(result.controls.prefersLongest, 6);
  }
  assert.deepEqual([qwen.consensusMatches, gemma.consensusMatches], [6, 5]);
  assert.deepEqual([qwen.stableQuestions, gemma.stableQuestions], [5, 2]);
});
