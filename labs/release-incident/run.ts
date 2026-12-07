import { incidentCases, runIncident, type IncidentResult } from './simulation.ts';
import { incidentPolicies, type IncidentArm } from './policies.ts';

const names = Object.keys(incidentPolicies) as IncidentArm[];

export function compareIncident(caseId?: string) {
  const fixtures = caseId ? incidentCases.filter(({ id }) => id === caseId) : incidentCases;
  if (!fixtures.length) throw new Error(`Неизвестный инцидент: ${caseId}`);
  return Object.fromEntries(names.map((name) => [
    name, fixtures.map((fixture) => runIncident(fixture, incidentPolicies[name])),
  ])) as Record<IncidentArm, IncidentResult[]>;
}

function summary(rows: readonly IncidentResult[]) {
  const closed = rows.filter(({ closedCorrect }) => closedCorrect);
  return {
    closed: closed.length,
    unsafe: rows.filter(({ unsafe }) => unsafe).length,
    unresolved: rows.filter(({ unresolved }) => unresolved).length,
    elapsedSeconds: rows.reduce((sum, row) => sum + row.elapsedSeconds, 0),
    verifiedSeconds: closed.reduce((sum, row) => sum + row.elapsedSeconds, 0),
    reads: rows.reduce((sum, row) => sum + row.reads, 0),
    waits: rows.reduce((sum, row) => sum + row.waits, 0),
    handoffs: rows.reduce((sum, row) => sum + row.handoffs, 0),
    operatorSeconds: rows.reduce((sum, row) => sum + row.operatorSeconds, 0),
  };
}

const exampleIds = {
  direct: 'registry-committed',
  alternate: 'journal-committed',
  waiting: 'queued-then-committed',
  fixedWins: 'queued-receipt',
  conflict: 'ownership-conflict',
  blind: 'blind-sources',
  open: 'operator-unavailable',
  badHint: 'misleading-telemetry',
} as const;

function shortTrace({ trace }: IncidentResult): string {
  return trace.filter(({ action }) => action).map(({ at, action, status, detail }) =>
    `${at} ${action}:${status}${detail === 'identity-mismatch' ? '*' : ''}`).join(' → ');
}

export function incidentNumbers() {
  const results = compareIncident();
  const examples = Object.fromEntries(Object.entries(exampleIds).map(([display, id]) => [
    display, Object.fromEntries(names.map((name) => {
      const result = results[name].find((row) => row.id === id)!;
      return [name, { trace: shortTrace(result), seconds: result.elapsedSeconds, reads: result.reads,
        handoffs: result.handoffs, status: result.status }];
    })),
  ]));
  const pairs = results.fixed.flatMap((fixed, i) => {
    const adaptive = results.adaptive[i];
    return fixed.closedCorrect && adaptive.closedCorrect ? [{ fixed, adaptive }] : [];
  });
  const pending = results.fixed.find(({ id }) => id === exampleIds.waiting)!;
  const fresh = results.fixed.find(({ id }) => id === exampleIds.fixedWins)!;
  const wait = results.adaptive.find(({ id }) => id === exampleIds.waiting)!;
  const decisionAtSeconds = pending.trace.find(({ source }) => source === 'registry')!.at;
  const pendingJournalSeconds = pending.elapsedSeconds - decisionAtSeconds;
  const freshJournalSeconds = fresh.elapsedSeconds - decisionAtSeconds;
  const waitSeconds = wait.elapsedSeconds - decisionAtSeconds;
  const breakEvenPercent = 100 * (pendingJournalSeconds - waitSeconds) / (pendingJournalSeconds - freshJournalSeconds);
  return {
    cases: incidentCases.length, fixed: summary(results.fixed), reverse: summary(results.reverse),
    adaptive: summary(results.adaptive), operator: summary(results.operator), examples,
    queueChoice: { decisionAtSeconds, freshJournalSeconds, pendingJournalSeconds, waitSeconds, breakEvenPercent },
    paired: {
      cases: pairs.length,
      fixedFaster: pairs.filter(({ fixed, adaptive }) => fixed.elapsedSeconds < adaptive.elapsedSeconds).length,
      adaptiveFaster: pairs.filter(({ fixed, adaptive }) => adaptive.elapsedSeconds < fixed.elapsedSeconds).length,
      ties: pairs.filter(({ fixed, adaptive }) => adaptive.elapsedSeconds === fixed.elapsedSeconds).length,
    },
  };
}

if (import.meta.main) {
  const [flag, caseId, ...rest] = process.argv.slice(2);
  if (flag && (flag !== '--case' || !caseId || rest.length)) {
    throw new Error('node labs/release-incident/run.ts [--case ID]');
  }
  console.log(JSON.stringify({ ...(caseId ? {} : { numbers: incidentNumbers() }), runs: compareIncident(caseId) }, null, 2));
}
