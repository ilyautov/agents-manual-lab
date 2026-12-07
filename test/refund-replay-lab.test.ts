import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { runAttempt } from '../labs/refund-replay/attempt.ts';
import { CASES, runLab, verify } from '../labs/refund-replay/run.ts';
import { runOnce } from '../src/journal.ts';

const withoutKeys: typeof runAttempt = (world, journal, crashes, closed) => {
  runOnce(world, journal, crashes, false, closed);
};

const withKeys: typeof runAttempt = (world, journal, crashes, closed) => {
  runOnce(world, journal, crashes, true, closed);
};

test('пилот: проверка инцидента обнаруживает двойной возврат после восстановления', () => {
  const result = runLab(CASES.incident, withoutKeys);
  assert.throws(() => verify(result, CASES.incident), /в платёжном реестре должен быть один возврат/);
  verify(runLab(CASES.incident, withKeys), CASES.incident);
});

test('пилот: контроль обнаруживает повтор письма при исправлении только возврата', () => {
  const keysUntilRefundRecorded: typeof runAttempt = (world, journal, crashes, closed) => {
    const refundRecorded = journal.some(({ step }) => step === 'create_refund');
    runOnce(world, journal, crashes, !refundRecorded, closed);
  };
  verify(runLab(CASES.incident, keysUntilRefundRecorded), CASES.incident);
  assert.throws(
    () => verify(runLab(CASES.control, keysUntilRefundRecorded), CASES.control),
    /клиент должен получить ровно одно уведомление/,
  );
  verify(runLab(CASES.control, withKeys), CASES.control);
});
