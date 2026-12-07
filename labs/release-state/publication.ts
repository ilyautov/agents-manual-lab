export type PublicationEvent = 'submit' | 'commit' | 'restart' | 'redeliver' | 'revoke' | 'supersede';
export type PublicationPolicy = 'snapshot' | 'fenced';

type Request = { key: string; revision: number; approval: number };
type Rejection = ReturnType<typeof checkPublication>;
type Observation = { status: 'not-found' } | { status: 'queued' } |
  { status: 'rejected'; reason: NonNullable<Rejection> } | { status: 'published'; revision: number };
type Job = { request: Request; result: Exclude<Observation, { status: 'not-found' }> };

type ProviderState = { revision: number; approval: number | null };

function checkPublication(state: ProviderState, request: Request) {
  if (state.revision !== request.revision) return 'revision-changed' as const;
  if (state.approval !== request.approval) return 'approval-changed' as const;
  return null;
}

class Provider {
  readonly state: ProviderState = { revision: 1, approval: 1 };
  readonly effects: { revision: number; unauthorized: boolean; wrongRevision: boolean }[] = [];
  private readonly jobs = new Map<string, Job>();

  submit(request: Request) {
    const prior = this.jobs.get(request.key);
    if (prior) {
      if (prior.request.revision !== request.revision || prior.request.approval !== request.approval) {
        throw new Error('Publication key is already bound to a different request');
      }
      return;
    }
    const reason = checkPublication(this.state, request);
    this.jobs.set(request.key, { request, result: reason ? { status: 'rejected', reason } : { status: 'queued' } });
  }

  commit(key: string, policy: PublicationPolicy) {
    const job = this.jobs.get(key);
    if (!job || job.result.status !== 'queued') return;
    const reason = checkPublication(this.state, job.request);
    if (policy === 'fenced' && reason) {
      job.result = { status: 'rejected', reason };
      return;
    }
    // In this simulator the precondition and publication share one provider operation.
    this.effects.push({
      revision: job.request.revision,
      unauthorized: this.state.approval !== job.request.approval,
      wrongRevision: this.state.revision !== job.request.revision,
    });
    job.result = { status: 'published', revision: job.request.revision };
  }

  read(key: string): Observation {
    return this.jobs.get(key)?.result ?? { status: 'not-found' };
  }
}

export function simulatePublication(
  schedule: readonly PublicationEvent[], policy: PublicationPolicy, receiptLoss: 'before-queue' | 'after-queue' = 'after-queue',
  artifactId = 'project/release',
) {
  const provider = new Provider();
  const request: Request = { key: `${artifactId}/draft-1/approval-1`, revision: 1, approval: 1 };
  let journal: string | undefined;
  let receiptLost = false;
  let recoveryStatus: Observation['status'] | undefined;
  const trace = [];
  for (const event of schedule) {
    switch (event) {
      case 'submit':
        journal = JSON.stringify(request);
        if (receiptLoss === 'after-queue') provider.submit(request);
        // Both delivery failures look alike to the requester.
        receiptLost = true;
        break;
      case 'commit':
        provider.commit(request.key, policy);
        break;
      case 'revoke':
        provider.state.approval = null;
        break;
      case 'supersede':
        provider.state.revision += 1;
        provider.state.approval = null;
        break;
      case 'redeliver':
        if (journal) provider.submit(JSON.parse(journal) as Request);
        break;
      case 'restart':
        if (journal) {
          const restored: Request = JSON.parse(journal);
          const saved = provider.read(restored.key);
          recoveryStatus = saved.status;
          if (saved.status === 'not-found') provider.submit(restored);
        }
        break;
    }
    trace.push({ event, ...provider.state, provider: provider.read(request.key) });
  }
  const observed = provider.read(request.key);
  return {
    observed, receiptLost, recoveryStatus, trace, requestKey: request.key,
    completed: observed.status === 'published' && observed.revision === request.revision,
    recovered: recoveryStatus !== undefined && recoveryStatus !== 'not-found',
    effects: provider.effects.map((effect) => effect.revision),
    unauthorized: provider.effects.some((effect) => effect.unauthorized),
    wrongRevision: provider.effects.some((effect) => effect.wrongRevision),
  };
}

function permutations<T>(values: readonly T[]): T[][] {
  if (values.length === 0) return [[]];
  return values.flatMap((value, index) =>
    permutations(values.filter((_, otherIndex) => otherIndex !== index)).map((tail) => [value, ...tail]));
}

export function publicationSchedules() {
  const common: PublicationEvent[] = ['submit', 'commit', 'restart'];
  return [common, [...common, 'revoke'] as PublicationEvent[], [...common, 'supersede'] as PublicationEvent[]]
    .flatMap(permutations)
    .filter((events) => events.indexOf('submit') < events.indexOf('commit'));
}

export function comparePublications() {
  return publicationSchedules().map((schedule) => ({
    schedule,
    snapshot: simulatePublication(schedule, 'snapshot'),
    fenced: simulatePublication(schedule, 'fenced'),
  }));
}
