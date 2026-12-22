import { sameScope, type PreferenceMemory, type ReplyChannel, type Scope } from './memory.ts';

type Revision = number;
interface Task {
  ticketId: string;
  orderId: string;
  revision: Revision;
  amount: number;
}

interface Approval extends Scope, Task { policyVersion: Revision; orderVersion: Revision }

export interface Checkpoint extends Scope, Task {
  approval?: Approval;
  paymentKey?: string;
}

export interface OrderFact extends Scope { orderId: string; version: Revision; available: number }
export interface PolicyFact { tenantId: string; version: Revision; maxAmount: number }
export interface PaymentFact extends Scope, Task { status: 'pending' | 'succeeded' }

export interface Sources {
  order: (scope: Scope, orderId: string) => OrderFact | undefined;
  policy: (tenantId: string) => PolicyFact | undefined;
  payment: (key: string) => PaymentFact | undefined;
}

interface Turn extends Scope { ticketId: string; text: string }
interface Options { turns?: readonly Turn[]; memory?: PreferenceMemory; now?: number; budget?: number }
interface Context {
  task: Task;
  order: Pick<OrderFact, 'version' | 'available'>;
  policy: Pick<PolicyFact, 'version' | 'maxAmount'>;
  preference?: ReplyChannel;
  history: string[];
}

type Outcome = 'ready' | 'policy_denied' | 'needs_approval' | 'scope_denied' | 'source_unavailable' |
  'context_budget' | 'payment_pending' | 'payment_confirmed' | 'reconcile_payment';

interface ResumeResult { outcome: Outcome; context: Context | null; bytes: number; droppedTurns: number }

const size = (value: unknown) => Buffer.byteLength(JSON.stringify(value), 'utf8');

function sameTask(left: Task, right: Task): boolean {
  return left.ticketId === right.ticketId && left.orderId === right.orderId &&
    left.revision === right.revision && left.amount === right.amount;
}

function assemble(scope: Scope, checkpoint: Checkpoint, order: OrderFact, policy: PolicyFact, options: Options,
  outcome: Outcome): ResumeResult {
  const budget = options.budget ?? 1024;
  const { ticketId, orderId, revision, amount } = checkpoint;
  const context: Context = {
    task: { ticketId, orderId, revision, amount },
    order: { version: order.version, available: order.available },
    policy: { version: policy.version, maxAmount: policy.maxAmount },
    history: [],
  };
  const localTurns = (options.turns ?? []).filter((turn) => sameScope(scope, turn) && turn.ticketId === ticketId);
  let bytes = size(context);
  if (!Number.isSafeInteger(budget) || bytes > budget) {
    return { outcome: 'context_budget', context: null, bytes, droppedTurns: localTurns.length };
  }
  const preference = options.memory?.read(scope, options.now ?? Date.now());
  if (preference) {
    const withPreference = size({ ...context, preference });
    if (withPreference <= budget) {
      context.preference = preference;
      bytes = withPreference;
    }
  }
  for (let index = localTurns.length - 1; index >= 0; index--) {
    const text = localTurns[index].text;
    const additional = size(text) + Number(context.history.length > 0);
    if (bytes + additional > budget) break;
    context.history.push(text);
    bytes += additional;
  }
  context.history.reverse();
  return { outcome, context, bytes, droppedTurns: localTurns.length - context.history.length };
}

function blocked(outcome: Outcome): ResumeResult {
  return { outcome, context: null, bytes: 0, droppedTurns: 0 };
}

/** Перечитывает состояние перед решением о возврате. Денежных действий не выполняет. */
export function resumeRefund(scope: Scope, checkpoint: Checkpoint, sources: Sources, options: Options = {}): ResumeResult {
  if (!sameScope(scope, checkpoint)) return blocked('scope_denied');
  if (checkpoint.paymentKey !== undefined) {
    if (typeof checkpoint.paymentKey !== 'string' || !checkpoint.paymentKey.trim()) {
      return blocked('reconcile_payment');
    }
    try {
      const payment = sources.payment(checkpoint.paymentKey);
      if (!payment || !sameScope(scope, payment) || !sameTask(payment, checkpoint)) return blocked('reconcile_payment');
      if (payment.status === 'pending') return blocked('payment_pending');
      if (payment.status === 'succeeded') return blocked('payment_confirmed');
    } catch {
      return blocked('reconcile_payment');
    }
    return blocked('reconcile_payment');
  }

  let order: OrderFact | undefined;
  let policy: PolicyFact | undefined;
  try {
    order = sources.order(scope, checkpoint.orderId);
    policy = sources.policy(scope.tenantId);
  } catch {
    return blocked('source_unavailable');
  }
  if (!order || !policy) return blocked('source_unavailable');
  if (!sameScope(scope, order) || order.orderId !== checkpoint.orderId || policy.tenantId !== scope.tenantId) {
    return blocked('scope_denied');
  }
  if (!Number.isSafeInteger(order.version) || order.version < 1 ||
    !Number.isSafeInteger(policy.version) || policy.version < 1) return blocked('source_unavailable');
  if (!Number.isSafeInteger(order.available) || order.available < 0 ||
    !Number.isSafeInteger(policy.maxAmount) || policy.maxAmount < 0) return blocked('source_unavailable');

  const { amount, approval } = checkpoint;
  const eligible = Number.isSafeInteger(amount) && amount > 0 && amount <= Math.min(order.available, policy.maxAmount);
  const approved = approval && sameScope(scope, approval) && sameTask(approval, checkpoint) &&
    approval.orderVersion === order.version && approval.policyVersion === policy.version;
  const outcome = !eligible ? 'policy_denied' : approved ? 'ready' : 'needs_approval';
  return assemble(scope, checkpoint, order, policy, options, outcome);
}
