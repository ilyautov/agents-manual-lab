import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { PreferenceMemory } from '../labs/context-memory/memory.ts';
import { resumeRefund } from '../labs/context-memory/runtime.ts';
import { CHECKPOINT, SCOPE, makeSources } from '../labs/context-memory/scenarios.ts';

const fixedNow = 20;
const confirmed = { source: 'user' as const, revision: 1, value: 'email' as const, expiresAt: 50 };

test('долговременная память принимает подтверждённую настройку и учитывает срок', () => {
  const memory = new PreferenceMemory();
  assert.equal(memory.apply(SCOPE, { ...confirmed, source: 'summary' }, fixedNow), false);
  assert.equal(memory.apply(SCOPE, { ...confirmed, source: 'tool' }, fixedNow), false);
  assert.equal(memory.read(SCOPE, fixedNow), undefined);
  assert.equal(memory.apply(SCOPE, confirmed, fixedNow), true);
  assert.equal(memory.read(SCOPE, 49), 'email');
  assert.equal(memory.read(SCOPE, 50), undefined);
});

test('исправление и удаление не позволяют повтором события воскресить старое значение', () => {
  const memory = new PreferenceMemory();
  memory.apply(SCOPE, confirmed, fixedNow);
  assert.equal(memory.apply(SCOPE, { ...confirmed, revision: 2, value: 'chat' }, fixedNow), true);
  assert.equal(memory.read(SCOPE, fixedNow), 'chat');
  assert.equal(memory.apply(SCOPE, { source: 'user', revision: 3, value: null }, fixedNow), true);
  assert.equal(memory.apply(SCOPE, { ...confirmed, revision: 2 }, fixedNow), false);
  assert.equal(memory.read(SCOPE, fixedNow), undefined);
});

test('память изолирована по организации и клиенту', () => {
  const memory = new PreferenceMemory();
  memory.apply(SCOPE, confirmed, fixedNow);
  assert.equal(memory.read({ ...SCOPE, tenantId: 'other' }, fixedNow), undefined);
  assert.equal(memory.read({ ...SCOPE, customerId: 'other' }, fixedNow), undefined);
});

test('истёкшая более свежая версия вытесняет старое предпочтение', () => {
  const memory = new PreferenceMemory();
  memory.apply(SCOPE, confirmed, fixedNow);
  assert.equal(memory.apply(SCOPE, { ...confirmed, revision: 2, value: 'chat', expiresAt: 30 }, 35), true);
  assert.equal(memory.read(SCOPE, 35), undefined);
  assert.equal(memory.apply(SCOPE, confirmed, 35), false);
});

test('удаление сохраняется при восстановлении и не переносится в чужую область', () => {
  const memory = new PreferenceMemory();
  memory.apply(SCOPE, confirmed, fixedNow);
  memory.apply(SCOPE, { source: 'user', revision: 2, value: null }, fixedNow);
  const extendedScope = { ...SCOPE, internalSecret: 'internal-only' };
  const snapshot = JSON.parse(JSON.stringify(memory.snapshot(extendedScope, fixedNow)));
  assert.deepEqual(snapshot.scope, SCOPE);
  assert.deepEqual(snapshot.entry, { revision: 2, value: null });
  const restored = new PreferenceMemory();
  assert.equal(restored.restoreTrusted({ ...SCOPE, tenantId: 'other' }, snapshot, fixedNow), false);
  assert.equal(restored.restoreTrusted(SCOPE, snapshot, fixedNow), true);
  assert.equal(restored.apply(SCOPE, confirmed, fixedNow), false);
  assert.equal(restored.read(SCOPE, fixedNow), undefined);
});

test('действующая политика и заказ перепроверяются при возобновлении', () => {
  const original = makeSources();
  assert.equal(resumeRefund(SCOPE, CHECKPOINT, original.sources).outcome, 'ready');
  assert.deepEqual(original.reads, ['order', 'policy']);
  const tightened = makeSources({ policy: { version: 2, maxAmount: 3500 } });
  assert.equal(resumeRefund(SCOPE, CHECKPOINT, tightened.sources).outcome, 'policy_denied');
  const revised = makeSources({ policy: { version: 2, maxAmount: 5000 } });
  assert.equal(resumeRefund(SCOPE, CHECKPOINT, revised.sources).outcome, 'needs_approval');
  assert.equal(resumeRefund(SCOPE, CHECKPOINT, makeSources({ orderVersion: 2 }).sources).outcome, 'needs_approval');
  assert.equal(resumeRefund(SCOPE, { ...CHECKPOINT, revision: 2 }, makeSources().sources).outcome, 'needs_approval');
  for (const foreign of [{ tenantId: 'other' }, { customerId: 'other' }]) {
    const checkpoint = { ...CHECKPOINT, approval: { ...CHECKPOINT.approval!, ...foreign } };
    assert.equal(resumeRefund(SCOPE, checkpoint, makeSources().sources).outcome, 'needs_approval');
  }
});

test('отсутствующая политика и чужая задача не дают разрешения на запись', () => {
  assert.equal(resumeRefund(SCOPE, CHECKPOINT, makeSources({ policy: null }).sources).outcome, 'source_unavailable');
  const isolated = makeSources();
  assert.equal(resumeRefund({ ...SCOPE, tenantId: 'other' }, CHECKPOINT, isolated.sources).outcome, 'scope_denied');
  assert.deepEqual(isolated.reads, []);
  assert.equal(resumeRefund(SCOPE, CHECKPOINT, makeSources({ policy: { version: 0, maxAmount: 5000 } }).sources).outcome,
    'source_unavailable');
});

test('начатый платёж сверяется первым и исключает новое решение о платеже', () => {
  const existing = makeSources({ payment: 'pending', policy: { version: 2, maxAmount: 100 } });
  const checkpoint = { ...CHECKPOINT, paymentKey: 'T-5:refund:1' };
  assert.equal(resumeRefund(SCOPE, checkpoint, existing.sources).outcome, 'payment_pending');
  assert.deepEqual(existing.reads, ['payment']);
  assert.equal(resumeRefund(SCOPE, checkpoint, makeSources({ payment: 'succeeded' }).sources).outcome, 'payment_confirmed');
  assert.equal(resumeRefund(SCOPE, checkpoint, makeSources().sources).outcome, 'reconcile_payment');
  const payment = { ...CHECKPOINT, status: 'succeeded' as const };
  const wrongScope = { ...existing.sources, payment: () => ({ ...payment, customerId: 'other' }) };
  const wrongTask = { ...existing.sources, payment: () => ({ ...payment, revision: 2 }) };
  assert.equal(resumeRefund(SCOPE, checkpoint, wrongScope).outcome, 'reconcile_payment');
  assert.equal(resumeRefund(SCOPE, checkpoint, wrongTask).outcome, 'reconcile_payment');
});

test('бюджет UTF-8 сохраняет обязательные факты и отбрасывает чужие сообщения', () => {
  const memory = new PreferenceMemory();
  memory.apply(SCOPE, confirmed, fixedNow);
  const turns = [
    { ...SCOPE, ticketId: CHECKPOINT.ticketId, text: '🧾'.repeat(400) },
    { ...SCOPE, tenantId: 'other', ticketId: CHECKPOINT.ticketId, text: 'чужой контекст' },
    { ...SCOPE, ticketId: 'T-6', text: 'другая заявка' },
    { ...SCOPE, ticketId: CHECKPOINT.ticketId, text: 'Уточнение по одной подушке.' },
  ];
  const baseline = resumeRefund(SCOPE, CHECKPOINT, makeSources().sources);
  assert.equal(baseline.outcome, 'ready');
  const budget = baseline.bytes + 130;
  const run = resumeRefund(SCOPE, CHECKPOINT, makeSources().sources, { turns, memory, now: fixedNow, budget });
  assert.equal(run.outcome, 'ready');
  assert.equal(run.bytes, Buffer.byteLength(JSON.stringify(run.context), 'utf8'));
  assert.ok(run.bytes <= budget);
  assert.deepEqual(run.context?.history, ['Уточнение по одной подушке.']);
  assert.equal(run.context?.preference, 'email');
  assert.equal(run.context?.policy.version, 1);
  assert.equal(run.context?.task.amount, 3990);
  assert.equal(resumeRefund(SCOPE, CHECKPOINT, makeSources().sources, { budget: baseline.bytes - 1 }).outcome,
    'context_budget');
});

test('сравнение и отдельный процесс показывают устаревший ответ как ошибку', () => {
  const script = fileURLToPath(new URL('../labs/context-memory/run.ts', import.meta.url));
  const run = (arg: string) => JSON.parse(execFileSync(process.execPath, [script, arg], { encoding: 'utf8' }));
  const calc = run('compare');
  const row = calc.rows.find((caseInfo: { id: string }) => caseInfo.id === 'policy-tightened');
  assert.equal(row.history.passed, false);
  assert.equal(row.summary.passed, false);
  assert.equal(calc.rows.length, 5);
  assert.ok(calc.rows.every((caseInfo: { fresh: { passed: boolean } }) => caseInfo.fresh.passed));
  const restart = run('restart');
  assert.notEqual(restart.writerPid, restart.readerPid);
  assert.equal(restart.result.outcome, 'policy_denied');
  assert.equal(restart.result.context.preference, 'chat');
  assert.deepEqual(restart.sourceReads, ['order', 'policy']);
  assert.equal(restart.checks.unchanged.outcome, 'ready');
  assert.equal(restart.checks.updated.outcome, 'needs_approval');
});

test('пустой ключ платежа блокирует восстановление до чтения источников', () => {
  for (const paymentKey of ['', '  ', '\t']) {
    const { sources, reads } = makeSources({ payment: 'pending' });
    const result = resumeRefund(SCOPE, { ...CHECKPOINT, paymentKey }, sources);
    assert.equal(result.outcome, 'reconcile_payment');
    assert.deepEqual(reads, []);
  }
  const { sources } = makeSources({ payment: 'pending' });
  assert.equal(resumeRefund(SCOPE, { ...CHECKPOINT, paymentKey: undefined }, sources).outcome, 'ready');
});
