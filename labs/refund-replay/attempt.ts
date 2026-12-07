import { runOnce } from '../../src/journal.ts';
import type { Entry } from '../../src/journal.ts';
import type { World } from '../../src/shop.ts';

export function runAttempt(world: World, journal: Entry[], crashes: Set<string>, closed: { value: boolean }): void {
  runOnce(world, journal, crashes, false, closed);
}
