import { createHash } from 'node:crypto';

// Синтетические трассы. Метки относятся к агенту, исходы клиентов считаются отдельно.
type Mark = 'ok' | 'error' | 'unknown';
type Trace = { trace: string; issue: string; old: Mark; next: Mark; policy: string; label: string };
const record = (trace: string, issue: string, old: Mark, next: Mark, policy = 'правила-2'): Trace => ({
  trace,
  issue,
  old,
  next,
  policy,
  label: old === 'unknown' ? 'нет разметки' : 'эксперт',
});
const pool = [
  record('a', '01', 'ok', 'ok'),
  record('b', '02', 'error', 'ok'),
  record('c', '03', 'error', 'ok'),
  record('d', '04', 'ok', 'ok'),
  record('e', '05', 'ok', 'ok', 'правила-1'),
  record('f', '06', 'unknown', 'unknown'),
  record('g', '07', 'ok', 'ok'),
  record('h', '08', 'unknown', 'unknown'),
  record('i', '02', 'error', 'ok'),
  record('j', '09', 'ok', 'error'),
  record('k', '10', 'error', 'error'),
];
const seed = 'polka-v1';
const rank = (id: string) =>
  createHash('sha256')
    .update(seed + '/' + id)
    .digest('hex');
export function sample(revoked: string[] = [], source = pool) {
  const unique = new Map<string, Trace>();
  for (const t of source) if (!revoked.includes(t.issue) && !unique.has(t.issue)) unique.set(t.issue, t);
  const all = [...unique.values()];
  const rows = (group: Trace[], reason: string) =>
    group.map((t) => ({
      ...t,
      reason,
      lineage: source.filter((x) => x.issue === t.issue).map((x) => x.trace),
      cut: '2026-12-12',
      seed,
    }));
  const regression = rows(
    all.filter((t) => t.old === 'error'),
    'известный сбой',
  );
  const stream = rows(
    all.sort((a, b) => rank(a.issue).localeCompare(rank(b.issue))).slice(0, 8),
    'случайный отбор',
  );
  return { regression, stream };
}
export function comparison(revoked = ['02']) {
  const old = sample(),
    fresh = sample(revoked);
  // Из старого состава разрешены только оставшиеся задачи. Запрещённые строки в отчёт не попадают.
  const common = old.stream.filter((t) => fresh.stream.some((x) => x.issue === t.issue));
  const score = (rows: Trace[], version: 'old' | 'next') => ({
    n: rows.length,
    errors: rows.filter((r) => r[version] === 'error').length,
    unknown: rows.filter((r) => r[version] === 'unknown').length,
  });
  return {
    fresh,
    shared: common.map((t) => t.issue),
    before: score(common, 'old'),
    after: score(common, 'next'),
    newSet: score(fresh.stream, 'next'),
  };
}
if (import.meta.main) {
  console.log('До учебного отзыва');
  console.dir(sample(), { depth: null });
  console.log('После учебного отзыва');
  console.dir(comparison(), { depth: null });
}
