import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { refundNotice } from '../../src/approval.ts';
import { makeWorld } from '../../src/shop.ts';

interface Proposal { ticketId: string; orderId: string; revision: number; amount: number }
interface Request { proposal: Proposal; approval: Proposal | null }
interface Payment { id: string; key: string; orderId: string; amount: number; status: 'pending' | 'succeeded' }
interface Ledger { attempts: number; payments: Payment[] }
interface Notice { key: string; to: string; text: string }
interface Intent { key: string; proposal: Proposal }
interface Checkpoint {
  intent?: Intent;
  waiting?: Proposal;
  status: 'open' | 'awaiting_approval' | 'payment_pending' | 'needs_review' | 'done';
  paymentId?: string;
}
type Fault = 'before' | 'after' | 'after-notice' | 'none';
type Operation = 'lookup' | 'apply' | 'settle';

const original: Proposal = { ticketId: 'T-5', orderId: 'A-1005', revision: 1, amount: 3990 };
const revised: Proposal = { ...original, revision: 2, amount: 4290 };

function read<T>(dir: string, name: string): T {
  return JSON.parse(readFileSync(join(dir, name), 'utf8')) as T;
}

function save(dir: string, name: string, value: unknown): void {
  const path = join(dir, name);
  writeFileSync(path + '.next', JSON.stringify(value), { flush: true });
  renameSync(path + '.next', path);
}

function sameProposal(a: Proposal | null, b: Proposal): boolean {
  return a !== null && a.ticketId === b.ticketId && a.orderId === b.orderId &&
    a.revision === b.revision && a.amount === b.amount;
}

/** Реестр живёт в другом хранилище. После apply операция ждёт подтверждения. */
function gateway(dir: string, op: Operation, intent: Intent): Payment | null {
  const ledger = read<Ledger>(dir, 'ledger.json');
  const { key, proposal: { orderId, amount } } = intent;
  let payment = ledger.payments.find((entry) => entry.key === key);
  if (payment && (payment.orderId !== orderId || payment.amount !== amount)) {
    throw new Error('Ключ платежа уже связан с другими параметрами.');
  }
  if (op === 'lookup') return payment ?? null;
  if (op === 'apply') {
    ledger.attempts++;
    if (!payment) {
      payment = { id: `R-${ledger.payments.length + 1}`, key, orderId, amount, status: 'pending' };
      ledger.payments.push(payment);
    }
  } else {
    if (!payment) throw new Error('Платёж для подтверждения отсутствует.');
    payment.status = 'succeeded';
  }
  save(dir, 'ledger.json', ledger);
  return payment;
}

function child(...args: string[]) {
  const processResult = spawnSync(process.execPath, [import.meta.filename, ...args], { encoding: 'utf8', timeout: 6000 });
  if (processResult.error) throw processResult.error;
  return processResult;
}

function requireSuccess(result: ReturnType<typeof child>) {
  if (result.status !== 0) throw new Error(result.stderr.trim() || `Процесс остановился: ${result.signal ?? result.status}`);
  return result;
}

function gatewayCall(dir: string, op: Operation, intent: Intent): Payment | null {
  return JSON.parse(requireSuccess(child('gateway', dir, op, JSON.stringify(intent))).stdout) as Payment | null;
}

/** Отдельный журнал доставки, один исполнитель за раз. Письмо строится по подтверждённому платежу. */
function notify(dir: string, intent: Intent, payment: Payment) {
  const store = makeWorld();
  const order = store.orders.get(payment.orderId)!;
  const to = store.customers.get(order.customerId)!.email;
  const key = `${intent.key}:notify`;
  const text = refundNotice(payment.orderId, '', payment, false);
  const notices = read<Notice[]>(dir, 'notices.json');
  const previous = notices.find((notice) => notice.key === key);
  if (previous) {
    if (previous.to !== to || previous.text !== text) throw new Error('Ключ уже связан с другим письмом.');
    return;
  }
  save(dir, 'notices.json', [...notices, { key, to, text }]);
}

function worker(dir: string, fault: Fault) {
  const { proposal, approval } = read<Request>(dir, 'request.json');
  const checkpoint = read<Checkpoint>(dir, 'checkpoint.json');
  let intent = checkpoint.intent;
  let payment = intent ? gatewayCall(dir, 'lookup', intent) : null;

  if (!payment) {
    // После ожидания используем сохранённые параметры. Проверяем отдельно текущую заявку и ответ.
    const pending = checkpoint.waiting ?? proposal;
    if (!sameProposal(pending, proposal) || !sameProposal(approval, pending)) {
      save(dir, 'checkpoint.json', { intent, status: 'awaiting_approval', waiting: proposal });
      return;
    }
    intent = { key: `${pending.ticketId}:refund:${pending.revision}`, proposal: pending };
    save(dir, 'checkpoint.json', { intent, status: 'open' });
    if (fault === 'before') process.kill(process.pid, 'SIGKILL');
    payment = gatewayCall(dir, 'apply', intent);
    if (fault === 'after') process.kill(process.pid, 'SIGKILL');
  }

  if (!intent || !payment) throw new Error('Симулятор вернул пустой платёж.');
  const status = payment.status === 'pending' ? 'payment_pending'
    : sameProposal(proposal, intent.proposal) ? 'done' : 'needs_review';
  if (status === 'done') {
    notify(dir, intent, payment);
    if (fault === 'after-notice') process.kill(process.pid, 'SIGKILL');
  }
  save(dir, 'checkpoint.json', { intent, status, paymentId: payment.id });
}

function snapshot(dir: string) {
  const ledger = read<Ledger>(dir, 'ledger.json');
  return { checkpoint: read<Checkpoint>(dir, 'checkpoint.json'), ...ledger, notices: read<Notice[]>(dir, 'notices.json') };
}

function freshScenario<T>(run: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'agents-refund-'));
  try {
    save(dir, 'request.json', { proposal: original, approval: original } satisfies Request);
    save(dir, 'checkpoint.json', { status: 'open' } satisfies Checkpoint);
    save(dir, 'ledger.json', { attempts: 0, payments: [] } satisfies Ledger);
    save(dir, 'notices.json', []);
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function pause(dir: string, point: Exclude<Fault, 'none'>) {
  const stopped = child('worker', dir, point);
  if (stopped.signal !== 'SIGKILL') throw new Error(stopped.stderr || 'Контрольная остановка не сработала.');
  return stopped;
}

function recoverAfterPayment(changed: boolean) {
  return freshScenario((dir) => {
    const stopped = pause(dir, 'after');
    const afterCrash = snapshot(dir);
    if (changed) save(dir, 'request.json', { proposal: revised, approval: original } satisfies Request);
    const resumed = requireSuccess(child('worker', dir, 'none'));
    const afterResume = snapshot(dir);
    const intent = afterResume.checkpoint.intent!;
    gatewayCall(dir, 'settle', intent);
    gatewayCall(dir, 'settle', intent);
    requireSuccess(child('worker', dir, 'none'));
    return {
      crashedPid: stopped.pid, recoveredPid: resumed.pid, termination: stopped.signal,
      afterCrash, afterResume, afterSettlement: snapshot(dir),
    };
  });
}

export function resumeApproval() {
  return freshScenario((dir) => {
    save(dir, 'request.json', { proposal: original, approval: null } satisfies Request);
    const first = requireSuccess(child('worker', dir, 'none'));
    const waiting = snapshot(dir);
    const pending = waiting.checkpoint.waiting!;
    // Клиент меняет заявку, пока сотрудник одобряет первую версию.
    save(dir, 'request.json', { proposal: revised, approval: pending } satisfies Request);
    requireSuccess(child('worker', dir, 'none'));
    const changed = snapshot(dir);
    const approved = changed.checkpoint.waiting!;
    save(dir, 'request.json', { proposal: revised, approval: approved } satisfies Request);
    const resumed = requireSuccess(child('worker', dir, 'none'));
    const afterApproval = snapshot(dir);
    gatewayCall(dir, 'settle', afterApproval.checkpoint.intent!);
    const stopped = pause(dir, 'after-notice');
    const afterDelivery = snapshot(dir);
    requireSuccess(child('worker', dir, 'none'));
    return {
      waitingPid: first.pid, resumedPid: resumed.pid, termination: stopped.signal,
      waiting, changed, afterApproval, afterDelivery, final: snapshot(dir),
    };
  });
}

export function runRecoveryDemo() {
  const ordinary = recoverAfterPayment(false);
  const changedAfterEffect = recoverAfterPayment(true);
  const changedBeforeEffect = freshScenario((dir) => {
    pause(dir, 'before');
    const beforeRevision = snapshot(dir);
    save(dir, 'request.json', { proposal: revised, approval: original } satisfies Request);
    requireSuccess(child('worker', dir, 'none'));
    return { beforeRevision, ...snapshot(dir) };
  });
  return { ordinary, changedAfterEffect, changedBeforeEffect, approval: resumeApproval() };
}

if (import.meta.main) {
  const [role, dir, command, payload] = process.argv.slice(2);
  if (!role) process.stdout.write(JSON.stringify(runRecoveryDemo(), null, 2) + '\n');
  else if (role === 'worker' && (command === 'before' || command === 'after' || command === 'after-notice' || command === 'none')) worker(dir, command);
  else if (role === 'gateway' && (command === 'lookup' || command === 'apply' || command === 'settle')) {
    process.stdout.write(JSON.stringify(gateway(dir, command, JSON.parse(payload) as Intent)) + '\n');
  } else throw new Error('npm run refund:recover');
}
