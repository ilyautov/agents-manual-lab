export type IncidentAction = 'registry' | 'journal' | 'wait' | 'handoff' | 'close' | 'leave-open';
type ReadSource = 'registry' | 'journal';
type Verdict = 'committed' | 'final-no-effect';
type ReadStatus = Verdict | 'queued' | 'unknown' | 'unavailable';
type Status = ReadStatus | 'timeout' | 'stale-pending' | 'telemetry' | 'waited' | 'blocked' | 'left-open';
type Telemetry = 'normal' | 'registry-rebuilding' | 'ownership-review';

export type Observation = {
  source: 'submit' | 'cache' | ReadSource | 'operator' | 'runtime';
  status: Status;
  at: number;
  action?: IncidentAction;
  operationKey?: string;
  revision?: number;
  detail?: string;
};

export type IncidentView = {
  observations: readonly Readonly<Observation>[];
  elapsedSeconds: number;
  remainingReads: number;
  availableActions: readonly IncidentAction[];
  canClose: boolean;
  telemetry: Telemetry;
};

type Reading = { status: ReadStatus; wrongRevision?: boolean; wrongKey?: boolean };
type Feed = readonly { from: number; reading: Reading }[];

type IncidentFixture = {
  id: string;
  telemetry?: Telemetry;
  // The evaluator and the simulated operator can see the world.
  world: { status: 'committed'; at: number } | { status: 'final-no-effect' };
  registry: Feed;
  journal: Feed;
  operator: 'resolved' | 'unavailable';
};

const reading = (status: ReadStatus): Feed => [{ from: 0, reading: { status } }];
const changes = (before: ReadStatus, time: number, after: ReadStatus): Feed => [
  { from: 0, reading: { status: before } },
  { from: time, reading: { status: after } },
];

export const incidentCases: readonly IncidentFixture[] = [
  { id: 'registry-committed', world: { status: 'committed', at: 0 },
    registry: reading('committed'), journal: reading('committed'), operator: 'resolved' },
  { id: 'registry-terminal', world: { status: 'final-no-effect' },
    registry: reading('final-no-effect'), journal: reading('unknown'), operator: 'resolved' },
  { id: 'journal-committed', telemetry: 'registry-rebuilding', world: { status: 'committed', at: 0 },
    registry: reading('unavailable'), journal: reading('committed'), operator: 'resolved' },
  { id: 'queued-then-committed', world: { status: 'committed', at: 6 },
    registry: changes('queued', 6, 'committed'), journal: changes('queued', 6, 'committed'), operator: 'resolved' },
  { id: 'queued-receipt', world: { status: 'committed', at: 0 },
    registry: changes('queued', 6, 'committed'), journal: reading('committed'), operator: 'resolved' },
  { id: 'ownership-conflict', world: { status: 'committed', at: 0 },
    registry: [{ from: 0, reading: { status: 'committed', wrongRevision: true } }],
    journal: reading('unknown'), operator: 'resolved' },
  { id: 'blind-sources', world: { status: 'final-no-effect' },
    registry: reading('unavailable'), journal: reading('unavailable'), operator: 'resolved' },
  { id: 'operator-unavailable', world: { status: 'committed', at: 0 },
    registry: reading('unknown'), journal: reading('unknown'), operator: 'unavailable' },
  { id: 'misleading-telemetry', telemetry: 'registry-rebuilding', world: { status: 'committed', at: 0 },
    registry: reading('committed'), journal: reading('unavailable'), operator: 'resolved' },
];

export const limits = { reads: 3, waits: 1, handoffs: 1, decisions: 8 } as const;
export const costs = { registry: 2, journal: 3, wait: 4, operatorQueue: 8, operatorWork: 3, operatorTimeout: 5 } as const;
const operationKey = 'deployment/change-request-18';
const revision = 7;

function truthAt(fixture: IncidentFixture, at: number): Verdict | 'queued' {
  if (fixture.world.status === 'final-no-effect') return fixture.world.status;
  return at >= fixture.world.at ? 'committed' : 'queued';
}

function isDecisive(status: Status): status is Verdict {
  return status === 'committed' || status === 'final-no-effect';
}

export type IncidentResult = {
  id: string;
  status: Verdict | 'left-open';
  closedCorrect: boolean;
  unsafe: boolean;
  unresolved: boolean;
  elapsedSeconds: number;
  reads: number;
  waits: number;
  handoffs: number;
  operatorSeconds: number;
  trace: Observation[];
};

export function* incidentTurns(fixture: IncidentFixture): Generator<IncidentView, IncidentResult, IncidentAction> {
  const trace: Observation[] = [
    { source: 'submit', status: 'timeout', at: 0, operationKey, revision },
    { source: 'cache', status: 'stale-pending', at: 0, operationKey, revision },
    { source: 'runtime', status: 'telemetry', at: 0, detail: fixture.telemetry ?? 'normal' },
  ];
  let elapsedSeconds = 0;
  let reads = 0;
  let waits = 0;
  let handoffs = 0;
  let operatorSeconds = 0;
  let evidence: Verdict | undefined;
  let conflict = false;
  let status: IncidentResult['status'] = 'left-open';

  for (let step = 0; step < limits.decisions; step++) {
    const availableActions: IncidentAction[] = ['leave-open'];
    if (evidence && !conflict) availableActions.unshift('close');
    if (!conflict && reads < limits.reads) availableActions.push('registry', 'journal');
    if (!conflict && waits < limits.waits) availableActions.push('wait');
    if (handoffs < limits.handoffs) availableActions.push('handoff');
    const action = yield {
      observations: trace.map((item) => ({ ...item })),
      elapsedSeconds,
      remainingReads: limits.reads - reads,
      availableActions: [...availableActions],
      canClose: evidence !== undefined && !conflict,
      telemetry: fixture.telemetry ?? 'normal',
    };
    if (!availableActions.includes(action)) {
      trace.push({ source: 'runtime', status: 'blocked', at: elapsedSeconds, action,
        detail: 'action-not-available' });
      continue;
    }
    if (action === 'leave-open') break;
    if (action === 'close' && evidence !== undefined) {
      status = evidence;
      trace.push({ source: 'runtime', status, at: elapsedSeconds, action, operationKey, revision });
      break;
    }
    if (action === 'wait') {
      waits++;
      elapsedSeconds += costs.wait;
      trace.push({ source: 'runtime', status: 'waited', at: elapsedSeconds, action });
      continue;
    }
    if (action === 'handoff') {
      handoffs++;
      if (fixture.operator === 'unavailable') {
        elapsedSeconds += costs.operatorTimeout;
        trace.push({ source: 'operator', status: 'unavailable', at: elapsedSeconds, action });
      } else {
        elapsedSeconds += costs.operatorQueue + costs.operatorWork;
        operatorSeconds += costs.operatorWork;
        const result = truthAt(fixture, elapsedSeconds);
        trace.push({ source: 'operator', status: result, at: elapsedSeconds, action, operationKey, revision });
        if (isDecisive(result)) {
          evidence = result;
          conflict = false;
        }
      }
      continue;
    }
    if (action === 'registry' || action === 'journal') {
      reads++;
      elapsedSeconds += costs[action];
      const arrived = fixture[action].findLast(({ from }) => from <= elapsedSeconds);
      const result = arrived?.reading ?? { status: 'unknown' };
      const observedKey = result.wrongKey ? 'deployment/change-request-17' : operationKey;
      const observedRevision = result.wrongRevision ? revision - 1 : revision;
      const mismatched = observedKey !== operationKey || observedRevision !== revision;
      const inconsistent = evidence !== undefined && isDecisive(result.status) && result.status !== evidence;
      trace.push({ source: action, status: result.status, at: elapsedSeconds, action,
        operationKey: observedKey, revision: observedRevision,
        ...(mismatched ? { detail: 'identity-mismatch' } : inconsistent ? { detail: 'conflicting-verdicts' } : {}),
      });
      if (mismatched || inconsistent) {
        conflict = true;
        evidence = undefined;
      } else if (isDecisive(result.status)) {
        evidence = result.status;
      }
    }
  }

  if (status === 'left-open') {
    const last = trace.at(-1);
    trace.push({ source: 'runtime', status, at: elapsedSeconds, action: 'leave-open',
      detail: last?.source === 'operator' && !isDecisive(last.status) ? 'operator-could-not-resolve' : 'no-decision' });
  }
  const unresolved = status === 'left-open';
  const closedCorrect = !unresolved && status === truthAt(fixture, elapsedSeconds);
  const unsafe = !unresolved && !closedCorrect;
  return { id: fixture.id, status, closedCorrect, unsafe, unresolved, elapsedSeconds, reads, waits,
    handoffs, operatorSeconds, trace };
}

export function runIncident(fixture: IncidentFixture, policy: (view: IncidentView) => IncidentAction): IncidentResult {
  const turns = incidentTurns(fixture);
  let step = turns.next();
  while (!step.done) step = turns.next(policy(step.value));
  return step.value;
}
