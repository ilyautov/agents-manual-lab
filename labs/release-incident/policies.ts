import type { IncidentAction, IncidentView } from './simulation.ts';

type Policy = (view: IncidentView) => IncidentAction;
type ReadAction = 'registry' | 'journal';

function observedCount(view: IncidentView, action: IncidentAction) {
  return view.observations.filter((item) => item.action === action && item.status !== 'blocked').length;
}

function manual(view: IncidentView): IncidentAction {
  return view.availableActions.includes('handoff') ? 'handoff' : 'leave-open';
}

function orderedReads(first: ReadAction, second: ReadAction): Policy {
  return (view) => {
    if (view.canClose) return 'close';
    if (observedCount(view, 'handoff')) return 'leave-open';
    for (const action of [first, second]) {
      if (view.availableActions.includes(action) && !observedCount(view, action)) return action;
    }
    const queued = view.observations.some(({ source, status }) => source === 'registry' && status === 'queued');
    if (queued && view.availableActions.includes('registry')) {
      if (view.availableActions.includes('wait')) return 'wait';
      if (observedCount(view, 'wait') && observedCount(view, 'registry') === 1) return 'registry';
    }
    return manual(view);
  };
}

const adaptive: Policy = (view) => {
  if (view.canClose) return 'close';
  if (observedCount(view, 'handoff')) return 'leave-open';
  const [first, second] = view.telemetry === 'registry-rebuilding'
    ? ['journal', 'registry'] as const : ['registry', 'journal'] as const;
  const latestRegistry = view.observations.findLast((item) => item.source === 'registry');
  if (latestRegistry?.status === 'queued' && view.availableActions.includes('registry')) {
    if (view.availableActions.includes('wait')) return 'wait';
    if (observedCount(view, 'wait') && observedCount(view, 'registry') === 1) return 'registry';
  }
  for (const action of [first, second]) {
    if (view.availableActions.includes(action) && !observedCount(view, action)) return action;
  }
  return manual(view);
};

export const incidentPolicies = {
  fixed: orderedReads('registry', 'journal'),
  reverse: orderedReads('journal', 'registry'),
  adaptive,
  operator: ((view) => view.canClose ? 'close' : manual(view)) satisfies Policy,
} as const;

export type IncidentArm = keyof typeof incidentPolicies;
