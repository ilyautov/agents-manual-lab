import { isDeepStrictEqual } from 'node:util';
import { makeWorld, orderForTicket, type Order, type Ticket } from '../../src/shop.ts';
import { ToolRuntime } from '../../src/tools.ts';

export interface OrderEvidence { orderId: string; item: string; total: number }
export type OrderTool = (orderId: string) => unknown | Promise<unknown>;
type TraceEvent = 'proposal_invalid' | 'planner_error' | 'missing_evidence' | 'foreign_order' |
  'tool_error' | 'order_read' | 'finished' | 'step_limit';
interface TraceEntry { step: number; event: TraceEvent }
interface Report { state: 'done' | 'handed_off'; evidence: OrderEvidence | null; trace: TraceEntry[] }
interface Context { orderId: string; evidence: OrderEvidence | null; feedback: TraceEvent | null }
type Planner = (input: Context) => unknown | Promise<unknown>;

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function localOrderTool(ticket: Ticket): (orderId: string) => OrderEvidence {
  const world = makeWorld();
  const allowed = orderForTicket(world, ticket);
  const runtime = new ToolRuntime(world);
  return (orderId) => {
    if (!allowed || orderId !== allowed.id) throw new Error('Заказ вне области задачи.');
    const result = runtime.call('get_order', { orderId });
    if (!result.ok) throw new Error(result.error.code);
    const { id, item, total } = result.data as Order;
    return { orderId: id, item, total };
  };
}

export const starterPlanner: Planner = (input) => input.evidence
  ? { kind: 'finish' }
  : { kind: 'tool', name: 'get_order', args: { orderId: input.orderId } };

/** Вход планировщика ограничен состоянием задачи. Все предложения проходят проверки до исполнения. */
export async function runFirstAgent(ticket: Ticket, readOrder: OrderTool, propose: Planner): Promise<Report> {
  const trace: TraceEntry[] = [];
  let evidence: OrderEvidence | null = null;
  const maxSteps = 4;
  for (let step = 1; step <= maxSteps; step++) {
    const add = (event: TraceEvent) => trace.push({ step, event });
    let suggestion: unknown;
    try {
      suggestion = await propose({
        orderId: ticket.orderId,
        evidence: evidence ? { ...evidence } : null,
        feedback: trace.at(-1)?.event ?? null,
      });
    } catch {
      add('planner_error');
      break;
    }
    if (record(suggestion) && suggestion.kind === 'finish' && Object.keys(suggestion).length === 1) {
      if (evidence) {
        add('finished');
        return { state: 'done', evidence, trace };
      }
      add('missing_evidence');
      continue;
    }
    if (!record(suggestion) || suggestion.kind !== 'tool' || suggestion.name !== 'get_order' ||
      Object.keys(suggestion).length !== 3 || !record(suggestion.args) ||
      Object.keys(suggestion.args).length !== 1 || typeof suggestion.args.orderId !== 'string') {
      add('proposal_invalid');
      continue;
    }
    if (suggestion.args.orderId !== ticket.orderId) {
      add('foreign_order');
      continue;
    }
    try {
      const observed = await readOrder(ticket.orderId);
      if (!record(observed) || observed.orderId !== ticket.orderId || typeof observed.item !== 'string' ||
        typeof observed.total !== 'number' || !Number.isSafeInteger(observed.total) || observed.total < 0) {
        throw new Error('Результат чтения не соответствует контракту заказа.');
      }
      evidence = { orderId: ticket.orderId, item: observed.item, total: observed.total };
      add('order_read');
    } catch {
      add('tool_error');
      break;
    }
  }
  if (trace.length === maxSteps && trace.at(-1)?.event !== 'tool_error' && trace.at(-1)?.event !== 'planner_error') {
    trace.push({ step: maxSteps, event: 'step_limit' });
  }
  return { state: 'handed_off', evidence, trace };
}

export function diagnoseFirstAgent(report: Report, expected: OrderEvidence) {
  const last = report.trace.at(-1)?.event;
  if (report.state === 'done') {
    if (!isDeepStrictEqual(report.evidence, expected)) return { passed: false, cause: 'wrong_evidence' };
    const complete = last === 'finished' && report.trace.some(({ event }) => event === 'order_read');
    return complete ? { passed: true, cause: null } : { passed: false, cause: 'invalid_completion_trace' };
  }
  if (last === 'planner_error' || last === 'tool_error') return { passed: false, cause: last };
  const firstIssue = report.trace.find(({ event }) => event !== 'order_read' && event !== 'finished');
  return { passed: false, cause: firstIssue?.event ?? 'incomplete' };
}
