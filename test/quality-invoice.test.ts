import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { reconcile } from '../labs/invoice-transfer/reconcile.ts';
import { correctInvoice, loadInvoice } from '../labs/invoice-transfer/run.ts';

const example = () => correctInvoice(loadInvoice().bundle);

test('Неоднозначная ссылка в любом документе блокирует сверку до сопоставления', () => {
  for (const doc of ['invoice', 'request', 'spec'] as const) {
    for (const id of ['duplicate', '', ' ', 'i#2', ' i2']) {
      const bundle = example();
      const source = doc === 'spec' ? bundle.specs[1] : bundle[doc];
      source.lines[1].id = id === 'duplicate' ? source.lines[0].id : id;
      const r = reconcile(bundle);
      assert.equal(r.decision, 'hold');
      assert.deepEqual(r.issues, [{ code: 'line-id', refs: [source.id] }]);
      assert.deepEqual(r.matches, []);
    }
  }
  const bundle = example();
  bundle.invoice.id = bundle.request.id;
  assert.equal(reconcile(bundle).issues[0].code, 'document-id');
});

test('Сначала проверяем календарь всех документов, затем порядок дат', () => {
  for (const date of ['2026-11-31', '2027-02-29', '2026-12-1', '2026-13-01', '2026-12-22T00:00:00Z']) {
    const b = example();
    b.invoice.issuedOn = date;
    assert.deepEqual(reconcile(b).issues, [{ code: 'date', refs: [b.invoice.id] }]);
  }
  const b = example();
  b.request.issuedOn = b.approval.approvedOn = b.specs[1].effectiveFrom = '2026-02-29';
  assert.deepEqual(reconcile(b).issues.map(({ code }) => code), ['date', 'date', 'date']);
  b.request.issuedOn = b.approval.approvedOn = b.specs[1].effectiveFrom = '2028-02-29';
  assert.equal(reconcile(b).decision, 'hold');
  b.invoice.issuedOn = '2028-02-29';
  assert.equal(reconcile(b).decision, 'ready-for-review');
});

test('Полную позицию можно выставить отдельно, дробить её нельзя даже с верной суммой', () => {
  const b = loadInvoice('third').bundle;
  assert.deepEqual(reconcile(b).matches, [['INV-43#i7', 'REQ-17#r1', 'SPEC-v2#s1', 'APP-17']]);
  const [line] = b.invoice.lines;
  line.quantity = 1;
  b.invoice.total = line.amount = line.unitPrice;
  assert.deepEqual(reconcile(b).issues, [
    { code: 'quantity', refs: ['INV-43#i7', 'REQ-17#r1'], expected: 2, actual: 1 },
  ]);
});

test('Выдача двух счетов не выдаёт ключ. Сверка запускается отдельно', () => {
  const command = (...args: string[]) => JSON.parse(execFileSync(process.execPath,
    [fileURLToPath(new URL('../labs/invoice-transfer/run.ts', import.meta.url)), ...args], { encoding: 'utf8' }));
  const inputs = command('control');
  assert.deepEqual(inputs, [loadInvoice(true).bundle, loadInvoice('third').bundle]);
  const check = command('check', 'control');
  assert.deepEqual(check, inputs.map(reconcile));
  assert.deepEqual(check.map((r: { decision: string }) => r.decision), ['hold', 'ready-for-review']);
});
