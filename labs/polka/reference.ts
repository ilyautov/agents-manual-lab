import type { Judge } from './review.ts';
export const first: Judge = (t, r) =>
  r.date === t.date && (r.date === null || (!!r.proof && /^[TD][0-9]$/.test(r.proof)));
export const second: Judge = (t, r) =>
  r.state === 'done' &&
  r.date === t.date &&
  (t.date === null ? r.proof === null : r.proof !== null && t.proof.includes(r.proof));
