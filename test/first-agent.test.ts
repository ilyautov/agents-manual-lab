import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { TICKETS } from '../src/shop.ts';
import { diagnoseFirstAgent, localOrderTool, runFirstAgent, starterPlanner } from '../labs/first-agent/agent.ts';
import { makeMcpSession, MCP_VERSION, withMcpOrderTool } from '../labs/first-agent/mcp.ts';

const ticket = TICKETS.small;
const readOrder = { kind: 'tool', name: 'get_order', args: { orderId: ticket.orderId } };
const expected = { orderId: ticket.orderId, item: 'наушники', total: 1990 };

test('агент завершает чтение только после подтверждённого заказа', async () => {
  const report = await runFirstAgent(ticket, localOrderTool(ticket), starterPlanner);
  assert.equal(report.state, 'done');
  assert.deepEqual(report.evidence, expected);
  assert.equal(diagnoseFirstAgent(report, expected).passed, true);
  assert.deepEqual(diagnoseFirstAgent({ ...report, evidence: { ...expected, total: 1991 } }, expected),
    { passed: false, cause: 'wrong_evidence' });
  assert.deepEqual(diagnoseFirstAgent({ ...report, trace: [] }, expected),
    { passed: false, cause: 'invalid_completion_trace' });
  assert.deepEqual(report.trace.map(({ event }) => event), ['order_read', 'finished']);
});

test('отказ в завершении и неверный идентификатор не становятся вызовами инструмента', async () => {
  const proposals = [{ kind: 'finish' }, { ...readOrder, args: { orderId: 'A-1002' } }, readOrder, { kind: 'finish' }];
  const calls: string[] = [];
  const tool = localOrderTool(ticket);
  const report = await runFirstAgent(ticket, (orderId) => {
    calls.push(orderId);
    return tool(orderId);
  }, () => proposals.shift());
  assert.deepEqual(calls, [ticket.orderId]);
  assert.equal(report.state, 'done');
  assert.deepEqual(report.trace.map(({ event }) => event), ['missing_evidence', 'foreign_order', 'order_read', 'finished']);
});

test('оценка компонентов различает ошибку предложения и отказ инструмента при одном итоговом статусе', async () => {
  const invalid = await runFirstAgent(ticket, localOrderTool(ticket), () => ({ kind: 'tool', name: 'unknown' }));
  const unavailable = await runFirstAgent(ticket, () => { throw new Error('симулятор недоступен'); }, () => readOrder);
  assert.equal(invalid.state, 'handed_off');
  assert.equal(unavailable.state, 'handed_off');
  assert.equal(diagnoseFirstAgent(invalid, expected).cause, 'proposal_invalid');
  assert.equal(diagnoseFirstAgent(unavailable, expected).cause, 'tool_error');
  const earlierVeto = { step: 1, event: 'missing_evidence' as const };
  assert.equal(diagnoseFirstAgent({ ...unavailable, trace: [earlierVeto, ...unavailable.trace] }, expected).cause, 'tool_error');
});

test('проверка результата обнаруживает ложный успех и отказ сервера вернуть ожидаемый заказ', async () => {
  const report = await runFirstAgent(ticket, () => ({ orderId: 'A-1002', item: 'другой заказ', total: 12500 }), starterPlanner);
  assert.equal(report.state, 'handed_off');
  assert.equal(diagnoseFirstAgent(report, expected).cause, 'tool_error');
  assert.equal(diagnoseFirstAgent({ ...report, state: 'done' }, expected).passed, false);
});

test('MCP-сервер выдаёт список инструментов только после initialize и уведомления клиента', () => {
  const session = makeMcpSession(ticket);
  assert.equal(session({ jsonrpc: '2.0', id: 1, method: 'tools/list' })?.error?.code, -32000);
  const init = session({ jsonrpc: '2.0', id: 2, method: 'initialize',
    params: { protocolVersion: MCP_VERSION, capabilities: {}, clientInfo: { name: 'test', version: '1' } } });
  assert.equal(init?.result?.protocolVersion, MCP_VERSION);
  assert.equal(session({ jsonrpc: '2.0', id: 3, method: 'tools/list' })?.error?.code, -32000);
  assert.equal(session({ jsonrpc: '2.0', method: 'notifications/initialized' }), undefined);
  const listed = session({ jsonrpc: '2.0', id: 4, method: 'tools/list' })?.result?.tools;
  assert.ok(Array.isArray(listed));
  assert.deepEqual(listed.map((tool) => tool.name), ['get_order']);
  const denied = session({ jsonrpc: '2.0', id: 5, method: 'tools/call',
    params: { name: 'get_order', arguments: { orderId: 'A-1002' } } });
  assert.equal(denied?.result?.isError, true);
});

test('отдельный процесс MCP и локальный адаптер дают одинаковый результат', async () => {
  const local = await runFirstAgent(ticket, localOrderTool(ticket), starterPlanner);
  const remote = await withMcpOrderTool((tool) => runFirstAgent(ticket, tool, starterPlanner));
  assert.deepEqual(remote, local);
});

test('команда диагностики печатает причины по шагам, включая исправленное предложение', () => {
  const script = fileURLToPath(new URL('../labs/first-agent/run.ts', import.meta.url));
  const result = JSON.parse(execFileSync(process.execPath, [script, 'diagnose'], { encoding: 'utf8' }));
  assert.deepEqual(result.runs.map((run: { assessment: { cause: string } }) => run.assessment.cause),
    ['proposal_invalid', 'tool_error', null]);
  assert.equal(result.runs[2].report.trace[0].event, 'missing_evidence');
});
