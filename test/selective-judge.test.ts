import assert from 'node:assert/strict';
import { test } from 'node:test';
import { selectiveJudgeNumbers, stablePreference } from '../labs/eval-methods/selective-judge.ts';

test('два одинаковых выбора дают решение, включая ничью, а расхождение или пустой список дают отказ', () => {
  const pair = { questionId: 1, human: 'a' as const };
  assert.equal(stablePreference({ ...pair, ordered: ['a', 'a'] }), 'a');
  assert.equal(stablePreference({ ...pair, ordered: ['a', 'b'] }), null);
  assert.equal(stablePreference({ ...pair, ordered: ['tie', 'tie'] }), 'tie');
  assert.equal(stablePreference({ ...pair, ordered: [] }), null);
});

test('дополнительная фильтрация на сохранённых прогонах снижает покрытие', () => {
  const study = selectiveJudgeNumbers();
  assert.equal(study.known, 5);
  assert.deepEqual(study.qwenFirst, { callsPerQuestion: 1, accepted: 5, wrong: 2, deferred: 0 });
  assert.deepEqual(study.consensus, { callsPerQuestion: 4, accepted: 2, wrong: 1, deferred: 3 });
});
