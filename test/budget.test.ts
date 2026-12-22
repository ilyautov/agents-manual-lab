import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runUnderBudget, taskCost } from '../src/budget.ts';
import { DEFAULT_LIMITS } from '../src/agent.ts';

test('стоимость растёт быстрее числа шагов: 8 шагов 0,12 $, 20 шагов 0,51 $', () => {
  const a = taskCost(8);
  const b = taskCost(20);
  assert.equal(a.input + a.output, 34000);
  assert.equal(b.input + b.output, 157000);
  assert.equal(a.cost.toFixed(2), '0.12');
  assert.equal(b.cost.toFixed(2), '0.51');
  assert.equal((b.cost / a.cost).toFixed(1), '4.4');
});

test('лимит 0,20 $: агент делает 10 шагов, оставляет резерв и не выходит за лимит', () => {
  const r = runUnderBudget({ ...DEFAULT_LIMITS, steps: 100, tokens: 1e9, cost: 0.2 }, 30);
  assert.equal(r.workSteps, 10);
  assert.equal(r.stopped, 'cost');
  assert.ok(r.withinLimit);
  assert.equal(r.used.cost.toFixed(4), '0.1785');
  assert.equal(r.used.tokens, 51900);
  for (const tokens of [60000, 60050]) {
    const trial = runUnderBudget({ ...DEFAULT_LIMITS, steps: 100, tokens, cost: 0.2 }, 30);
    assert.equal(trial.stopped, tokens === 60000 ? 'tokens' : 'cost');
    assert.deepEqual(trial.used, r.used);
  }
});

test('без упора в лимит остановки нет', () => {
  const r = runUnderBudget({ steps: 100, tokens: 1e9, cost: 10, ms: 1e9 }, 5);
  assert.equal(r.workSteps, 5);
  assert.equal(r.stopped, null);
});

test('точного остатка хватает на восьмой шаг и передачу', () => {
  for (const [cost, steps] of [[0.131399, 7], [0.131400, 8], [0.131401, 8]]) {
    const limits = { steps: 100, tokens: 1e9, cost, ms: 1e9 };
    const run = runUnderBudget(limits, 8);
    assert.equal(run.workSteps, steps, String(cost));
    assert.equal(run.stopped, steps === 8 ? null : 'cost');
    assert.equal(run.used.cost, steps === 8 ? 0.1164 : 0.11055);
    assert.ok(run.withinLimit);
    const withHandoff = runUnderBudget(limits, 9);
    assert.equal(withHandoff.stopped, 'cost');
    assert.equal(withHandoff.workSteps, steps);
    assert.equal(withHandoff.used.cost, steps === 8 ? 0.1314 : 0.11055);
    assert.ok(withHandoff.withinLimit);
  }
});
