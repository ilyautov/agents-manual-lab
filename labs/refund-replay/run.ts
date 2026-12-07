import assert from 'node:assert/strict';
import { Crash, JOB, STEPS } from '../../src/journal.ts';
import type { Entry } from '../../src/journal.ts';
import { makeWorld } from '../../src/shop.ts';
import { runAttempt } from './attempt.ts';

export const CASES = {
  incident: ['create_refund:after_effect'],
  control: ['create_refund:after_journal', 'notify_customer:after_effect'],
} as const;

export function runLab(crashPoints: readonly string[], attempt: typeof runAttempt) {
  const world = makeWorld();
  const order = world.orders.get(JOB.orderId)!;
  const customer = world.customers.get(JOB.customerId)!;
  const journal: Entry[] = [];
  const closed = { value: false };
  const scheduled = new Set(crashPoints);
  const observedCrashes: string[] = [];

  const snapshot = (event: string) => ({
    event,
    journal: journal.map(({ step }) => step),
    payments: world.payments.refunds.map(({ id, amount }) => ({ id, amount })),
    refunded: order.refunded,
    messages: world.notifier.sent.length,
    closed: closed.value,
  });

  const trace = [snapshot('start')];
  for (;;) {
    try {
      attempt(world, journal, scheduled, closed);
      trace.push(snapshot('completed'));
      return { trace, journal, world, order, customer, closed, observedCrashes };
    } catch (error) {
      if (!(error instanceof Crash) || observedCrashes.length >= crashPoints.length) throw error;
      observedCrashes.push(error.message);
      trace.push(snapshot(error.message));
    }
  }
}

export function verify(result: ReturnType<typeof runLab>, crashPoints: readonly string[]): void {
  const { journal, world, order, customer, closed, observedCrashes } = result;
  assert.deepEqual(observedCrashes, crashPoints, 'ожидались все заданные падения процесса');
  assert.equal(closed.value, true, 'заявка должна быть закрыта');
  assert.deepEqual(journal.map(({ step }) => step), STEPS, 'в журнале каждый шаг записан ровно один раз');
  assert.equal(world.payments.refunds.length, 1, 'в платёжном реестре должен быть один возврат');
  const [refund] = world.payments.refunds;
  assert.equal(refund.orderId, JOB.orderId, 'возврат должен относиться к заказу из заявки');
  assert.equal(refund.amount, JOB.amount, 'сумма записи должна совпадать с суммой заявки');
  assert.equal(order.refunded, JOB.amount, 'итоговая сумма по заказу должна совпадать с суммой заявки');
  assert.deepEqual(journal.find(({ step }) => step === 'create_refund')?.result, refund, 'возврат в журнале должен совпасть с записью реестра');
  assert.deepEqual(world.notifier.sent.map(({ to }) => to), [customer.email], 'клиент должен получить ровно одно уведомление');
}

if (import.meta.main) {
  const [command, ...extra] = process.argv.slice(2);
  if (extra.length || (command !== 'trace' && command !== 'check' && command !== 'control')) {
    console.error('Используйте: node labs/refund-replay/run.ts <trace|check|control>');
    process.exitCode = 2;
  } else {
    const crashPoints = command === 'control' ? CASES.control : CASES.incident;
    const result = runLab(crashPoints, runAttempt);
    if (command === 'trace') {
      console.log(JSON.stringify({ job: JOB, total: result.order.total }));
      for (const row of result.trace) console.log(JSON.stringify(row));
    } else {
      try {
        verify(result, crashPoints);
        console.log('Проверка пройдена');
      } catch (error) {
        if (!(error instanceof assert.AssertionError)) throw error;
        console.error(`Проверка не пройдена. ${error.message.trimEnd()}`);
        process.exitCode = 1;
      }
    }
  }
}
