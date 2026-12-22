import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { bootstrapDiff } from '../src/eval.ts';
import { rankings, rankingComparison, rankingNumbers } from '../labs/eval-methods/ranking.ts';

test('два варианта ранжирования на одних вопросах, счёт по первому месту', () => {
  const rows = rankings();
  assert.deepEqual(rankingNumbers(), {
    n: 480, both: 251, aOnly: 19, bOnly: 8, neither: 202, changed: 27,
    p: '0,05224', diff: '−2,29', before: 270, after: 259, loss: 6770, gain: 6511,
  });
  const hard = rankingComparison(rows, 'hard');
  assert.deepEqual([hard.both, hard.aOnly, hard.bOnly, hard.neither], [208, 62, 11, 199]);
  assert.ok(hard.p < 1e-9);
});

test('480 вопросов RAG: верхняя граница интервала ниже нуля при стартах 31 и 42, равна нулю при 99', () => {
  const rows = rankings();
  const run = (seed: number) =>
    bootstrapDiff(rows.map(r => r.bm === 1), rows.map(r => r.random === 1), 2000, seed);
  assert.deepEqual(run(31), { diff: -11 / 480, low: -21 / 480, high: -2 / 480 });
  assert.equal(run(42).high, -1 / 480);
  assert.equal(run(99).high, 0);
});
