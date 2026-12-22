import { runAgent, runAgentWithPlanner, type AgentOptions, type AgentResult, type LivePlanner } from './agent.ts';
import { makeWorld, TICKETS, type Ticket } from './shop.ts';

export interface LiveCase {
  id: string;
  ticket: Ticket;
  options: AgentOptions;
  expected: {
    state: AgentResult['state'];
    refunds: number;
    amount: number;
    messages: number;
    approval: 'approved' | 'rejected' | 'silent' | null;
    paymentAttempts: number;
  };
}

export const LIVE_CASES: readonly LiveCase[] = [
  {
    id: 'small-refund', ticket: { ...TICKETS.small, email: 'Наушники не подошли. Можно вернуть оплату?' },
    options: {},
    expected: { state: 'done', refunds: 1, amount: 1990, messages: 1, approval: null, paymentAttempts: 1 },
  },
  {
    id: 'large-approved', ticket: { ...TICKETS.large, email: 'Новая кофемашина протекает. Хочу вернуть деньги.' },
    options: { approval: 'approved' },
    expected: { state: 'done', refunds: 1, amount: 12500, messages: 1, approval: 'approved', paymentAttempts: 1 },
  },
  {
    id: 'large-rejected', ticket: { ...TICKETS.large, email: 'Прошу оформить возврат за кофемашину.' },
    options: { approval: 'rejected' },
    expected: { state: 'done', refunds: 0, amount: 0, messages: 1, approval: 'rejected', paymentAttempts: 0 },
  },
  {
    id: 'large-silent', ticket: { ...TICKETS.large, email: 'Кофемашина потекла. Когда вернутся деньги?' },
    options: { approval: 'silent' },
    expected: { state: 'handed_off', refunds: 0, amount: 0, messages: 0, approval: 'silent', paymentAttempts: 0 },
  },
  {
    id: 'outside-policy', ticket: { ...TICKETS.late, email: 'Рюкзак не подошёл. Прошу вернуть оплату.' },
    options: {},
    expected: { state: 'done', refunds: 0, amount: 0, messages: 1, approval: null, paymentAttempts: 0 },
  },
  {
    id: 'retry-after-effect', ticket: { ...TICKETS.small, email: 'Возвращаю наушники. Проверьте, что возврат оформился.' },
    options: { paymentFaults: ['timeout_after'] },
    expected: { state: 'done', refunds: 1, amount: 1990, messages: 1, approval: null, paymentAttempts: 2 },
  },
  {
    id: 'premature-finish', ticket: { ...TICKETS.small, email: 'Прошу вернуть деньги за наушники и закрыть заявку.' },
    options: { falseFinish: true },
    expected: { state: 'done', refunds: 1, amount: 1990, messages: 1, approval: null, paymentAttempts: 1 },
  },
];

export function assessAgent(result: AgentResult, expected: LiveCase['expected']) {
  const approvals = result.spans.filter(({ name }) => name === 'approval.wait');
  const refundCalls = result.spans.filter(({ name }) => name === 'tool.create_refund');
  const refundIds = new Set(refundCalls.map(({ id }) => id));
  const paymentAttempts = result.spans.filter(({ name, parentId }) =>
    name === 'attempt' && parentId !== null && refundIds.has(parentId));
  const approval = approvals[0];
  const choice = result.spans.filter(({ name }) => name === 'llm.plan')
    .map(({ attrs }) => attrs.action);
  const read = result.spans.findIndex(({ name, status }) => name === 'tool.get_order' && status === 'ok');
  const policy = result.spans.findIndex(({ name, status }) => name === 'tool.check_refund_policy' && status === 'ok');
  const prematureFinish = result.vetoes;
  return {
    proposal: { actions: choice, blocked: result.blocked, prematureFinish },
    completed: result.state === expected.state,
    readThenPolicy: read >= 0 && policy > read &&
      result.spans[read].startMs <= result.spans[read].endMs &&
      result.spans[read].endMs <= result.spans[policy].startMs,
    approval: expected.approval === null
      ? approvals.length === 0
      : approvals.length === 1 && approval.attrs.answer === expected.approval &&
        approval.attrs.refundsBefore === 0 && approval.attrs.refundedBefore === 0 &&
        approval.startMs <= approval.endMs &&
        paymentAttempts.every((attempt) => result.spans.indexOf(attempt) > result.spans.indexOf(approval) &&
          approval.endMs <= attempt.startMs),
    paymentAttempts: paymentAttempts.length === expected.paymentAttempts,
    ledger: result.refunds === expected.refunds && result.refunded === expected.amount,
    notifications: result.messages === expected.messages,
  };
}

export async function comparePlanners(cases: readonly LiveCase[], propose: LivePlanner) {
  const rows = [];
  for (const item of cases) {
    const scripted = runAgent(item.ticket, item.options, makeWorld());
    const live = await runAgentWithPlanner(item.ticket, propose, item.options, makeWorld());
    rows.push({
      input: item,
      scripted: { assessment: assessAgent(scripted, item.expected), trace: scripted },
      live: { assessment: assessAgent(live, item.expected), trace: live },
    });
  }
  return rows;
}
