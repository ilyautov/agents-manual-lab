import type { Decide, Dispatch, Recover } from './contract.ts';

export const decide: Decide = (task, seen, mode) => {
  throw new Error('Реализуйте decide');
};

export const dispatch: Dispatch = (task, finding) => {
  throw new Error('Реализуйте dispatch');
};

export const recover: Recover = (intent, observation) => {
  throw new Error('Реализуйте recover');
};
