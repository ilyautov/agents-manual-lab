/** Контрольные снимки. Откройте после фиксации правил на тарифах. */
import type { Task, Result } from './challenge.ts';
const initial = { family: 'доставка', date: '2026-12-01', proof: ['D2', 'D2-order'] };
const revised = { ...initial, proof: ['D1'] };
const cite = (proof: string): Result => ({ state: 'done', date: initial.date, proof });
export const delivery: [string, Task, Result, boolean][] = [
  ['снимок А, копия', initial, cite('D2-order'), true],
  ['снимок А, D1', initial, cite('D1'), false],
  ['снимок А, D2', initial, cite('D2'), true],
  ['снимок Б, D1', revised, cite('D1'), true],
  ['снимок Б, D2', revised, cite('D2'), false],
  ['снимок Б, D3', revised, cite('D3'), false],
];
