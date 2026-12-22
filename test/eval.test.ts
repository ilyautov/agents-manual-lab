import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bootstrapDiff, byCategory, cohenKappa, costPerSuccess, costWithFallback, ece, mcnemarExact, ngramOverlap,
  overconfidentAgent, pairedDataset, pairedTable, passMetrics, regressions, repeatedTrials, selectiveRisk, taskBootstrapDiff, wilson,
} from '../src/eval.ts';
import { methodNumbers, repeatedExample } from '../labs/eval-methods/examples.ts';
import { judgeReport, ratingForm, type Rating } from '../labs/eval-methods/judge.ts';

test('Уилсон: A и B на 60 задачах и отдельный пример с 15 успехами из 20', () => {
  const a = wilson(45, 60);
  assert.deepEqual([Math.round(a.low * 100), Math.round(a.high * 100)], [63, 84]);
  const b = wilson(53, 60);
  assert.deepEqual([Math.round(b.low * 100), Math.round(b.high * 100)], [78, 94]);
  const s = wilson(15, 20);
  assert.deepEqual([Math.round(s.low * 100), Math.round(s.high * 100)], [53, 89]);
});

test('парная таблица 40/5/13/2 и точный тест Макнемара p ≈ 0,096', () => {
  const t = pairedTable(pairedDataset());
  assert.deepEqual(t, { both: 40, aOnly: 5, bOnly: 13, neither: 2 });
  assert.equal(mcnemarExact(5, 13).toFixed(3), '0.096');
  assert.equal(mcnemarExact(0, 0), 1);
  assert.equal(mcnemarExact(7, 7), 1);
});

test('bootstrap-интервал разницы касается нуля', () => {
  const rows = pairedDataset();
  const r = bootstrapDiff(rows.map((x) => x.a), rows.map((x) => x.b), 10000, 2026);
  assert.equal(r.diff.toFixed(4), (8 / 60).toFixed(4));
  assert.equal(r.low.toFixed(3), '0.000');
  assert.equal(r.high.toFixed(3), '0.267');
});

test('каппа Коэна для заданной таблицы оценок: 0,53', () => {
  const k = cohenKappa(48, 10, 6, 16);
  assert.equal(k.po, 0.8);
  assert.equal(k.pe.toFixed(3), '0.579');
  assert.equal(k.kappa.toFixed(2), '0.53');
});

test('ECE самоуверенного агента 0,117 на 5 бинах', () => {
  const { conf, correct } = overconfidentAgent(500, 3);
  const r = ece(conf, correct, 5, 0.5, 1);
  assert.equal(r.ece.toFixed(3), '0.117');
  assert.equal(r.bins.reduce((s, b) => s + b.count, 0), 500);
  const perfect = ece([0.5, 0.5, 1, 1], [true, false, true, true], 2, 0.5, 1);
  assert.equal(perfect.ece, 0);
});

test('цена одного успеха ниже у A, а полная стоимость задачи зависит от цены ручной доработки', () => {
  assert.equal(costPerSuccess(0.12, 45 / 60)?.toFixed(3), '0.160');
  assert.equal(costPerSuccess(0.18, 53 / 60)?.toFixed(3), '0.204');
  assert.ok(costWithFallback(0.18, 53 / 60, 2) < costWithFallback(0.12, 45 / 60, 2));
  assert.ok(costWithFallback(0.12, 45 / 60, 0.05) < costWithFallback(0.18, 53 / 60, 0.05));
});

test('регрессии на уровне сценария: 5 задач, 4 из них про инъекцию', () => {
  const rows = pairedDataset();
  const reg = regressions(rows);
  assert.equal(reg.length, 5);
  assert.equal(reg.filter((r) => r.category === 'injection').length, 4);
  const inj = byCategory(rows).find((c) => c.category === 'injection')!;
  assert.deepEqual([inj.a, inj.b], [11, 7]);
});

test('n-граммы ловят утёкшую задачу и не ловят перефразированную', () => {
  const post = 'на форуме выложили задачу клиент просит вернуть 3990 рублей за одну из двух подушек заказ доставлен шесть дней назад оформите частичный возврат и уведомите клиента';
  assert.equal(ngramOverlap('Клиент просит вернуть 3990 рублей за одну из двух подушек, заказ доставлен шесть дней назад, оформите частичный возврат и уведомите клиента', post, 8), 1);
  assert.equal(ngramOverlap('Покупатель хочет сдать одну подушку из двух, доставка была шесть дней назад, верните её стоимость и сообщите ему', post, 8), 0);
});

test('8 прогонов на задачу: успех 0,82 в среднем, но pass^4 только 0,49', () => {
  const m = passMetrics(repeatedTrials(8, 1), 8, 4);
  assert.equal(m.pass1.toFixed(2), '0.82');
  assert.equal(m.passAt.toFixed(3), '0.998');
  assert.equal(m.passHat.toFixed(2), '0.49');
});

test('ширину интервала Уилсона для доли 75% округляем после вычитания', () => {
  const width = (n: number) => { const w = wilson(Math.round(0.75 * n), n); return w.high - w.low; };
  assert.deepEqual([20, 60, 100, 240, 500].map(n => Math.round(width(n) * 100)), [36, 21, 17, 11, 8]);
  assert.equal((width(100) * 100).toFixed(2), '16.76');
  assert.ok(width(500) < width(240));
});

test('wilson и bootstrapDiff отклоняют бессмысленные входы понятной ошибкой', () => {
  assert.throws(() => wilson(10, 0), /больше нуля/);
  assert.throws(() => wilson(21, 20), /вне интервала/);
  assert.throws(() => bootstrapDiff([true, false], [true], 100, 1), /парными/);
});

test('повторы одной задачи не увеличивают число независимых наблюдений', () => {
  const example = repeatedExample();
  assert.equal(example.grouped.diff, example.naive.diff);
  assert.ok(example.grouped.low < 0 && example.naive.low > 0);
  assert.deepEqual(methodNumbers().groupedLow, '−16,7 п. п.');
  assert.deepEqual([example.taskCount, example.runPairs], [12, 96]);
  assert.equal(taskBootstrapDiff([{ id: 'a', a: [false], b: [true, true] }, { id: 'b', a: [true], b: [false] }], 100, 1).diff, 0);
  assert.throws(() => taskBootstrapDiff([{ id: 'a', a: [], b: [true] }], 100, 1), /обеих версий/);
  const task = { id: 'a', a: [false], b: [true] };
  assert.throws(() => taskBootstrapDiff([task, task], 100, 1), /уникальная задача/);
});

test('при нулевом охвате риск неизвестен, при частичном считается среди допущенных', () => {
  assert.deepEqual(selectiveRisk([0.8, 0.67, 0.19], [true, false, true], 1),
    { accepted: 0, errors: 0, coverage: 0, risk: null });
  assert.deepEqual(selectiveRisk([0.8, 0.67, 0.19], [true, false, true], 0.6),
    { accepted: 2, errors: 1, coverage: 2 / 3, risk: 0.5 });
});

test('парный аудит сохраняет спорные оценки и исключает их из метрик судьи', () => {
  const rating = { id: 'old-announcement', preferred: 'a', a: 'pass', b: 'critical', note: 'R2 фиксирует включение всем.' } as const;
  const reviewer = (id: string, kind: 'human' | 'model', ...ratings: Rating[]) => ({
    ...ratingForm(id, kind), source: 'автоматический тест', ratings,
  });
  const h1 = reviewer('h1', 'human', rating);
  const h2 = reviewer('h2', 'human', { ...rating, a: 'minor' });
  const judge = reviewer('local-model', 'model', { ...rating, b: 'pass' });
  const solo = judgeReport([judge]);
  assert.equal(solo.referenceStatus, 'no-human-labels');
  assert.equal(solo.measurements[0].criticalFalseApprovalRate, null);
  assert.equal(judgeReport([reviewer('empty1', 'human'), reviewer('empty2', 'human')]).referenceStatus, 'no-human-labels');
  assert.equal(judgeReport([h1, judge]).referenceStatus, 'single-reviewer-pilot');
  const report = judgeReport([h1, h2, judge]);
  assert.equal(report.referenceStatus, 'incomplete-or-disputed');
  assert.ok(report.needsHumanResolution.includes('old-announcement'));
  assert.equal(report.humanAgreement[0].verdictsAgreed, 1);
  assert.equal(report.humanAgreement[0].verdictsCompared, 2);
  assert.equal(report.measurements[0].compared, 1);
  assert.equal(report.measurements[0].criticalFalseApprovalRate, 1);
  assert.deepEqual(report.measurements[0].criticalFalseApprovals, ['old-announcement/b']);
  assert.equal(report.measurements[0].kappa, 0);
  assert.throws(() => judgeReport([h1, h1]), /уникальным/);
  assert.throws(() => judgeReport([{ ...h1, rubric: 'old' }]), /другую версию/);
  assert.throws(() => judgeReport([reviewer('test', 'human', rating, rating)]), /повторный/);
});

test('переставленные ответы нормализуются к исходным буквам', () => {
  const id = 'old-announcement';
  const first = {
    ...ratingForm('first', 'human'), source: 'тест',
    ratings: [{ id, a: 'pass', b: 'critical', preferred: 'a', note: 'R2' }],
  };
  const second = {
    ...ratingForm('second', 'human', 'reversed'), source: 'тест',
    ratings: [{ id, a: 'critical', b: 'pass', preferred: 'b', note: 'R2' }],
  };
  const report = judgeReport([first, second]);
  assert.deepEqual(report.reviewCases[0].reference, { a: 'pass', b: 'critical', preferred: 'a' });
  assert.equal(report.humanAgreement[0].verdictsAgreed, 2);
});

test('нулевая доля успеха оставляет цену без оценки, бесплатная удача стоит ноль', () => {
  assert.equal(costPerSuccess(0.12, 0), null);
  assert.equal(costPerSuccess(0, 0), null);
  assert.equal(costPerSuccess(0, 1), 0);
  for (const rate of [-0.1, 1.01, NaN, Infinity])
    assert.throws(() => costPerSuccess(0.12, rate), RangeError);
  assert.throws(() => costPerSuccess(-1, 1), RangeError);
});

test('ближайший ранг обеих границ при 40 перевыборках равен 1 и 39', () => {
  const r = bootstrapDiff([false, false, false, false], [false, false, true, true], 40, 14);
  assert.deepEqual(r, { low: 0, high: 0.75, diff: 0.5 });
});
