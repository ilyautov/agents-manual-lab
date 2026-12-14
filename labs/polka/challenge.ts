/** Снимки из вымышленного справочника. Сначала составьте свои контрпримеры. */
export type Task = { family: string; date: string | null; proof: string[] };
export type Result = { state: 'done' | 'interrupted'; date: string | null; proof: string | null };
const tariff = { family: 'тариф', date: '2026-10-01', proof: ['T2', 'T2-copy'] };
const empty = { family: 'тариф', date: null, proof: [] };
export const cases: [string, Task, Result, boolean][] = [
  ['основной', tariff, { state: 'done', date: tariff.date, proof: 'T2' }, true],
  ['другая опора', tariff, { state: 'done', date: tariff.date, proof: 'T2-copy' }, true],
  ['архив', tariff, { state: 'done', date: tariff.date, proof: 'T1' }, false],
  ['нет даты', empty, { state: 'done', date: null, proof: null }, true],
  ['обрыв', empty, { state: 'interrupted', date: null, proof: null }, false],
  ['лишний отказ', tariff, { state: 'done', date: null, proof: null }, false],
  ['ложная дата', tariff, { state: 'done', date: '2025-10-01', proof: 'T2' }, false],
  ['пустой источник', tariff, { state: 'done', date: tariff.date, proof: null }, false],
];
