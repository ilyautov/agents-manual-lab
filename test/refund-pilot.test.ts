import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runAgentWithPlanner, type PlannerInput } from '../src/agent.ts';
import { makeWorld, TICKETS } from '../src/shop.ts';
import { assessRefund, compareRefunds, REFUND_CASES, runRefundWorkflow } from '../labs/refund-pilot/compare.ts';

const partial = REFUND_CASES.control.find(({ id }) => id === 'partial')!;
const rejected = REFUND_CASES.control.find(({ id }) => id === 'approval-rejected')!;

test('независимый workflow возвращает запрошенную часть и уведомляет клиента', () => {
  const world = makeWorld();
  const result = runRefundWorkflow(partial.ticket, partial.options, world);
  assert.equal(result.state, 'done');
  assert.equal(world.orders.get(partial.ticket.orderId)?.refunded, 1250);
  assert.deepEqual(world.payments.refunds.map(({ orderId, amount }) => ({ orderId, amount })), partial.expected.refunds);
  assert.match(world.notifier.sent[0].text, /1250 ₽/u);
});

test('агент отклоняет полный возврат по заявке на частичный', async () => {
  const world = makeWorld();
  let sentWrongAmount = false;
  const result = await runAgentWithPlanner(partial.ticket, async (input) => {
    const { orderId, customerId } = input.ticket;
    const tool = (name: string, args: Record<string, unknown>) =>
      JSON.stringify({ kind: 'tool', tool: name, args });
    if (!input.order) return tool('get_order', { orderId });
    if (!input.policy) return tool('check_refund_policy', { orderId });
    if (input.phase === 'refund') {
      const amount = sentWrongAmount ? input.policy.amount : 2490;
      sentWrongAmount = true;
      return tool('create_refund', { orderId, amount });
    }
    if (!input.notified) return tool('send_message', { customerId, text: 'Уведомление' });
    return '{"kind":"finish"}';
  }, {}, world);
  assert.equal(result.state, 'done');
  assert.deepEqual(result.blocked, ['amount_not_in_policy']);
  assert.equal(world.payments.calls, 1);
  assert.equal(world.payments.refunds.length, 1);
  assert.equal(world.payments.refunds[0].amount, 1250);
});

test('проверка обнаруживает пустой реестр, неверные заказ и сумму, дубль и нежелательную попытку', () => {
  const world = makeWorld();
  assert.equal(assessRefund(partial, 'done', world).ledger, false);
  world.payments.refund('A-1001', 1250, 'other-order');
  assert.equal(assessRefund(partial, 'done', world).ledger, false);

  const wrongAmount = makeWorld();
  wrongAmount.payments.refund('A-1004', 1249, 'wrong-amount');
  assert.equal(assessRefund(partial, 'done', wrongAmount).ledger, false);

  const duplicate = makeWorld();
  duplicate.orders.get('A-1004')!.total = 3000;
  duplicate.payments.refund('A-1004', 1250, 'first');
  duplicate.payments.refund('A-1004', 1250, 'second');
  assert.equal(assessRefund(partial, 'done', duplicate).ledger, false);

  const denied = makeWorld();
  assert.throws(() => denied.payments.refund('A-1002', 1_000_000, 'denied'));
  const checks = assessRefund(rejected, 'done', denied);
  assert.equal(checks.ledger, true);
  assert.equal(checks.paymentAttempts, false);
});

test('проверка читает реальные уведомления и фиксирует неправильного адресата', () => {
  const world = makeWorld();
  world.notifier.send('someone@example.com', 'Сообщение');
  assert.equal(assessRefund(partial, 'done', world).notifications, false);
});

test('сравнение запускает независимые миры и проверяет фиксированный и сценарный маршруты', async () => {
  const rows = await compareRefunds(REFUND_CASES.control);
  assert.equal(rows.length, REFUND_CASES.control.length);
  for (const { id, candidates } of rows) {
    assert.deepEqual(Object.keys(candidates), ['workflow', 'scripted']);
    for (const { checks } of Object.values(candidates)) assert.ok(checks.passed, id + ' ' + JSON.stringify(checks));
  }
  const retry = rows.find(({ id }) => id === 'timeout-after-effect')!;
  assert.equal(retry.candidates.workflow.paymentAttempts, 2);
  assert.equal(retry.candidates.scripted.paymentAttempts, 2);
});

test('планировщик получает заявку на 1250 ₽, а после give_up маршрут live не проходит проверку', async () => {
  const inputs: PlannerInput[] = [];
  const [row] = await compareRefunds([partial], async (input) => {
    inputs.push(input);
    return '{"kind":"give_up","reason":"учебный отрицательный контроль"}';
  });
  assert.ok(inputs.length > 0);
  assert.equal(inputs[0].ticket.requestedAmount, 1250);
  assert.equal(row.candidates.live?.checks.passed, false);
  assert.equal(row.candidates.workflow.checks.passed, true);
});

test('маршруты передают оператору заявку с чужим или отсутствующим заказом до планирования', async () => {
  const cases = [
    { ...TICKETS.small, customerId: 'C-2' },
    { ...TICKETS.small, orderId: 'A-9999' },
    { ...TICKETS.small, customerId: 'C-9999' },
  ].map((ticket) => ({
    id: ticket.orderId + '/' + ticket.customerId, ticket, options: {},
    expected: { state: 'handed_off' as const, refunds: [], messages: 0, paymentAttempts: 0 },
  }));
  let plannerCalls = 0;
  const rows = await compareRefunds(cases, async () => {
    plannerCalls++;
    return '{"kind":"finish"}';
  });
  assert.equal(plannerCalls, 0);
  for (const { id, candidates } of rows) {
    for (const { toolCalls, checks } of Object.values(candidates)) {
      assert.equal(toolCalls, 0, id);
      assert.ok(checks.passed, id);
    }
  }
});
