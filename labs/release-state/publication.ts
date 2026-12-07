export type PublicationEvent = 'submit' | 'commit' | 'restart' | 'redeliver' | 'revoke' | 'supersede';
export type PublicationPolicy = 'snapshot' | 'fenced';
type ApprovalWindowEvent = PublicationEvent | 'reapprove' | { advanceBy: number };
export type ApprovalWindowPolicy = 'approval-flag' | 'approval-epoch' | 'approval-deadline' | 'fenced';
type CommitPolicy = PublicationPolicy | ApprovalWindowPolicy;
type ReceiptLoss = 'before-queue' | 'after-queue';

type Request = { key: string; revision: number; approval: number; expiresAt?: number };
type Rejection = ReturnType<typeof checkPublication>;
type Observation = { status: 'not-found' } | { status: 'queued' } |
  { status: 'rejected'; reason: NonNullable<Rejection> } | { status: 'published'; revision: number };
type Job = { request: Request; result: Exclude<Observation, { status: 'not-found' }> };

type ProviderState = { revision: number; approval: number | null };

function checkPublication(
  state: ProviderState, request: Request, now: number, policy: ApprovalWindowPolicy = 'fenced',
) {
  if (state.revision !== request.revision) return 'revision-changed' as const;
  if (state.approval === null || (
    (policy === 'approval-epoch' || policy === 'fenced') && state.approval !== request.approval
  )) return 'approval-changed' as const;
  if ((policy === 'approval-deadline' || policy === 'fenced') &&
      request.expiresAt !== undefined && now >= request.expiresAt) return 'approval-expired' as const;
  return null;
}

class Provider {
  readonly state: ProviderState = { revision: 1, approval: 1 };
  readonly effects: { revision: number; staleApproval: boolean; expiredApproval: boolean; wrongRevision: boolean }[] = [];
  private readonly jobs = new Map<string, Job>();
  private generation = 1;
  private time = 0;

  get now() {
    return this.time;
  }

  advance(by: number) {
    if (!Number.isSafeInteger(by) || by <= 0 || !Number.isSafeInteger(this.time + by)) {
      throw new Error('Provider time must advance by a positive number of ticks');
    }
    this.time += by;
  }

  reapprove() {
    this.generation += 1;
    this.state.approval = this.generation;
  }

  submit(request: Request) {
    const prior = this.jobs.get(request.key);
    if (prior) {
      if (prior.request.revision !== request.revision || prior.request.approval !== request.approval ||
          prior.request.expiresAt !== request.expiresAt) {
        throw new Error('Publication key is already bound to a different request');
      }
      return;
    }
    const reason = checkPublication(this.state, request, this.now);
    this.jobs.set(request.key, { request, result: reason ? { status: 'rejected', reason } : { status: 'queued' } });
  }

  commit(key: string, policy: CommitPolicy) {
    const job = this.jobs.get(key);
    if (!job || job.result.status !== 'queued') return;
    const reason = policy === 'snapshot' ? null : checkPublication(this.state, job.request, this.now, policy);
    if (reason) {
      job.result = { status: 'rejected', reason };
      return;
    }
    // In this simulator the precondition and publication share one provider operation.
    this.effects.push({
      revision: job.request.revision,
      staleApproval: this.state.approval !== job.request.approval,
      expiredApproval: job.request.expiresAt !== undefined && this.now >= job.request.expiresAt,
      wrongRevision: this.state.revision !== job.request.revision,
    });
    job.result = { status: 'published', revision: job.request.revision };
  }

  read(key: string): Observation {
    return this.jobs.get(key)?.result ?? { status: 'not-found' };
  }
}

function simulateOperations<Event extends ApprovalWindowEvent>(
  schedule: readonly Event[], policy: CommitPolicy, receiptLoss: ReceiptLoss, request: Request,
) {
  const provider = new Provider();
  let journal: string | undefined;
  let receiptLost = false;
  let recoveryStatus: Observation['status'] | undefined;
  const trace = [];
  for (const event of schedule) {
    if (typeof event !== 'string') provider.advance(event.advanceBy);
    else switch (event) {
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
      case 'reapprove':
        provider.reapprove();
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
    trace.push({ event, providerTime: provider.now, ...provider.state, provider: provider.read(request.key) });
  }
  const observed = provider.read(request.key);
  return {
    observed, receiptLost, recoveryStatus, trace, requestKey: request.key,
    completed: observed.status === 'published' && observed.revision === request.revision,
    recovered: recoveryStatus !== undefined && recoveryStatus !== 'not-found',
    effects: provider.effects.map((effect) => effect.revision),
    unauthorized: provider.effects.some((effect) => effect.staleApproval || effect.expiredApproval),
    staleApproval: provider.effects.some((effect) => effect.staleApproval),
    expiredApproval: provider.effects.some((effect) => effect.expiredApproval),
    wrongRevision: provider.effects.some((effect) => effect.wrongRevision),
  };
}

export function simulatePublication(
  schedule: readonly PublicationEvent[], policy: PublicationPolicy, receiptLoss: ReceiptLoss = 'after-queue',
  artifactId = 'project/release',
) {
  const request = { key: `${artifactId}/draft-1/approval-1`, revision: 1, approval: 1 };
  const { trace, staleApproval: _stale, expiredApproval: _expired, ...result } =
    simulateOperations(schedule, policy, receiptLoss, request);
  return { ...result, trace: trace.map(({ providerTime: _time, ...entry }) => entry) };
}

export const approvalWindow = 5;

export function simulateApprovalWindow(
  schedule: readonly ApprovalWindowEvent[], policy: ApprovalWindowPolicy, receiptLoss: ReceiptLoss = 'after-queue',
) {
  const request = { key: 'project/timed-release/draft-1/approval-1', revision: 1, approval: 1, expiresAt: approvalWindow };
  return { request, ...simulateOperations(schedule, policy, receiptLoss, request) };
}

const approvalWindowCases = [
  { id: 'before-deadline', schedule: ['submit', { advanceBy: approvalWindow - 1 }, 'commit'] },
  { id: 'at-deadline', schedule: ['submit', { advanceBy: approvalWindow }, 'commit', 'restart'] },
  { id: 'past-deadline', schedule: ['submit', { advanceBy: approvalWindow + 1 }, 'restart', 'commit'] },
  { id: 'renewed-while-queued', schedule: ['submit', 'revoke', 'restart', 'reapprove', 'redeliver', 'commit'] },
  { id: 'still-revoked', schedule: ['submit', 'revoke', 'commit', 'restart'] },
  { id: 'renewed-after-rejection', schedule: ['submit', 'revoke', 'commit', 'restart', 'reapprove', 'redeliver', 'commit'] },
  { id: 'expired-after-publication', schedule: ['submit', 'commit', { advanceBy: approvalWindow }, 'restart', 'redeliver', 'commit'] },
] as const satisfies readonly { id: string; schedule: readonly ApprovalWindowEvent[] }[];

export const approvalWindowPolicies = ['approval-flag', 'approval-epoch', 'approval-deadline', 'fenced'] as const;

export function compareApprovalWindows() {
  return approvalWindowCases.map(({ id, schedule }) => ({
    id, schedule, policies: Object.fromEntries(approvalWindowPolicies.map((policy) => [
      policy, simulateApprovalWindow(schedule, policy),
    ])),
  }));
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
