import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reconcile } from '../labs/invoice-transfer/reconcile.ts';
import { correctInvoice, loadInvoice } from '../labs/invoice-transfer/run.ts';

test('сходящийся итог скрывает две ошибки по строкам, устаревшая спецификация их не оправдывает', () => {
  const { bundle } = loadInvoice();
  const report = reconcile(bundle);
  assert.equal(report.decision, 'hold');
  assert.equal(report.revision, 'SPEC-v2');
  assert.deepEqual(report.totals, { stated: 40000, invoiceSubtotal: 40000, expectedSubtotal: 40000 });
  assert.deepEqual(report.issues, [
    { code: 'unit-price', refs: ['INV-41#i1', 'SPEC-v2#s1'], expected: 10000, actual: 11000 },
    { code: 'unit-price', refs: ['INV-41#i2', 'SPEC-v2#s2'], expected: 20000, actual: 18000 },
  ]);
  assert.equal(reconcile({ ...bundle, specs: [bundle.specs[0]] }).issues[0].code, 'revision');
});

test('отложенный счёт без подтверждённой цены удерживается, исправленный передаётся на проверку', () => {
  const report = reconcile(loadInvoice(true).bundle);
  assert.equal(report.decision, 'hold');
  assert.deepEqual(report.issues, [{ code: 'missing-price', refs: ['INV-42#i3', 'SPEC-v2#s3'] }]);
  assert.equal(report.totals.expectedSubtotal, null);
  const fixed = reconcile(correctInvoice(loadInvoice().bundle));
  assert.equal(fixed.decision, 'ready-for-review');
  assert.deepEqual(fixed.issues, []);
  assert.deepEqual(fixed.matches[0], ['INV-41-corrected#i1', 'REQ-17#r1', 'SPEC-v2#s1', 'APP-17']);
});

test('некорректное количество, повтор позиции и ошибка арифметики блокируют передачу счёта', () => {
  const bundle = correctInvoice(loadInvoice().bundle);
  const first = bundle.invoice.lines[0];
  bundle.invoice.lines.push({ ...first, id: 'i3', quantity: 3 });
  const report = reconcile(bundle);
  assert.equal(report.decision, 'hold');
  assert.deepEqual(report.issues.map(({ code }) => code), ['duplicate', 'quantity', 'line-amount', 'invoice-total']);
});
