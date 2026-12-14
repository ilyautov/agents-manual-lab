import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mcnemarExact } from '../src/eval.ts';

// Эталон для тестовых пар. Делим целые числа до перехода к number.
function decimalReference(b: number, c: number) {
  const n = BigInt(b + c);
  let coefficient = 1n;
  let sum = 1n;
  for (let i = 1n; i <= BigInt(Math.min(b, c)); i++) {
    coefficient = (coefficient * (n - i + 1n)) / i;
    sum += coefficient;
  }
  const scale = 10n ** 16n;
  return Math.min(1, Number((2n * sum * scale) / (1n << n)) / Number(scale));
}

test('Макнемар совпадает с целым эталоном по обе стороны границы переполнения', () => {
  for (const [b, c] of [[5, 13], [476, 547], [476, 548], [500, 524], [500, 525], [4950, 5050]]) {
    const p = mcnemarExact(b, c);
    assert.ok(Math.abs(p - decimalReference(b, c)) < 1e-14);
    assert.equal(mcnemarExact(c, b), p);
  }
  assert.equal(mcnemarExact(476, 548).toFixed(6), '0.026455');
  assert.equal(mcnemarExact(500, 524).toFixed(6), '0.472312');
  assert.ok(mcnemarExact(476, 548) > 0.01);
});

test('Макнемар различает середину, край распределения и некорректные счётчики', () => {
  for (const [b, c] of [[0, 0], [1, 0], [512, 512], [513, 512]]) assert.equal(mcnemarExact(b, c), 1);
  assert.ok(Math.abs(mcnemarExact(0, 1024) / 2 ** -1023 - 1) < 1e-13);
  for (const bad of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => mcnemarExact(bad, 1), RangeError);
    assert.throws(() => mcnemarExact(1, bad), RangeError);
  }
});
