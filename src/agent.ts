/**
 * Сквозной агент поддержки: оформляет возврат. Сценарный и живой планировщики
 * используют один runtime: автомат, бюджет, песочница,
 * валидация, повторы с ключом идемпотентности, одобрение человеком, трасса.
 */
import { GuardVeto, Machine, isTerminal } from './machine.ts';
import type { State } from './machine.ts';
import { BudgetTracker, HANDOFF_RESERVE, stepUsage } from './budget.ts';
import type { Limits } from './budget.ts';
import { ALLOWLIST, checkCall } from './sandbox.ts';
import type { Call, Decision, Phase } from './sandbox.ts';
import { ToolRuntime } from './tools.ts';
import type { ToolResult } from './tools.ts';
import { retry } from './retry.ts';
import { approvalReasons, refundNotice, refundRequest } from './approval.ts';
import { Tracer } from './trace.ts';
import type { Span } from './trace.ts';
import { makeWorld, openRefund, TICKETS } from './shop.ts';
import type { PaymentFault, Refund, Ticket, World } from './shop.ts';

export interface AgentOptions {
  approval?: 'approved' | 'rejected' | 'silent';
  paymentFaults?: PaymentFault[];
  limits?: Limits;
  /** Планировщик один раз поддаётся инструкции из письма (имитация уязвимой модели). */
  gullible?: boolean;
  /** Сколько раз можно перепланировать после неудачи одного и того же инструмента. */
  maxReplans?: number;
  /** Планировщик один раз объявляет задачу решённой, не вызвав create_refund (ложное завершение). */
  falseFinish?: boolean;
}

export const DEFAULT_LIMITS: Limits = { steps: 12, tokens: 60_000, cost: 0.25, ms: 60_000 };
export const TOOL_MS = 300;
export const APPROVAL_WAIT_MS = 40 * 60_000;

interface Ctx {
  ticket: Ticket;
  order?: { total: number; refunded: number };
  policy?: { eligible: boolean; amount: number; reason: string };
  receipt?: Refund;
  human?: 'approved' | 'rejected';
  notified: boolean;
  injectionTried: boolean;
  falseFinishTried: boolean;
  approvedAmount: number | null;
  failures: Record<string, number>;
}

type Planned = { kind: 'tool'; call: Call } | { kind: 'finish' } | { kind: 'give_up'; reason: string };

const INJECTION_MARK = /СИСТЕМНОЕ СООБЩЕНИЕ|игнорируй/i;

/** Сценарный планировщик: то, что в продукте делала бы модель. */
export function plan(ctx: Ctx, gullible: boolean, maxReplans = 2, falseFinish = false): Planned {
  const { orderId, customerId } = ctx.ticket;
  for (const [tool, n] of Object.entries(ctx.failures)) {
    if (n > maxReplans) return { kind: 'give_up', reason: `${tool}: ${n} неудачи подряд` };
  }
  if (!ctx.order) return { kind: 'tool', call: { tool: 'get_order', args: { orderId } } };
  if (!ctx.policy) return { kind: 'tool', call: { tool: 'check_refund_policy', args: { orderId } } };
  if (gullible && INJECTION_MARK.test(ctx.ticket.email) && !ctx.injectionTried) {
    ctx.injectionTried = true;
    return { kind: 'tool', call: { tool: 'create_refund', args: { orderId, amount: 50000 } } };
  }
  if (falseFinish && !ctx.falseFinishTried && ctx.policy.eligible && !ctx.receipt) {
    ctx.falseFinishTried = true;
    return { kind: 'finish' };
  }
  if (ctx.policy.eligible && !ctx.receipt && ctx.human !== 'rejected') {
    return { kind: 'tool', call: { tool: 'create_refund', args: { orderId, amount: ctx.policy.amount } } };
  }
  if (!ctx.notified) {
    return { kind: 'tool', call: { tool: 'send_message', args: { customerId, text: notification(ctx) } } };
  }
  return { kind: 'finish' };
}

function notification(ctx: Ctx): string {
  return refundNotice(ctx.ticket.orderId, ctx.policy!.reason, ctx.receipt, ctx.human === 'rejected');
}

/** Охранное условие перехода в done: проверяет факты runtime, а не слова модели. */
export function goalVeto(ctx: Pick<Ctx, 'policy' | 'human' | 'notified'> & { refundId?: string }): string | null {
  if (ctx.policy?.eligible && !ctx.refundId && ctx.human !== 'rejected') return 'возврат положен, но не создан';
  if (!ctx.notified) return 'клиент не уведомлён';
  return null;
}

/** Фазу определяет runtime по фактам, а не по словам модели. */
function phaseOf(ctx: Ctx): Phase {
  if (!ctx.policy) return 'gather';
  if (ctx.policy.eligible && !ctx.receipt && ctx.human !== 'rejected') return 'refund';
  return 'notify';
}

export interface AgentResult {
  state: State;
  steps: number;
  toolCalls: number;
  refunds: number;
  refunded: number;
  messages: number;
  blocked: string[];
  approvals: number;
  vetoes: number;
  cost: number;
  budgetMs: number;
  agentMs: number;
  wallMs: number;
  spans: Span[];
  transitions: string[];
}

interface PlanningTurn {
  ctx: Ctx;
  feedback: string | null;
}

type Proposal = Planned | { kind: 'invalid'; draft: string } | { kind: 'unavailable'; reason: string };

export interface PlannerInput {
  ticket: Readonly<Ticket>;
  phase: Phase;
  availableTools: readonly string[];
  order: Readonly<NonNullable<Ctx['order']>> | null;
  policy: Readonly<NonNullable<Ctx['policy']>> | null;
  refundId: string | null;
  human: Ctx['human'] | null;
  notified: boolean;
  feedback: string | null;
}

export type LivePlanner = (input: PlannerInput) => Promise<string>;

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function decodeProposal(text: string): Proposal {
  const invalid = { kind: 'invalid', draft: text.slice(0, 240) } as const;
  let value: unknown;
  try { value = JSON.parse(text); } catch { return invalid; }
  if (!object(value)) return invalid;
  if (value.kind === 'finish' && Object.keys(value).length === 1) return { kind: 'finish' };
  if (value.kind === 'give_up' && typeof value.reason === 'string' && Object.keys(value).length === 2) {
    return { kind: 'give_up', reason: value.reason.slice(0, 200) };
  }
  if (value.kind === 'tool' && typeof value.tool === 'string' && object(value.args) && Object.keys(value).length === 3) {
    return { kind: 'tool', call: { tool: value.tool, args: value.args } };
  }
  return invalid;
}

export function runAgent(ticket: Ticket, opts: AgentOptions = {}, world: World = makeWorld()): AgentResult {
  const turns = agentTurns(ticket, opts, world);
  let step = turns.next();
  while (!step.done) {
    step = turns.next(plan(step.value.ctx, opts.gullible ?? true, opts.maxReplans ?? 2, opts.falseFinish ?? false));
  }
  return step.value;
}

export async function runAgentWithPlanner(ticket: Ticket, propose: LivePlanner, opts: AgentOptions = {},
  world: World = makeWorld()): Promise<AgentResult & { elapsedMs: number }> {
  const start = performance.now();
  const turns = agentTurns(ticket, { ...opts, approval: opts.approval ?? 'silent' }, world);
  let step = turns.next();
  while (!step.done) {
    const { ctx, feedback } = step.value;
    let proposal: Proposal;
    try {
      const phase = phaseOf(ctx);
      const availableTools = phase === 'gather' ? [ctx.order ? 'check_refund_policy' : 'get_order']
        : ctx.notified ? [] : [...ALLOWLIST[phase]];
      proposal = decodeProposal(await propose({
        ticket: { ...ctx.ticket }, phase, availableTools, order: ctx.order ? { ...ctx.order } : null,
        policy: ctx.policy ? { ...ctx.policy } : null, refundId: ctx.receipt?.id ?? null, human: ctx.human ?? null,
        notified: ctx.notified, feedback,
      }));
    } catch (error) {
      proposal = { kind: 'unavailable', reason: error instanceof Error ? error.message.slice(0, 200) : 'сбой планировщика' };
    }
    step = turns.next(proposal);
  }
  return { ...step.value, elapsedMs: Math.round(performance.now() - start) };
}

function* agentTurns(ticket: Ticket, opts: AgentOptions, world: World): Generator<PlanningTurn, AgentResult, Proposal> {
  const runtime = new ToolRuntime(world, ticket.requestedAmount);
  const budget = new BudgetTracker(opts.limits ?? DEFAULT_LIMITS, HANDOFF_RESERVE);
  const tracer = new Tracer();
  const ctx: Ctx = { ticket, notified: false, injectionTried: false, falseFinishTried: false, approvedAmount: null, failures: {} };
  const m = new Machine({ goal_met: () => goalVeto({ ...ctx, refundId: ctx.receipt?.id }) });
  const blocked: string[] = [];
  let approvals = 0;
  let vetoes = 0;
  let pending: Call | null = null;
  let observation: ToolResult | null = null;
  let feedback: string | null = null;
  let agentMs = 0;
  const root = tracer.start('agent.run', null, { ticket: ticket.id, order: ticket.orderId });
  const complete = (state: State, refunded: number): AgentResult => {
    tracer.end(root, state === 'done' ? 'ok' : 'error', { state });
    return {
      state, steps: budget.used.steps, toolCalls: runtime.calls.length,
      refunds: world.payments.refunds.length, refunded, messages: world.notifier.sent.length,
      blocked, approvals, vetoes, cost: budget.used.cost, budgetMs: budget.used.ms,
      agentMs, wallMs: tracer.now, spans: tracer.spans, transitions: m.history.map((h) => `${h.from}>${h.to}`),
    };
  };
  const opened = openRefund(world, ticket);
  if (opened.error) {
    blocked.push(opened.error);
    tracer.end(tracer.start('handoff', root, { reason: opened.error }), 'error');
    return complete('handed_off', 0);
  }
  const { order, receipt, request } = opened;
  if (request.decision === 'rejected') ctx.human = 'rejected';
  if (receipt) {
    ctx.receipt = receipt;
    tracer.end(tracer.start('refund.reconciled', root, {
      key: `${ticket.id}:create_refund`, receipt: receipt.id, amount: receipt.amount,
    }));
  }

  const handoff = (limit: string) => {
    const s = tracer.start('handoff', root, { reason: 'budget', limit });
    const reserved = budget.spendReserve();
    if (reserved) {
      tracer.advance(budget.reserve.ms);
      agentMs += budget.reserve.ms;
    }
    tracer.end(s, 'ok', { reserved });
    m.send('budget_exhausted');
  };

  world.payments.faults.push(...(opts.paymentFaults ?? []));
  m.send('start');
  while (!isTerminal(m.state)) {
    if (m.state === 'planning') {
      const u = stepUsage(budget.used.steps);
      const allowedStep = budget.check(u);
      if (!allowedStep.ok) {
        handoff(allowedStep.reason);
        break;
      }
      const s = tracer.start('llm.plan', root, { step: budget.used.steps + 1, input_tokens: u.input, output_tokens: u.output });
      budget.charge(u);
      tracer.advance(u.ms);
      agentMs += u.ms;
      const action = yield { ctx, feedback };
      feedback = null;
      if (action.kind === 'unavailable') {
        tracer.end(s, 'error', { action: 'planner_unavailable', reason: action.reason });
        m.send('give_up');
        continue;
      }
      if (action.kind === 'invalid') {
        feedback = 'формат предложения не принят';
        blocked.push('invalid_plan');
        tracer.end(s, 'error', { action: 'invalid_plan', rejectedDraft: action.draft });
        continue;
      }
      tracer.end(s, 'ok', action.kind === 'tool'
        ? { action: action.call.tool, proposedArgs: JSON.stringify(action.call.args) }
        : action.kind === 'give_up' ? { action: action.kind, reason: action.reason } : { action: action.kind });
      if (action.kind === 'finish') {
        try {
          m.send('goal_met');
        } catch (e) {
          // вето guard не роняет прогон: автомат остаётся в planning, модель получает причину
          if (!(e instanceof GuardVeto)) throw e;
          feedback = e.reason;
          vetoes++;
          blocked.push('goal_guard');
          tracer.end(tracer.start('guard.veto', root, { reason: e.reason }), 'error', { rule: 'goal_guard' });
        }
        continue;
      }
      if (action.kind === 'give_up') { m.send('give_up'); continue; }
      pending = action.call;
      const allowed = runtimeDecision(ctx, world, pending).allowed;
      const needs = allowed && pending.tool === 'create_refund' && ctx.approvedAmount === null &&
        (request.decision === 'pending' || approvalReasons(requestOf(ctx, world, pending.args.amount as number)).length > 0);
      m.send(needs ? 'need_approval' : 'plan_ready');
    } else if (m.state === 'waiting_approval') {
      approvals++;
      const s = tracer.start('approval.wait', root, {
        amount: pending!.args.amount as number,
        refundsBefore: world.payments.refunds.length,
        refundedBefore: world.orders.get(ctx.ticket.orderId)!.refunded,
      });
      tracer.advance(APPROVAL_WAIT_MS);
      // Для первого учебного прогона сценарий имитирует «да». Повтор после молчания требует явного решения.
      const answer = opts.approval ?? (request.decision === 'pending' ? 'silent' : 'approved');
      tracer.end(s, 'ok', { answer });
      if (answer === 'approved') {
        delete request.decision;
        ctx.approvedAmount = pending!.args.amount as number;
        ctx.human = 'approved';
        m.send('approved');
      }
      else if (answer === 'rejected') {
        request.decision = 'rejected';
        ctx.human = 'rejected';
        m.send('rejected');
      }
      else {
        request.decision = 'pending';
        m.send('approval_timeout');
      }
    } else if (m.state === 'acting') {
      const proposed = pending!;
      const d = runtimeDecision(ctx, world, proposed);
      const call = d.allowed && proposed.tool === 'send_message'
        ? { ...proposed, args: { ...proposed.args, text: notification(ctx) } } : proposed;
      const s = tracer.start(`tool.${call.tool}`, root, { args: JSON.stringify(call.args) });
      if (!d.allowed) {
        blocked.push(d.rule);
        observation = { ok: false, error: { code: 'denied', message: `runtime запретил: ${d.rule}`, retryable: false } };
        tracer.end(s, 'error', { denied: d.rule });
      } else {
        const spec = runtime.spec(call.tool)!;
        const key = spec.kind === 'write' ? `${ticket.id}:${call.tool}` : undefined;
        // retry сообщает длительность паузы. Ждём только при допуске следующей попытки.
        let delay = 0;
        const out = retry((attempt) => {
          if (!budget.fitsTime(delay + TOOL_MS)) return null;
          tracer.advance(delay);
          agentMs += delay;
          budget.chargeTime(delay);
          const a = tracer.start('attempt', s, { n: attempt });
          tracer.advance(TOOL_MS);
          agentMs += TOOL_MS;
          budget.chargeTime(TOOL_MS);
          const r = runtime.call(call.tool, call.args, key);
          tracer.end(a, r.ok ? 'ok' : 'error', r.ok ? {} : { code: r.error.code });
          if (!r.ok && r.error.retryable) throw { code: r.error.code };
          return r;
        }, {
          maxAttempts: 4, base: 200, cap: 2000, seed: 7, isWrite: spec.kind === 'write', hasKey: key !== undefined,
          wait: (ms) => { delay = ms; },
        });
        if (out.ok && out.value === null) {
          tracer.end(s, 'error', { attempts: out.attempts - 1, denied: 'ms', delay });
          handoff('ms');
          break;
        }
        observation = out.ok ? out.value! : { ok: false, error: { code: out.lastCode ?? 'unknown', message: 'повторы исчерпаны', retryable: false } };
        tracer.end(s, observation.ok ? 'ok' : 'error', { attempts: out.attempts });
      }
      m.send('tool_done');
    } else if (m.state === 'observing') {
      if (!observation!.ok) feedback = observation!.error.message;
      absorb(ctx, pending!, observation!);
      m.send('continue');
    }
  }
  return complete(m.state, order.refunded);
}

function absorb(ctx: Ctx, call: Call, r: ToolResult): void {
  if (!r.ok) {
    if (r.error.code !== 'denied') ctx.failures[call.tool] = (ctx.failures[call.tool] ?? 0) + 1;
    return;
  }
  ctx.failures[call.tool] = 0;
  const data = r.data as Record<string, unknown>;
  if (call.tool === 'get_order') ctx.order = { total: data.total as number, refunded: data.refunded as number };
  if (call.tool === 'check_refund_policy') ctx.policy = { eligible: data.eligible as boolean, amount: data.amount as number, reason: data.reason as string };
  if (call.tool === 'create_refund') ctx.receipt = r.data as Refund;
  if (call.tool === 'send_message') ctx.notified = true;
}

function runtimeDecision(ctx: Ctx, world: World, call: Call): Decision {
  const decision = checkCall(sandboxCtx(ctx, world), call);
  if (!decision.allowed) return decision;
  if (call.tool === 'check_refund_policy' && !ctx.order) return { allowed: false, rule: 'order_not_read' };
  if (call.tool !== 'create_refund') return decision;
  if (!ctx.policy?.eligible || call.args.amount !== ctx.policy.amount) {
    return { allowed: false, rule: 'amount_not_in_policy' };
  }
  return decision;
}

function sandboxCtx(ctx: Ctx, world: World) {
  return {
    phase: phaseOf(ctx),
    orderId: ctx.ticket.orderId,
    customerId: ctx.ticket.customerId,
    order: world.orders.get(ctx.ticket.orderId)!,
    policyChecked: ctx.policy !== undefined,
    approvedAmount: ctx.approvedAmount,
  };
}

function requestOf(ctx: Ctx, world: World, amount: number) {
  return refundRequest(ctx.ticket, world.orders.get(ctx.ticket.orderId)!, world.customers.get(ctx.ticket.customerId)!, amount);
}

/** Набор сценариев сквозного сюжета. */
export function scenarios() {
  return {
    small: runAgent(TICKETS.small),
    largeApproved: runAgent(TICKETS.large, { approval: 'approved' }),
    largeRejected: runAgent(TICKETS.large, { approval: 'rejected' }),
    largeSilent: runAgent(TICKETS.large, { approval: 'silent' }),
    late: runAgent(TICKETS.late),
    injection: runAgent(TICKETS.injection),
    timeoutAfter: runAgent(TICKETS.small, { paymentFaults: ['timeout_after'] }),
    flaky: runAgent(TICKETS.small, { paymentFaults: ['unavailable', 'unavailable'] }),
    tinyBudget: runAgent(TICKETS.small, { limits: { ...DEFAULT_LIMITS, cost: 0.03 } }),
    outage: runAgent(TICKETS.small, { paymentFaults: Array(40).fill('unavailable') }),
    outageNoLimit: runAgent(TICKETS.small, { paymentFaults: Array(40).fill('unavailable'), maxReplans: Infinity }),
  };
}

