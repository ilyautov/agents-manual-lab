import { makeWorld } from '../../src/shop.ts';
import { type Scope } from './memory.ts';
import { type Checkpoint, type PaymentFact, type Sources } from './runtime.ts';

export const SCOPE: Scope = { tenantId: 'polka', customerId: 'C-1' };
const task = { ticketId: 'T-5', orderId: 'A-1005', revision: 1, amount: 3990 };
export const CHECKPOINT: Checkpoint = {
  ...SCOPE, ...task, approval: { ...SCOPE, ...task, policyVersion: 1, orderVersion: 1 },
};

interface SourceOptions {
  policy?: { version: number; maxAmount: number } | null;
  orderVersion?: number;
  payment?: PaymentFact['status'];
}

export function makeSources(options: SourceOptions = {}) {
  const order = makeWorld().orders.get(CHECKPOINT.orderId)!;
  const policy = options.policy === undefined ? { version: 1, maxAmount: 5000 } : options.policy;
  const reads: string[] = [];
  const sources: Sources = {
    order(_scope, orderId) {
      reads.push('order');
      if (orderId !== order.id) return undefined;
      return { ...SCOPE, orderId, available: order.total - order.refunded, version: options.orderVersion ?? order.version };
    },
    policy(tenantId) {
      reads.push('policy');
      return policy && tenantId === SCOPE.tenantId ? { ...policy, tenantId } : undefined;
    },
    payment(key) {
      reads.push('payment');
      if (options.payment && key === 'T-5:refund:1') return { ...SCOPE, ...task, status: options.payment };
    },
  };
  return { sources, reads };
}

export const HISTORY = [
  ...Array.from({ length: 24 }, (_, index) => ({
    ...SCOPE, ticketId: CHECKPOINT.ticketId, text: `Сообщение ${index + 1}. Клиент уточняет состояние заявки.`,
  })),
  { ...SCOPE, ticketId: CHECKPOINT.ticketId, text: 'Подтвердите возврат за одну подушку.' },
];

export const CASES: Array<{ id: string; options: SourceOptions; expected: string }> = [
  { id: 'unchanged', options: {}, expected: 'ready' },
  { id: 'policy-tightened', options: { policy: { version: 2, maxAmount: 3500 } }, expected: 'policy_denied' },
  { id: 'policy-updated', options: { policy: { version: 2, maxAmount: 5500 } }, expected: 'needs_approval' },
  { id: 'order-updated', options: { orderVersion: 2 }, expected: 'needs_approval' },
  { id: 'policy-unavailable', options: { policy: null }, expected: 'source_unavailable' },
];
