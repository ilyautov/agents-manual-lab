import test from 'node:test';
import assert from 'node:assert/strict';
import { archive, validate } from '../labs/generations/data.ts';
import { tickets, probes, intakePrompts } from '../labs/generations/inputs.ts';
import { allPrompts, alwaysAsk, play, rule, rate, score } from '../labs/generations/replay.ts';
import { compare, generationNumbers, intake } from '../labs/generations/run.ts';
import { collect } from '../labs/generations/record.ts';

test('Поколения. Пересчёт отдельных шагов и полных исходов совпадает с исходным опытом', () => {
  const numbers = generationNumbers();
  assert.deepEqual([numbers.count, numbers.steps, numbers.recorded], [17, 18, 306]);
  const snapshot = Object.fromEntries(Object.entries(numbers.all)
    .map(([k, r]) => [k, [r.matching, r.solved, r.deadlines]]));
  assert.deepEqual(snapshot, {
    q2_05: [2, '', 0], q2_15: [5, 'f', 0], q25_05: [2, 'de', 0], q25_15: [3, 'e', 0],
    q25_3: [3, '', 0], q25_7: [8, 'f', 0], q3_06: [4, '', 0], q3_06q8: [0, '', 0],
    q3_17: [2, 'e', 0], q3_4: [0, '', 0], q3i_4: [3, '', 0], q35_08: [3, '', 0],
    q35_2: [9, '', 0], q35_4: [6, '', 0], g3_1: [1, '', 0], g3_4: [6, '', 0], g3_27: [12, 'ef', 0],
  });
});

test('Правило проходит исходные дела. Уточнение без поиска тоже зачтено для d', () => {
  const r = rate(tickets, rule);
  assert.deepEqual([r.solved, r.deadlines, r.reads, r.units, r.uses], ['abcdefgh', 3, 17, 25, 0]);
  assert.deepEqual(r.details[2].trace.map(x => x.action), ['zone', 'alias', 'zone', 'tariff', 'hours']);
  assert.deepEqual(r.details[3].trace.map(x => x.action), ['zone', 'alias']);
  assert.equal(rate(tickets, alwaysAsk).solved, 'de');
  assert.equal(play(tickets[3], alwaysAsk).trace.length, 0);
  assert.equal(rate(probes, rule).solved, 'l');
});

test('Один и тот же первый ответ Qwen3.5 2B раскрывает разные состояния справочника', () => {
  const session = archive.find(r => r.name === 'q35_2')!;
  const full = score(session, 'all', tickets);
  const cut = score(session, 'cut', tickets);
  assert.deepEqual([full.calls, full.uses, full.distinct], [18, 14, 10]);
  assert.deepEqual(full.details.map(r => r.result),
    ['unproven', 'invalid', 'repeat', 'repeat', 'invalid', 'ask', 'unproven', 'unproven']);
  assert.deepEqual([cut.calls, cut.uses, cut.distinct, cut.solved, cut.deadlines], [6, 8, 6, 'abcdgh', 3]);
  assert.deepEqual([0, 6, 7].map(i => cut.details[i].decisions[0].row?.id), ['step-1', 'step-1', 'step-1']);
  assert.deepEqual([0, 6, 7].map(i => cut.details[i].sources), [['D1', 'M1', 'B'], ['D1'], ['D1', 'M1', 'M3']]);
  assert.equal(generationNumbers().cut.q25_7.correct, 1);
});

test('Правильное число без полной цепочки или вопреки просьбе о переводе отклоняется', () => {
  const short = { ...tickets[0], sources: ['D1', 'B'] };
  assert.equal(play(short, rule).correct, false);
  assert.equal(play(tickets[0], () => ({ action: 'finish' })).result, 'unproven');
  const k = play(probes[2], rule);
  assert.deepEqual([k.expected, k.result, k.correct, k.sources], ['handoff', '12', false, ['D2', 'M2', 'A']]);
});

test('Сокращённая роль. Одинаковые основные вопросы, отдельные переформулировки и отсутствие второго перевода', () => {
  const r = generationNumbers();
  assert.deepEqual([r.tasks, r.probes, r.primary, r.total, r.limit], [8, 4, 6, 40, 256]);
  assert.deepEqual(Object.values(r.first).map(x => x.solved), ['d', 'abcdfgh', 'abcdefgh', '']);
  assert.deepEqual(Object.values(r.probe).map(x => x.solved), ['ikl', 'ijl', 'ijl', '']);
  const j = score(intake[2], 'probe', probes).details[1];
  assert.deepEqual(j.decisions.map(d => d.action), ['zone', 'tariff', 'hours', 'finish']);
  assert.equal(j.decisions.filter(d => d.row).length, 1);
  assert.deepEqual([r.first.q25_7.reads, r.first.q25_7.units], [17, 25]);
});

test('Цена записи включает отклонённые ответы, но исключает повторы при проигрывании', () => {
  const r = generationNumbers();
  assert.deepEqual(Object.values(r.firstTotals).map(x => x.ms), [680, 940, 1706, 34865]);
  assert.deepEqual(r.seven, { calls: 10, limited: 0, input: 1660, output: 22, ms: 1706 });
  assert.deepEqual([r.thinking.limited, r.rejected, r.thinking.output], [8, 2, 2429]);
  assert.equal(intake[3].rows.filter(q => q.rejectedHash).length, 2);
  assert.ok(intake[3].rows.every(q => q.text === ''));
});

test('Нельзя склеить разные инструкции, подменить сборку, повторить строку или выдать обрыв за команду', () => {
  assert.throws(() => validate(intake[0], allPrompts));
  assert.throws(() => compare([{ ...intake[0], digest: intake[1].digest }], 'first'));
  const broken = structuredClone(intake[0]);
  broken.rows[1].id = broken.rows[0].id;
  assert.throws(() => validate(broken, intakePrompts));
  const partial = structuredClone(intake[3]);
  partial.rows[1].text = 'zone';
  assert.throws(() => validate(partial, intakePrompts));
});

test('Сбор с удалённым тегом прерывается до обращения к модели', async () => {
  const called: string[] = [];
  const local = async (path: string) => {
    called.push(path);
    return { models: [{ name: intake[0].model, digest: intake[0].digest, remote_model: 'external' }] };
  };
  await assert.rejects(collect(intake[0].name, intakePrompts, local), /локальная сборка/);
  assert.deepEqual(called, ['tags']);
});

test('общий журнал II и III. Ужесточение приёмки меняет только один из 136 исходов', () => {
  const summary = generationNumbers();
  assert.deepEqual([summary.trials, summary.original, summary.strict], [136, 8, 7]);
  const changed = compare(archive, 'all').flatMap(r =>
    r.details.filter(row => row.original !== row.strict).map(row => [r.name, row.id]));
  assert.deepEqual(changed, [['q25_05', 'd']]);
  const second = { ...tickets[3], id: 'other', desk: 'Другая стойка' };
  assert.equal(play(second, alwaysAsk).strict, false);
  assert.equal(play(second, rule).strict, true);
  assert.equal(play(tickets[4], alwaysAsk).strict, true);
});

test('переход из тома I в III. Потерянное e и исчерпание лимита на a', () => {
  const [old, newer, limited] = ['q3_17', 'q35_2', 'q3_4'].map(name =>
    score(archive.find(s => s.name === name)!, 'all', tickets));
  assert.deepEqual([old.details[4].strict, newer.details[4].strict], [true, false]);
  const first = limited.details[0].decisions[0];
  assert.deepEqual([first.action, first.row?.finish, first.row?.output], ['limit', 'length', 256]);
});
