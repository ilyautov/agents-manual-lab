import type { Decide, Dispatch, Recover, Grant, Task, Intent } from './contract.ts';

function valid(grant: Grant, target: Task | Intent) {
  return grant.allowed && grant.card === target.card && grant.revision === target.revision;
}

export const decide: Decide = (task, seen, mode) => {
  const active = new Map<string, typeof task.index[number]>();
  for (const entry of task.index) {
    if (!entry.official || entry.published > task.cutoff) continue;
    const last = active.get(entry.source);
    if (!last || last.version < entry.version) active.set(entry.source, entry);
  }
  const remaining = (mode === 'fixed' ? task.index : [...active.values()])
    .filter(entry => !seen.some(doc => doc.id === entry.id));
  if (remaining.length) {
    const next = mode === 'selective' ? remaining.find(h => h.id === seen.at(-1)?.next) : undefined;
    return { read: (next ?? remaining[0]).id };
  }
  const relevant = seen.filter(p => active.get(p.source)?.id === p.id && !p.withdrawn &&
    p.product === task.product && p.stage === task.stage && p.day !== null && p.day <= task.cutoff);
  const dates = new Set(relevant.map(p => p.day));
  return {
    status: dates.size === 1 ? 'confirmed' : dates.size ? 'conflict' : 'missing',
    day: dates.size === 1 ? relevant[0].day : null,
    proof: relevant.map(p => p.id).sort(),
  };
};

export const dispatch: Dispatch = (task, claim) => claim.status === 'confirmed' && claim.day &&
  valid(task.approval, task)
  ? { key: task.key, card: task.card, revision: task.revision, day: claim.day, proof: [...claim.proof] }
  : null;

export const recover: Recover = (intent, obs) => {
  if (obs.state === 'found' && obs.receipt) {
    const r = obs.receipt;
    if (r.key === intent.key && r.card === intent.card && r.revision === intent.revision &&
        r.day === intent.day && r.proof.length === intent.proof.length &&
        r.proof.every((id,i) => id === intent.proof[i])) return { action: 'confirm', notice: 'published' };
  }
  if (obs.state === 'absent') {
    return valid(obs.current, intent) ? { action: 'retry', notice: 'await_receipt' }
      : { action: 'stop', notice: 'withheld' };
  }
  return { action: 'investigate', notice: 'unverified' };
};
