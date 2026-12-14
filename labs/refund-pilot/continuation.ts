/** Развилка после передачи. Общий реестр живёт в памяти между вызовами runAgent. */
import { DEFAULT_LIMITS, runAgent, TOOL_MS } from '../../src/agent.ts';
import { HANDOFF_RESERVE } from '../../src/budget.ts';
import { makeWorld } from '../../src/shop.ts';
import { REFUND_CASES, assessRefund } from './compare.ts';

const ordinary = REFUND_CASES.dev[0];
const { ticket } = ordinary;
const key = `${ticket.id}:create_refund`;

export function continueRefund(ms: number) {
  const world = makeWorld();
  const first = runAgent(ticket, { limits: { ...DEFAULT_LIMITS, ms } }, world);
  const before = {
    limit: ms, used: first.budgetMs, state: first.state, paymentAttempts: world.payments.calls,
    key, receipt: world.payments.lookup(key) ?? null, messages: first.messages,
    handoff: first.spans.find((s) => s.name === 'handoff')?.attrs,
  };
  const second = runAgent(ticket, {}, world);
  const after = {
    state: second.state, paymentAttempts: world.payments.calls, receipts: world.payments.refunds,
    reconciled: second.spans.find((s) => s.name === 'refund.reconciled')?.attrs ?? null,
    notices: world.notifier.sent, checks: assessRefund(ordinary, second.state, world),
  };
  return { before, after };
}

/** Отрицательный контроль. Подменяем только текст после успешного прогона. */
function wrongNotice() {
  const world = makeWorld();
  runAgent(ticket, { limits: { ...DEFAULT_LIMITS, ms: 6000 } }, world);
  const second = runAgent(ticket, {}, world);
  const message = world.notifier.sent[0];
  message.text = 'Вернуть нельзя: недопустимая сумма, к возврату доступно 0 ₽.';
  return { receipt: world.payments.lookup(key), message, checks: assessRefund(ordinary, second.state, world) };
}

export function continuationDemo() {
  return { short: continueRefund(5700), exact: continueRefund(6000), negative: wrongNotice() };
}

export function continuationNumbers() {
  const { short, exact, negative } = continuationDemo();
  return {
    shortLimit: short.before.limit, shortUsed: short.before.used,
    exactLimit: exact.before.limit, exactUsed: exact.before.used,
    amount: exact.before.receipt!.amount, toolMs: TOOL_MS, reserveMs: HANDOFF_RESERVE.ms,
    badAccepted: String(negative.checks.passed), goodAccepted: String(exact.after.checks.passed),
  };
}

if (import.meta.main) {
  const report = continuationDemo();
  console.log(JSON.stringify(report, null, 2));
  if (!report.short.after.checks.passed || !report.exact.after.checks.passed || report.negative.checks.passed) {
    process.exitCode = 1;
  }
}
