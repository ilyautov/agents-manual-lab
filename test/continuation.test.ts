import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_LIMITS, runAgent, runAgentWithPlanner, TOOL_MS } from '../src/agent.ts';
import { HANDOFF_RESERVE, runUnderBudget } from '../src/budget.ts';
import { crashMatrix, runToCompletion } from '../src/journal.ts';
import { fullJitter } from '../src/retry.ts';
import { makeWorld, TICKETS } from '../src/shop.ts';
import { mulberry32 } from '../src/util.ts';
import { assessRefund, REFUND_CASES, runRefundWorkflow } from '../labs/refund-pilot/compare.ts';
import { continuationDemo, continuationNumbers } from '../labs/refund-pilot/continuation.ts';
import { resumeApproval } from '../labs/refund-pilot/recovery.ts';

const limits = (ms: number) => ({ ...DEFAULT_LIMITS, ms });
const ordinary = REFUND_CASES.dev[0];

test('в матрице без ключей один сценарий попадает в обе колонки с дублями', () => {
  const pair = runToCompletion(['create_refund:after_effect', 'notify_customer:after_effect'], false);
  assert.deepEqual([pair.refunds, pair.messages], [2, 2]);
  const matrix = crashMatrix(false);
  assert.equal(matrix.exact, 91);
  assert.equal(matrix.scenarios - matrix.doubleRefund - matrix.doubleMessage + 1, matrix.exact);
});

test('первая попытка требует времени на сам инструмент и на передачу', () => {
  for (const [ms, used, paid] of [[5699, 4500, 0], [5700, 5700, 0], [5999, 5700, 0], [6000, 6000, 1]]) {
    const world = makeWorld();
    const run = runAgent(TICKETS.small, { limits: limits(ms) }, world);
    assert.equal(run.state, 'handed_off');
    assert.equal(run.budgetMs, used);
    assert.equal(run.agentMs, run.budgetMs);
    assert.equal(world.payments.calls, paid);
    assert.equal(run.messages, 0);
    assert.equal(run.spans.find((s) => s.name === 'handoff')?.attrs.limit, 'ms');
  }
});

test('пауза оплачивается только вместе с повтором, включая точную границу', () => {
  const [pause] = fullJitter(1, 200, 2000, mulberry32(7));
  const exact = 6000 + pause + TOOL_MS;
  for (const ms of [6000, exact - 1, exact]) {
    const world = makeWorld();
    const run = runAgent(TICKETS.small, { limits: limits(ms), paymentFaults: ['unavailable'] }, world);
    assert.equal(run.budgetMs, ms < exact ? 6000 : exact);
    assert.equal(world.payments.calls, ms < exact ? 1 : 2);
    assert.equal(run.refunds, ms < exact ? 0 : 1);
    assert.equal(run.toolCalls, run.spans.filter((s) => s.name === 'attempt').length);
    assert.equal(run.state, 'handed_off');
  }
});

test('при нехватке даже на резерв нет фиктивного расхода на модель', () => {
  for (const amount of [limits(0), limits(HANDOFF_RESERVE.ms - 1), { ...DEFAULT_LIMITS, cost: 0 },
    { ...DEFAULT_LIMITS, steps: 0 }, { ...DEFAULT_LIMITS, tokens: 0 }]) {
    const run = runAgent(TICKETS.small, { limits: amount });
    assert.deepEqual([run.state, run.steps, run.toolCalls, run.budgetMs, run.cost], ['handed_off', 0, 0, 0, 0]);
    assert.equal(run.spans.find((s) => s.name === 'handoff')?.attrs.reserved, false);
    assert.equal(runUnderBudget(amount, 5).used.steps, 0);
  }
});

test('серия отказов и перепланирование не расходуют больше начального лимита времени', () => {
  for (let ms = 0; ms <= 32000; ms += 97) {
    const run = runAgent(TICKETS.small, { limits: limits(ms), paymentFaults: Array(40).fill('unavailable') });
    assert.ok(run.budgetMs <= ms, `${run.budgetMs} > ${ms}`);
    assert.equal(run.budgetMs, run.wallMs);
  }
});

test('одна и та же передача по бюджету может оставить заявку с деньгами или без', () => {
  const { short, exact, negative } = continuationDemo();
  assert.equal(short.before.receipt, null);
  assert.equal(short.after.reconciled, null);
  assert.ok(short.after.checks.passed);
  assert.equal(exact.before.receipt?.id, 'R-1');
  assert.equal(exact.after.reconciled?.receipt, 'R-1');
  assert.equal(exact.after.paymentAttempts, 1);
  assert.ok(exact.after.checks.passed);
  assert.deepEqual(negative.checks, {
    state: true, ledger: true, delivery: true, notifications: false, paymentAttempts: true, passed: false,
  });
  assert.deepEqual(continuationNumbers(), {
    shortLimit: 5700, shortUsed: 5700, exactLimit: 6000, exactUsed: 6000, amount: 1990,
    toolMs: 300, reserveMs: 1500, badAccepted: 'false', goodAccepted: 'true',
  });
});

test('неизвестный исход после таймаута сверяют по ключу до нового вызова', () => {
  const world = makeWorld();
  const first = runAgent(ordinary.ticket, { limits: limits(6000), paymentFaults: ['timeout_after'] }, world);
  assert.equal(first.state, 'handed_off');
  assert.equal(world.notifier.sent.length, 0);
  assert.equal(world.payments.lookup('T-1:create_refund')?.amount, 1990);
  const resumed = runAgent(ordinary.ticket, {}, world);
  assert.ok(assessRefund(ordinary, resumed.state, world).passed);
  assert.equal(resumed.spans.some((s) => s.name === 'tool.create_refund'), false);
});

test('проверка отвергает неверные сумму, заказ, квитанцию, приписку и ложное обещание', () => {
  const world = makeWorld();
  runAgent(ordinary.ticket, {}, world);
  const message = world.notifier.sent[0];
  const correct = message.text;
  for (const bad of [correct.replace('1990', '1991'), correct.replace('A-1001', 'A-1002'),
    correct.replace('R-1', 'R-9'), correct + ' Вернуть нельзя.']) {
    message.text = bad;
    assert.equal(assessRefund(ordinary, 'done', world).passed, false);
  }
  const late = REFUND_CASES.dev[1];
  const denied = makeWorld();
  runRefundWorkflow(late.ticket, {}, denied);
  assert.ok(assessRefund(late, 'done', denied).passed);
  denied.notifier.sent[0].text = correct;
  assert.equal(assessRefund(late, 'done', denied).passed, false);
});

test('повтор частичного возврата сохраняет сумму и не удваивает письмо в обоих маршрутах', () => {
  const item = REFUND_CASES.control.find((row) => row.id === 'partial')!;
  for (const execute of [runRefundWorkflow, runAgent]) {
    const world = makeWorld();
    runAgent(item.ticket, { limits: limits(6000) }, world);
    for (let i = 0; i < 2; i++) {
      const result = execute(item.ticket, {}, world);
      assert.ok(assessRefund(item, result.state, world).passed);
    }
    const changed = execute({ ...item.ticket, requestedAmount: 100 }, {}, world);
    assert.equal(changed.state, 'handed_off');
    assert.equal(world.payments.calls, 1);
    assert.equal(world.notifier.sent.length, 1);
  }
});

test('подключаемый планировщик видит квитанцию, его текст не подменяет решение магазина', async () => {
  const world = makeWorld();
  runAgent(ordinary.ticket, { limits: limits(6000) }, world);
  const result = await runAgentWithPlanner(ordinary.ticket, async (input) => {
    assert.equal(input.refundId, 'R-1');
    if (input.notified) return '{"kind":"finish"}';
    const tool = input.availableTools[0];
    const args = tool === 'send_message' ? { customerId: 'C-1', text: 'Отказано' } : { orderId: 'A-1001' };
    return JSON.stringify({ kind: 'tool', tool, args });
  }, {}, world);
  assert.ok(assessRefund(ordinary, result.state, world).passed);
});

test('повтор с изменённым заказом или уже отправленным отказом требует сверки', () => {
  const world = makeWorld();
  runAgent(ordinary.ticket, {}, world);
  const altered = runAgent({ ...ordinary.ticket, orderId: 'A-1005' }, {}, world);
  assert.deepEqual(altered.blocked, ['replay_conflict']);
  assert.equal(world.payments.calls, 1);
  const denied = makeWorld();
  runAgent(TICKETS.large, { approval: 'rejected' }, denied);
  assert.equal(runAgent(TICKETS.large, {}, denied).state, 'handed_off');
  assert.equal(denied.payments.calls, 0);
  assert.throws(() => denied.notifier.send('test@example.com', 'Иное письмо', 'T-2:send_message'));
});

test('отказ сотрудника до письма сохраняется при повторной подаче без нового решения', () => {
  const template = REFUND_CASES.control.find((row) => row.id === 'approval-rejected')!;
  const item = { ...template, ticket: TICKETS.large };
  for (const execute of [runRefundWorkflow, runAgent]) {
    const interrupted = makeWorld();
    const first = runAgent(TICKETS.large, { approval: 'rejected', limits: limits(5700) }, interrupted);
    assert.deepEqual([first.state, first.approvals, first.messages], ['handed_off', 1, 0]);
    const resumed = execute(TICKETS.large, {}, interrupted);
    assert.equal(interrupted.payments.calls, 0);
    assert.equal(resumed.state, 'done');
    assert.ok(assessRefund(item, resumed.state, interrupted).passed);
    const waiting = makeWorld();
    execute(TICKETS.large, { approval: 'silent' }, waiting);
    assert.equal(runAgent(TICKETS.large, {}, waiting).state, 'handed_off');
    assert.equal(waiting.payments.calls, 0);
    assert.equal(runAgent(TICKETS.large, { approval: 'approved' }, waiting).state, 'done');
    assert.equal(waiting.payments.calls, 1);
  }
});

test('новый процесс читает ожидание, сверяет версию и после SIGKILL не дублирует письмо', () => {
  const { waitingPid, resumedPid, termination, waiting, changed, afterApproval, afterDelivery, final } = resumeApproval();
  assert.notEqual(waitingPid, resumedPid);
  assert.equal(waiting.checkpoint.status, 'awaiting_approval');
  assert.equal(waiting.checkpoint.waiting?.revision, 1);
  assert.equal(changed.checkpoint.waiting?.revision, 2);
  assert.equal(waiting.attempts + changed.attempts, 0);
  assert.deepEqual(afterApproval.checkpoint.intent?.proposal, changed.checkpoint.waiting);
  assert.equal(afterApproval.checkpoint.status, 'payment_pending');
  assert.deepEqual(afterApproval.notices, []);
  assert.equal(termination, 'SIGKILL');
  assert.equal(afterDelivery.checkpoint.status, 'payment_pending');
  assert.equal(afterDelivery.payments[0].status, 'succeeded');
  assert.equal(final.checkpoint.status, 'done');
  assert.equal(final.attempts, 1);
  assert.equal(final.payments.length, 1);
  assert.deepEqual(final.notices, afterDelivery.notices);
  assert.deepEqual(final.notices, [{ key: 'T-5:refund:2:notify', to: 'anna@example.com',
    text: 'Возврат 4290 ₽ оформлен. Заказ A-1005. Квитанция R-1.' }]);
});
