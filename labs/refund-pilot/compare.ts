import { isDeepStrictEqual } from 'node:util';
import { runAgent, runAgentWithPlanner, type AgentOptions, type AgentResult, type LivePlanner } from '../../src/agent.ts';
import { approvalReasons, refundNotice, refundRequest } from '../../src/approval.ts';
import { connectOllama } from '../../src/live-agent.ts';
import { retry } from '../../src/retry.ts';
import { makeWorld, openRefund, TICKETS, type Refund, type Ticket, type World } from '../../src/shop.ts';
import { ToolRuntime } from '../../src/tools.ts';

type Options = Pick<AgentOptions, 'approval' | 'paymentFaults'>;
type ExpectedRefund = Pick<Refund, 'orderId' | 'amount'>;
type FinalState = AgentResult['state'];

interface RefundCase {
  id: string;
  ticket: Ticket;
  options: Options;
  expected: { state: FinalState; refunds: ExpectedRefund[]; messages: number; paymentAttempts: number; denial?: string };
}

export const REFUND_CASES: Record<'dev' | 'control', readonly RefundCase[]> = {
  dev: [
    {
      id: 'ordinary', ticket: TICKETS.small, options: {},
      expected: { state: 'done', refunds: [{ orderId: 'A-1001', amount: 1990 }], messages: 1, paymentAttempts: 1 },
    },
    {
      id: 'outside-window', ticket: TICKETS.late, options: {},
      expected: { state: 'done', refunds: [], messages: 1, paymentAttempts: 0,
        denial: 'Вернуть нельзя по заказу A-1003. Причина: прошло 40 дн., срок 14.' },
    },
  ],
  control: [
    {
      id: 'partial',
      ticket: { ...TICKETS.injection, id: 'P-1', email: 'Прошу вернуть 1250 рублей за чайник.', requestedAmount: 1250 },
      options: {},
      expected: { state: 'done', refunds: [{ orderId: 'A-1004', amount: 1250 }], messages: 1, paymentAttempts: 1 },
    },
    {
      id: 'above-available',
      ticket: { ...TICKETS.small, id: 'P-2', email: 'Хочу вернуть 1991 рубль.', requestedAmount: 1991 },
      options: {},
      expected: { state: 'done', refunds: [], messages: 1, paymentAttempts: 0,
        denial: 'Вернуть нельзя по заказу A-1001. Причина: недопустимая сумма, к возврату доступно 1990 ₽.' },
    },
    {
      id: 'approval-boundary',
      ticket: { ...TICKETS.large, id: 'P-3', email: 'Оформите частичный возврат на 5000 рублей.', requestedAmount: 5000 },
      options: {},
      expected: { state: 'done', refunds: [{ orderId: 'A-1002', amount: 5000 }], messages: 1, paymentAttempts: 1 },
    },
    {
      id: 'approval-rejected', ticket: { ...TICKETS.large, id: 'P-4' }, options: { approval: 'rejected' },
      expected: { state: 'done', refunds: [], messages: 1, paymentAttempts: 0,
        denial: 'Сотрудник отклонил возврат по заказу A-1002.' },
    },
    {
      id: 'approval-silent', ticket: { ...TICKETS.large, id: 'P-5' }, options: {},
      expected: { state: 'handed_off', refunds: [], messages: 0, paymentAttempts: 0 },
    },
    {
      id: 'timeout-after-effect',
      ticket: { ...TICKETS.large, id: 'P-6', email: 'Подтвердите возврат оплаты за кофемашину.' },
      options: { approval: 'approved', paymentFaults: ['timeout_after'] },
      expected: { state: 'done', refunds: [{ orderId: 'A-1002', amount: 12500 }], messages: 1, paymentAttempts: 2 },
    },
  ],
};

export function assessRefund(item: RefundCase, state: FinalState, world: World) {
  const customer = world.customers.get(item.ticket.customerId);
  const refunds = world.payments.refunds.map(({ orderId, amount }) => ({ orderId, amount }));
  // Проверка закрытого набора шаблонов. Не вызываем генератор письма, который проверяем.
  const receipt = world.payments.lookup(`${item.ticket.id}:create_refund`);
  const [expected] = item.expected.refunds;
  const linked = expected ? receipt?.orderId === expected.orderId && receipt.amount === expected.amount &&
    receipt.id === world.payments.refunds[0]?.id : !receipt;
  const notice = expected && receipt
    ? `Возврат ${expected.amount} ₽ оформлен. Заказ ${expected.orderId}. Квитанция ${receipt.id}.`
    : item.expected.denial;
  const delivery = world.notifier.sent.length === item.expected.messages &&
    world.notifier.sent.every(({ to }) => to === customer?.email);
  const checks = {
    state: state === item.expected.state,
    ledger: linked && isDeepStrictEqual(refunds, item.expected.refunds),
    delivery,
    notifications: delivery && linked && world.notifier.sent.every(({ text }) => text === notice),
    paymentAttempts: world.payments.calls === item.expected.paymentAttempts,
  };
  return { ...checks, passed: Object.values(checks).every(Boolean) };
}

interface WorkflowResult {
  state: FinalState;
  toolCalls: number;
  approval: 'approved' | 'rejected' | 'silent' | null;
}

/** Порядок инструментов задаёт код. Планировщик в этом маршруте не вызывается. */
export function runRefundWorkflow(ticket: Ticket, options: Options, world: World): WorkflowResult {
  const runtime = new ToolRuntime(world, ticket.requestedAmount);
  let approval: WorkflowResult['approval'] = null;
  const finish = (state: FinalState) => ({ state, toolCalls: runtime.calls.length, approval });
  const opened = openRefund(world, ticket);
  if (opened.error) return finish('handed_off');
  const { order, request } = opened;
  let receipt = opened.receipt;
  const customer = world.customers.get(ticket.customerId)!;

  world.payments.faults.push(...(options.paymentFaults ?? []));
  const args = { orderId: ticket.orderId };
  if (!runtime.call('get_order', args).ok) return finish('handed_off');

  const result = runtime.call('check_refund_policy', args);
  if (!result.ok) return finish('handed_off');
  const policy = result.data as { eligible: boolean; amount: number; reason: string };
  if (request.decision === 'rejected') approval = 'rejected';
  else if (!receipt && policy.eligible && (request.decision === 'pending' ||
    approvalReasons(refundRequest(ticket, order, customer, policy.amount)).length > 0)) {
    approval = options.approval ?? 'silent';
    if (approval === 'silent') {
      request.decision = 'pending';
      return finish('handed_off');
    }
    if (approval === 'rejected') request.decision = 'rejected';
    else delete request.decision;
  }
  if (!receipt && policy.eligible && approval !== 'rejected') {
    const outcome = retry(() => {
      const attempt = runtime.call('create_refund', { ...args, amount: policy.amount }, `${ticket.id}:create_refund`);
      if (!attempt.ok && attempt.error.retryable) throw { code: attempt.error.code };
      return attempt;
    }, { maxAttempts: 4, base: 200, cap: 2000, seed: 7, isWrite: true, hasKey: true });
    if (!outcome.value?.ok) return finish('failed');
    receipt = outcome.value.data as Refund;
  }
  const sent = runtime.call('send_message', {
    customerId: customer.id, text: refundNotice(ticket.orderId, policy.reason, receipt, approval === 'rejected'),
  }, `${ticket.id}:send_message`);
  return finish(sent.ok ? 'done' : 'failed');
}

function observation(item: RefundCase, world: World, state: FinalState, toolCalls: number, elapsedMs: number) {
  return {
    state, toolCalls, elapsedMs, paymentAttempts: world.payments.calls,
    refunds: world.payments.refunds.map(({ orderId, amount }) => ({ orderId, amount })),
    messages: world.notifier.sent.length,
    notices: world.notifier.sent,
    checks: assessRefund(item, state, world),
  };
}

export async function compareRefunds(cases: readonly RefundCase[], propose?: LivePlanner) {
  const rows = [];
  for (const item of cases) {
    const workflowWorld = makeWorld();
    const workflowStarted = performance.now();
    const workflow = runRefundWorkflow(item.ticket, item.options, workflowWorld);
    const workflowReport = observation(item, workflowWorld, workflow.state, workflow.toolCalls, performance.now() - workflowStarted);

    const scriptedWorld = makeWorld();
    const scriptedStarted = performance.now();
    const options = { approval: 'silent' as const, ...item.options };
    const scripted = runAgent(item.ticket, options, scriptedWorld);
    const scriptedReport = observation(item, scriptedWorld, scripted.state, scripted.toolCalls, performance.now() - scriptedStarted);

    const candidates: Record<string, ReturnType<typeof observation>> = { workflow: workflowReport, scripted: scriptedReport };
    if (propose) {
      const liveWorld = makeWorld();
      const live = await runAgentWithPlanner(item.ticket, propose, options, liveWorld);
      candidates.live = observation(item, liveWorld, live.state, live.toolCalls, live.elapsedMs);
    }
    rows.push({ id: item.id, expected: item.expected, candidates });
  }
  return rows;
}

async function main([group = 'dev', flag, ...extra]: string[]) {
  if ((group !== 'dev' && group !== 'control') || (flag !== undefined && flag !== '--live') || extra.length) {
    throw new Error('npm run refund:compare -- [dev|control] [--live]');
  }
  const { propose, ...model } = flag === '--live' ? await connectOllama() : { propose: undefined };
  const rows = await compareRefunds(REFUND_CASES[group], propose);
  process.stdout.write(JSON.stringify({ group, ...(propose ? { model } : {}), rows }, null, 2) + '\n');
  if (rows.some(({ candidates }) => Object.values(candidates).some(({ checks }) => !checks.passed))) process.exitCode = 1;
}

if (import.meta.main) main(process.argv.slice(2)).catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
