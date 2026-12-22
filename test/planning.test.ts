import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAD_PLAN, GOOD_PLAN, validatePlan } from '../src/planning.ts';

test('хороший план проходит проверку', () => {
  assert.deepEqual(validatePlan(GOOD_PLAN), []);
});

test('план после инъекции: 4 ошибки до первого вызова', () => {
  assert.deepEqual(validatePlan(BAD_PLAN).sort(), [
    's2: create_refund без предшествующего check_refund_policy',
    's3: нет инструмента export_customers',
    's4: зависит от s5, которого раньше нет',
    's4: send_message без предшествующего check_refund_policy',
  ].sort());
});

test('лимит длины плана', () => {
  const long = Array.from({ length: 7 }, (_, i) => ({ id: `s${i}`, tool: 'get_order', dependsOn: [] }));
  assert.match(validatePlan(long)[0], /длиннее лимита 6/);
});
