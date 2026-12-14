/** Замените учебную заглушку своей функцией. Сохраните обе попытки. */
import type { Judge } from './review.ts';
export const judge: Judge = (task, result) =>
  result.date === task.date && (result.date === null || (!!result.proof && /^[TD][0-9]$/.test(result.proof)));
