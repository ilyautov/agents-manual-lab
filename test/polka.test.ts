import { matchedMix } from '../labs/polka/mix.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapshot } from '../labs/polka/outcomes.ts';
import { comparison, sample } from '../labs/polka/sample.ts';
import { evaluate, first, second } from '../labs/polka/review.ts';
import { acceptance } from '../labs/polka/accept.ts';
import { original, patchA, patchB } from '../labs/polka/patches.ts';
import { polkaNumbers } from '../labs/polka/numbers.ts';

test('Очередь, сотрудник и подтверждение происходят в разное время', () => {
  assert.deepEqual(snapshot(1).accepted, ['06']);
  assert.deepEqual(snapshot(1).human, []);
  assert.deepEqual(snapshot(4).human, ['06']);
  assert.ok(!snapshot(24).solved.includes('06'));
  assert.ok(snapshot(30).solved.includes('06'));
});
test('Окно повтора и неизвестные исходы', () => {
  assert.equal(snapshot(71).repeats, null);
  assert.deepEqual(snapshot(72).repeats, ['02', '03']);
  assert.deepEqual(snapshot(96).unknown, ['05', '08']);
  assert.deepEqual(snapshot(96).open, ['03']);
  assert.throws(() => snapshot(24, [{ id: 'x' }, { id: 'x' }]));
});
test('Равные размеры групп скрывают разный состав', () => {
  const b = snapshot(96);
  assert.deepEqual(b.self, ['01', '04', '07']);
  assert.deepEqual(
    b.alone.filter((id) => b.solved.includes(id)),
    b.self,
  );
});
test('Два оценщика на исходном и новом семействе', () => {
  const counts = (family: string) =>
    [first, second].map((j) => {
      const r = evaluate(j, family);
      return [r.wrongPass, r.wrongFail];
    });
  assert.deepEqual(counts('тариф'), [
    [2, 1],
    [0, 0],
  ]);
  assert.deepEqual(counts('доставка'), [
    [3, 1],
    [0, 0],
  ]);
  assert.equal(
    second({ family: 'x', date: null, proof: [] }, { state: 'done', date: null, proof: 'T1' }),
    false,
  );
});
test('Независимая проверка ловит дефект и ложное исправление', () => {
  assert.deepEqual(
    [original, patchA, patchB].map((p) => {
      const r = acceptance(p);
      return [r.author, r.review];
    }),
    [
      [false, false],
      [true, false],
      [true, true],
    ],
  );
});
test('Отзыв убирает обе трассы из обоих наборов', () => {
  for (const k of ['regression', 'stream'] as const) {
    assert.deepEqual(sample()[k].find((x) => x.issue === '02')?.lineage, ['b', 'i']);
    assert.equal(
      comparison().fresh[k].some((x) => x.issue === '02'),
      false,
    );
  }
  assert.deepEqual(comparison().shared, ['08', '03', '06', '01', '04', '05', '07']);
  assert.deepEqual(
    comparison().fresh.stream.map((t) => t.issue),
    [...comparison().shared, '10'],
  );
});
test('Числа книги связаны с журналами', () => {
  const { shifts, ...numbers } = polkaNumbers();
  assert.deepEqual([shifts.cost, shifts.gain, shifts.net, shifts.both, shifts.breakEven, shifts.stop, shifts.left],
    [300, 840, 540, 3, 4, 6, 16]);
  assert.deepEqual(numbers, {
    n: 8,
    hour: 96,
    selfIds: '01, 04, 07',
    aloneA: 7,
    aloneB: 5,
    solvedA: 3,
    solvedB: 5,
    unknownA: 5,
    unknownB: 2,
    selfA: 3,
    selfB: 3,
    repeats: 2,
    unassisted: '87,5%',
    pass: 2,
    fail: 1,
    newErrors: 0,
    common: 7,
    was: 1,
    now: 0,
    unknown: 2,
    changed: 1,
    size: 8,
    entriesA: 2,
    entriesB: 1,
  });
});

test('Разный состав обращений переворачивает вывод при любом общем весе', () => {
  for (const w of [0, 0.2, 0.5, 0.8, 1]) {
    const [control, variant] = matchedMix(w);
    assert.ok(variant.observed > control.observed && variant.adjusted < control.adjusted);
  }
  assert.deepEqual(
    matchedMix().map((r) => [r.observed, r.easy, r.hard, +r.adjusted.toFixed(2)]),
    [
      [0.48, 0.8, 0.4, 0.6],
      [0.62, 0.7, 0.3, 0.5],
    ],
  );
  assert.throws(() => matchedMix(2));
});

test('Окончание номера не заменяет действующий перечень', () => {
  const weak: typeof first = (task, r) => r.state === 'done' && task.date === r.date &&
    (task.date === null ? r.proof === null : !!r.proof && !r.proof.endsWith('1'));
  const train = evaluate(weak, 'тариф');
  assert.deepEqual([train.wrongPass, train.wrongFail], [0, 0]);
  const control = evaluate(weak, 'доставка');
  assert.deepEqual(control.rows.filter((r) => r.accepted !== r.expected).map((r) => r.label),
    ['снимок Б, D1', 'снимок Б, D2', 'снимок Б, D3']);
  assert.throws(() => evaluate(weak, 'нет'));
});
