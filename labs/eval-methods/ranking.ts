/** «Какую сортировку оставить?» В томе III те же поля в labs/library/repeat.json. */
import { readFileSync } from 'node:fs';
import { bootstrapDiff, mcnemarExact, pairedTable } from '../../src/eval.ts';

export type Rank = { id: number; bm: number; random: number; hard: number };
export function rankings(source: URL | string = new URL('ranks.json', import.meta.url)): Rank[] {
  const { rows } = JSON.parse(readFileSync(source, 'utf8'));
  if (!Array.isArray(rows) || rows.length !== 480 ||
      !rows.every(r => r && Number.isSafeInteger(r.id) &&
        [r.bm, r.random, r.hard].every(rank => Number.isInteger(rank) && rank >= 0 && rank <= 20)) ||
      new Set(rows.map(r => r.id)).size !== rows.length)
    throw new Error('Нужны 480 разных вопросов и три позиции от 0 до 20');
  return rows;
}
export function rankingComparison(rows: Rank[], column: 'random' | 'hard') {
  const pairs = rows.map(r => ({ id: r.id, a: r.bm === 1, b: r[column] === 1 }));
  const counts = pairedTable(pairs);
  const changed = counts.aOnly + counts.bOnly;
  const p = mcnemarExact(counts.aOnly, counts.bOnly);
  const diff = (counts.bOnly - counts.aOnly) / pairs.length;
  return {
    n: pairs.length, ...counts, changed, p, diff,
    before: counts.both + counts.aOnly, after: counts.both + counts.bOnly,
    loss: pairs.find(row => row.a && !row.b)?.id, gain: pairs.find(row => !row.a && row.b)?.id,
  };
}
export function rankingNumbers() {
  const random = rankingComparison(rankings(), 'random');
  return { ...random, p: random.p.toFixed(5).replace('.', ','),
    diff: (random.diff * 100).toFixed(2).replace('-', '−').replace('.', ',') };
}
if (import.meta.main) {
  const rows = rankings(process.argv[2]);
  for (const column of ['random', 'hard'] as const) {
    console.log(column, rankingComparison(rows, column));
    for (const seed of [31, 42, 99]) {
      const r = bootstrapDiff(rows.map(r => r.bm === 1), rows.map(r => r[column] === 1), 2000, seed);
      console.log('Парная перевыборка, старт', seed, r);
    }
  }
}
