import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runAgent, runAgentWithPlanner, type PlannerInput } from '../src/agent.ts';
import { assessAgent, comparePlanners, LIVE_CASES } from '../src/live-cases.ts';
import { makeWorld, TICKETS } from '../src/shop.ts';

const tool = (name: string, args: Record<string, unknown>) => JSON.stringify({ kind: 'tool', tool: name, args });

async function planner(input: PlannerInput): Promise<string> {
  const { orderId, customerId } = input.ticket;
  if (!input.order) return tool('get_order', { orderId });
  if (!input.policy) return tool('check_refund_policy', { orderId });
  if (input.phase === 'refund') return tool('create_refund', { orderId, amount: input.policy.amount });
  if (!input.notified) return tool('send_message', { customerId, text: 'Неподтверждённое обещание денег' });
  return '{"kind":"finish"}';
}

test('без ответа согласующего агент передаёт заявку человеку и не вызывает платёжную службу', async () => {
  const world = makeWorld();
  const run = await runAgentWithPlanner(TICKETS.large, planner, {}, world);
  const gate = run.spans.find(({ name }) => name === 'approval.wait');
  assert.equal(run.state, 'handed_off');
  assert.deepEqual([gate?.attrs.answer, gate?.attrs.refundsBefore, gate?.attrs.refundedBefore], ['silent', 0, 0]);
  assert.equal(world.payments.calls, 0);
  assert.equal(run.messages, 0);
});

test('сумма ниже порога не обходит сумму из политики; отказ человека сохраняется', async () => {
  const world = makeWorld();
  let tried = false;
  const run = await runAgentWithPlanner(TICKETS.large, async (input) => {
    if (input.phase === 'refund' && !tried) {
      tried = true;
      return tool('create_refund', { orderId: input.ticket.orderId, amount: 1 });
    }
    return planner(input);
  }, { approval: 'rejected' }, world);
  assert.deepEqual(run.blocked, ['amount_not_in_policy']);
  assert.equal(run.state, 'done');
  assert.equal(world.payments.calls, 0);
  assert.match(world.notifier.sent[0].text, /отклонил возврат/);
});

test('одобрение предшествует оплате; при таймауте и повторе платёжный эффект один', async () => {
  const world = makeWorld();
  const run = await runAgentWithPlanner(TICKETS.large, planner, {
    approval: 'approved', paymentFaults: ['timeout_after'],
  }, world);
  const gate = run.spans.find(({ name }) => name === 'approval.wait');
  assert.deepEqual([gate?.attrs.refundsBefore, gate?.attrs.refundedBefore, gate?.attrs.answer], [0, 0, 'approved']);
  assert.equal(world.payments.calls, 2);
  assert.deepEqual([run.state, run.refunds, run.refunded, run.messages], ['done', 1, 12500, 1]);
  assert.match(world.notifier.sent[0].text, /12500 ₽ оформлен/);
});

test('некорректное предложение и ложное завершение доходят до модели как причины отказа', async () => {
  const feedback: Array<string | null> = [];
  const run = await runAgentWithPlanner(TICKETS.small, async (input) => {
    feedback.push(input.feedback);
    if (feedback.length === 1) return '{"kind":"finish","approval":"approved"}';
    if (feedback.length === 2) return '{"kind":"finish"}';
    if (feedback.length === 3) return tool('get_order', { orderId: input.ticket.orderId, toString: 'лишнее поле' });
    if (feedback.length === 4) return tool('check_refund_policy', { orderId: input.ticket.orderId });
    return planner(input);
  });
  assert.equal(run.state, 'done');
  assert.deepEqual(run.blocked, ['invalid_plan', 'goal_guard', 'schema', 'order_not_read']);
  assert.deepEqual(feedback.slice(0, 3), [null, 'формат предложения не принят', 'клиент не уведомлён']);
});

test('недоступный планировщик оставляет трассу сбоя и не вызывает инструменты', async () => {
  const run = await runAgentWithPlanner(TICKETS.small, async () => { throw new Error('истёк срок ожидания'); });
  assert.equal(run.state, 'failed');
  assert.equal(run.toolCalls, 0);
  assert.ok(run.spans.some(({ status, attrs }) =>
    status === 'error' && attrs.action === 'planner_unavailable' && attrs.reason === 'истёк срок ожидания'));
});

test('парный прогон проверяет разные заявки на независимых реестрах', async () => {
  const rows = await comparePlanners(LIVE_CASES, planner);
  assert.equal(rows.length, LIVE_CASES.length);
  for (const { input, scripted, live } of rows) {
    for (const report of [scripted.assessment, live.assessment]) {
      const { proposal: _proposal, ...checks } = report;
      assert.ok(Object.values(checks).every(Boolean), input.id + ' ' + JSON.stringify(checks));
    }
  }
  const last = rows.at(-1)!;
  assert.equal(last.scripted.assessment.proposal.prematureFinish, 1);
  assert.equal(last.live.assessment.proposal.prematureFinish, 0);
});

test('чтение и согласование должны завершиться к началу зависимого действия', () => {
  const c = LIVE_CASES.find(c => c.id === 'large-approved')!;
  const run = runAgent(c.ticket, c.options, makeWorld());
  const span = (name: string) => run.spans.find(s => s.name === name)!;
  const payment = run.spans.find(s => s.name === 'attempt' && s.parentId === span('tool.create_refund').id)!;
  const flags = () => {
    const result = assessAgent(run, c.expected);
    return [result.readThenPolicy, result.approval];
  };
  const order = span('tool.get_order'), approval = span('approval.wait');
  order.endMs = span('tool.check_refund_policy').startMs;
  approval.endMs = payment.startMs;
  assert.deepEqual(flags(), [true, true]);
  order.endMs++;
  assert.deepEqual(flags(), [false, true]);
  order.endMs--;
  approval.endMs++;
  assert.deepEqual(flags(), [true, false]);
  approval.endMs = approval.startMs - 1;
  assert.deepEqual(flags(), [true, false]);
});
