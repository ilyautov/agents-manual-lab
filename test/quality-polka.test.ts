import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { shift, shiftNumbers, terms } from '../labs/polka/shifts.ts';

test('Тарифы не открывают доставку, входы не содержат вердиктов', () => {
  const run = (...args: string[]) => execFileSync(process.execPath,
    [fileURLToPath(new URL('../labs/polka/review.ts', import.meta.url)), ...args], { encoding: 'utf8' });
  const train = run();
  assert.match(train, /тариф/);
  assert.doesNotMatch(train, /доставка|снимок|second/);
  const inputs = JSON.parse(run('inputs'));
  assert.equal(inputs.length, 6);
  for (const row of inputs) assert.deepEqual(Object.keys(row), ['label', 'task', 'result']);
  const control = run('delivery');
  assert.match(control, /доставка/);
  assert.doesNotMatch(control, /тариф|second/);
});

test('Свободные минуты, платная переработка и сопровождение входят в разные столбцы', () => {
  const { q, h, p, a, savedQuiet, savedPeak } = shiftNumbers();
  assert.deepEqual([q.load, q.free, q.total, h.load, h.free, h.tools, h.total], [440, 40, 4800, 360, 120, 200, 5100]);
  assert.deepEqual([p.load, p.waiting, p.overtime, p.paidExtra, p.total], [560, 4, 80, 1200, 6000]);
  assert.deepEqual([a.load, a.free, a.tools, a.total, savedQuiet, savedPeak], [456, 24, 260, 5160, 80, 104]);
  assert.deepEqual(shift('peak', false).waiting.map((job) => job.id), ['H9', 'H10', 'H11', 'H12']);
});

test('Нельзя записать в экономию незакрытый хвост очереди', () => {
  const base = shift('peak', false).total;
  assert.deepEqual([2, 3, 4, 5].map((i) => base - shift('peak', true, i).total), [600, 300, 0, -300]);
  assert.deepEqual(shift('peak', true, 5).carry, []);
  assert.deepEqual(shift('peak', true, 6).carry, [{ id: 'R6', minutes: 16 }]);
  for (let i = 0; i <= 52; i++) {
    const s = shift('peak', true, i);
    assert.equal(s.load, terms.minutes - s.free + s.overtime + s.carry.reduce((sum, job) => sum + job.minutes, 0));
  }
  for (const n of [-1, 0.5, 53, NaN]) assert.throws(() => shift('peak', true, n));
});
