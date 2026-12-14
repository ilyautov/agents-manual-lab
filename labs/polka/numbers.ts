import { shiftNumbers } from './shifts.ts';
import { snapshot } from './outcomes.ts';
import { comparison } from './sample.ts';
import { evaluate, first, second } from './review.ts';
import { acceptance } from './accept.ts';
import { patchA, patchB } from './patches.ts';

export function polkaNumbers() {
  const a = snapshot(24),
    b = snapshot(96);
  const s = comparison();
  const v1 = evaluate(first, 'тариф'),
    v2 = evaluate(second, 'доставка');
  const count = (list: string[]) => list.length;
  return {
    shifts: shiftNumbers(),
    n: a.n,
    hour: b.hour,
    selfIds: b.self.join(', '),
    aloneA: count(a.alone),
    aloneB: count(b.alone),
    solvedA: count(a.solved),
    solvedB: count(b.solved),
    unknownA: count(a.unknown),
    unknownB: count(b.unknown),
    selfA: count(a.self),
    selfB: count(b.self),
    repeats: count(b.repeats!),
    unassisted: ((100 * a.alone.length) / a.n).toLocaleString('ru-RU') + '%',
    pass: v1.wrongPass,
    fail: v1.wrongFail,
    newErrors: v2.wrongFail + v2.wrongPass,
    common: s.before.n,
    was: s.before.errors,
    now: s.after.errors,
    unknown: s.after.unknown,
    changed: s.newSet.errors,
    size: s.newSet.n,
    entriesA: acceptance(patchA).registry.length,
    entriesB: acceptance(patchB).registry.length,
  };
}
