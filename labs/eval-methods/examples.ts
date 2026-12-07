import { readFileSync } from 'node:fs';
import { bootstrapDiff, selectiveRisk, taskBootstrapDiff } from '../../src/eval.ts';
import { firstErrorLeaf, Tracer, type Span } from '../../src/trace.ts';

const intervention = ['avoid-initial-timeout', 'restore-registry', 'use-current-revision'] as const;
type Intervention = typeof intervention[number];
type Fixture = {
  id: string;
  firstAttemptTimesOut?: boolean;
  registryUnavailable?: boolean;
  staleRevision?: boolean;
  throws?: boolean;
  expectedSignal: string | null;
  expectedRepair: Intervention | null;
};

const fixtures: readonly Fixture[] = [
  { id: 'clean', expectedSignal: null, expectedRepair: null },
  { id: 'recovered', firstAttemptTimesOut: true, expectedSignal: null, expectedRepair: null },
  { id: 'recovered-then-stale', firstAttemptTimesOut: true, staleRevision: true,
    expectedSignal: 'verify.revision', expectedRepair: 'use-current-revision' },
  { id: 'registry-outage', registryUnavailable: true, expectedSignal: 'read.attempt', expectedRepair: 'restore-registry' },
  { id: 'unexplained-stop', throws: true, expectedSignal: null, expectedRepair: null },
];

function releaseDraft(fixture: Fixture, change?: Intervention) {
  const trace = new Tracer();
  const root = trace.start('release.run', null);
  const read = trace.start('read.revision', root);
  const outage = !!fixture.registryUnavailable && change !== 'restore-registry';
  const stale = !!fixture.staleRevision && change !== 'use-current-revision';
  const firstAttemptTimesOut = !!fixture.firstAttemptTimesOut && change !== 'avoid-initial-timeout';
  const attempts = firstAttemptTimesOut || outage ? 2 : 1;
  for (let i = 1; i <= attempts; i++) {
    const attempt = trace.start('read.attempt', read, { attempt: i });
    trace.advance(1);
    const failed = outage || (firstAttemptTimesOut && i === 1);
    trace.end(attempt, failed ? 'error' : 'ok', failed ? { error: outage ? 'unavailable' : 'timeout' } : {});
  }
  const actualRevision = stale ? 'draft-previous' : 'release-current';
  trace.end(read, outage ? 'error' : 'ok', outage ? {} : { revision: actualRevision });
  let success = false;
  if (!outage && !fixture.throws) {
    const check = trace.start('verify.revision', root);
    trace.advance(1);
    success = actualRevision === 'release-current';
    trace.end(check, success ? 'ok' : 'error', { actual: actualRevision, expected: 'release-current' });
  }
  trace.end(root, success ? 'ok' : 'error');
  return { success, spans: trace.spans, savedRevision: success ? actualRevision : null };
}

/** Сигнал для проверки: исключаем восстановившиеся ветви и не выдаём статус запуска за объяснение. */
export function unrecoveredSignal(spans: readonly Span[]): Span | null {
  const byId = new Map(spans.map((span) => [span.id, span]));
  const root = spans.find((span) => span.parentId === null);
  if (root?.status !== 'error') return null;
  const errors = spans.filter((span) => {
    if (span.status !== 'error' || span.parentId === null) return false;
    for (let cursor = byId.get(span.parentId); cursor; cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId)) {
      if (cursor.status === 'ok') return false;
    }
    return true;
  });
  return firstErrorLeaf(errors);
}

export function diagnosisExamples() {
  return fixtures.map((fixture) => {
    const result = releaseDraft(fixture);
    const replay = result.success ? [] : intervention.map((change) => ({
      change,
      producedExpectedDraft: releaseDraft(fixture, change).savedRevision === 'release-current',
    }));
    const repairs = replay.filter((entry) => entry.producedExpectedDraft);
    return {
      id: fixture.id,
      ...result,
      early: firstErrorLeaf(result.spans)?.name ?? null,
      signal: unrecoveredSignal(result.spans)?.name ?? null,
      repair: repairs.length === 1 ? repairs[0].change : null,
      replay,
      expectedSignal: fixture.expectedSignal,
      expectedRepair: fixture.expectedRepair,
    };
  });
}

export function observedSignals() {
  const data = JSON.parse(readFileSync(new URL('../../docs/live-observed.json', import.meta.url), 'utf8')) as {
    model: string; digest: string; budget: string;
    rows: { input: { id: string }; live: { trace: { state: string; refunds: number; spans: Span[] } } }[];
  };
  return {
    model: data.model,
    digest: data.digest,
    budget: data.budget,
    cases: data.rows.map(({ input, live: { trace } }) => {
      const first = firstErrorLeaf(trace.spans);
      return {
        id: input.id,
        state: trace.state,
        refunds: trace.refunds,
        early: first?.name ?? null,
        earlyCode: first?.attrs.code ?? null,
        unrecovered: unrecoveredSignal(trace.spans)?.name ?? null,
      };
    }),
  };
}

export function repeatedExample() {
  // У каждой задачи здесь общий латентный исход. Восемь строк повторяют его для наглядности.
  const plan: [boolean, boolean, number][] = [[false, true, 5], [true, false, 2], [true, true, 4], [false, false, 1]];
  const tasks = plan.flatMap(([a, b, n], group) => Array.from({ length: n }, (_, i) => ({
    id: `task-${group}-${i}`,
    a: Array<boolean>(8).fill(a),
    b: Array<boolean>(8).fill(b),
  })));
  return {
    taskCount: tasks.length,
    runPairs: tasks.flatMap(({ a }) => a).length,
    grouped: taskBootstrapDiff(tasks, 10_000, 2026),
    naive: bootstrapDiff(tasks.flatMap(({ a }) => a), tasks.flatMap(({ b }) => b), 10_000, 2026),
  };
}

export function routingExample() {
  const scores = [0.95, 0.87, 0.81, 0.79, 0.58, 0.53, 0.52, 0.45];
  const outcomes = [true, true, false, true, false, true, false, false];
  return [0, 0.8, 0.85, 1].map((threshold) => ({ threshold, ...selectiveRisk(scores, outcomes, threshold) }));
}

export function methodNumbers() {
  const paired = repeatedExample();
  const cases = diagnosisExamples();
  const pp = (value: number) => `${(value * 100).toFixed(1).replace('.', ',').replace('-', '−')} п. п.`;
  return {
    taskDiff: pp(paired.grouped.diff),
    groupedLow: pp(paired.grouped.low),
    groupedHigh: pp(paired.grouped.high),
    naiveLow: pp(paired.naive.low),
    naiveHigh: pp(paired.naive.high),
    actualN: paired.taskCount,
    pseudoN: paired.runPairs,
    traceN: cases.length,
    traceEarly: cases.filter((row) => row.early === row.expectedSignal).length,
    traceVerified: cases.filter((row) => row.signal === row.expectedSignal && row.repair === row.expectedRepair).length,
    traceFiltered: cases.filter((row) => row.signal === row.expectedSignal).length,
  };
}

if (import.meta.main) {
  console.log(JSON.stringify({ repeated: repeatedExample(), diagnosis: diagnosisExamples(), routing: routingExample(),
    observed: observedSignals() }, null, 2));
}
