import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { TICKETS, type Ticket } from '../../src/shop.ts';
import { localOrderTool, record, type OrderTool } from './agent.ts';

export const MCP_VERSION = '2025-11-25';
const TOOL = {
  name: 'get_order',
  description: 'Читает товар и стоимость заказа, закреплённого за заявкой.',
  inputSchema: { type: 'object', properties: { orderId: { type: 'string' } }, required: ['orderId'], additionalProperties: false },
  annotations: { readOnlyHint: true },
};

type Id = string | number | null;
interface Reply {
  jsonrpc: '2.0';
  id: Id;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

const rpcError = (id: Id, code: number, message: string): Reply => ({ jsonrpc: '2.0', id, error: { code, message } });

/** Локальный учебный поднабор MCP: один инструмент и одна рабочая сессия. */
export function makeMcpSession(ticket: Ticket) {
  const readOrder = localOrderTool(ticket);
  let state: 'new' | 'initializing' | 'ready' = 'new';
  return (request: unknown): Reply | undefined => {
    if (!record(request) || request.jsonrpc !== '2.0' || typeof request.method !== 'string') {
      return rpcError(null, -32600, 'Invalid Request');
    }
    if (!Object.hasOwn(request, 'id')) {
      if (state === 'initializing' && request.method === 'notifications/initialized') state = 'ready';
      return undefined;
    }
    const id = request.id;
    if (typeof id !== 'string' && !(typeof id === 'number' && Number.isSafeInteger(id))) {
      return rpcError(null, -32600, 'Invalid Request ID');
    }
    const reply = (result: Record<string, unknown>): Reply => ({ jsonrpc: '2.0', id, result });
    if (request.method === 'ping') return reply({});
    if (request.method === 'initialize') {
      if (state !== 'new' || !record(request.params) || typeof request.params.protocolVersion !== 'string' ||
        !record(request.params.capabilities) || !record(request.params.clientInfo) ||
        typeof request.params.clientInfo.name !== 'string' || typeof request.params.clientInfo.version !== 'string') {
        return rpcError(id, -32602, 'Invalid initialize parameters');
      }
      state = 'initializing';
      return reply({ protocolVersion: MCP_VERSION, capabilities: { tools: {} },
        serverInfo: { name: 'order-lab', version: '1.0.0' } });
    }
    if (state !== 'ready') return rpcError(id, -32000, 'Session is not initialized');
    if (request.method === 'tools/list') return reply({ tools: [TOOL] });
    if (request.method !== 'tools/call') return rpcError(id, -32601, 'Method not found');
    if (!record(request.params) || request.params.name !== TOOL.name) {
      return rpcError(id, -32602, 'Unknown tool');
    }
    const args = request.params.arguments;
    if (!record(args) || Object.keys(args).length !== 1 || typeof args.orderId !== 'string') {
      return reply({ isError: true, content: [{ type: 'text', text: 'Ожидается один строковый orderId.' }] });
    }
    try {
      const result = readOrder(args.orderId);
      return reply({ content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result });
    } catch {
      return reply({ isError: true, content: [{ type: 'text', text: 'Заказ недоступен в этой задаче.' }] });
    }
  };
}

export async function withMcpOrderTool<T>(run: (tool: OrderTool) => Promise<T>): Promise<T> {
  const child = spawn(process.execPath, [import.meta.filename], { stdio: ['pipe', 'pipe', 'inherit'], timeout: 5000, killSignal: 'SIGKILL' });
  let failure: Error | undefined;
  child.on('error', (error) => { failure = error; });
  child.stdin.on('error', (error) => { failure = error; });
  const closed = new Promise<number | null>((resolve) => child.once('close', resolve));
  const reader = createInterface({ input: child.stdout, crlfDelay: Infinity });
  const lines = reader[Symbol.asyncIterator]();
  let id = 0;
  async function request(method: string, params?: object) {
    const expected = ++id;
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: expected, method, params }) + '\n');
    const line = await lines.next();
    if (line.done) throw failure ?? new Error('MCP сервер завершился без ответа.');
    const reply: unknown = JSON.parse(line.value);
    if (!record(reply) || reply.jsonrpc !== '2.0' || reply.id !== expected || !record(reply.result)) {
      throw new Error(`Некорректный ответ MCP на ${method}.`);
    }
    return reply.result;
  }
  let value: T;
  let code: number | null;
  try {
    const init = await request('initialize', { protocolVersion: MCP_VERSION, capabilities: {},
      clientInfo: { name: 'first-agent', version: '1.0.0' } });
    if (init.protocolVersion !== MCP_VERSION || !record(init.capabilities) || !record(init.capabilities.tools)) {
      throw new Error('Сервер не подтвердил нужную версию и инструменты MCP.');
    }
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    const listing = await request('tools/list');
    if (!Array.isArray(listing.tools) || !listing.tools.some((tool) => record(tool) && tool.name === TOOL.name)) {
      throw new Error('Сервер не объявил get_order.');
    }
    value = await run(async (orderId) => {
      const result = await request('tools/call', { name: TOOL.name, arguments: { orderId } });
      if (result.isError || !record(result.structuredContent)) throw new Error('Инструмент MCP не вернул заказ.');
      return result.structuredContent;
    });
  } finally {
    child.stdin.end();
    reader.close();
    code = await closed;
  }
  if (failure || code !== 0) throw failure ?? new Error(`Сервер MCP остановился с кодом ${code}.`);
  return value;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const session = makeMcpSession(TICKETS.small);
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    let request: unknown;
    try {
      request = JSON.parse(line);
    } catch {
      process.stdout.write(JSON.stringify(rpcError(null, -32700, 'Parse error')) + '\n');
      continue;
    }
    const response = session(request);
    if (response) process.stdout.write(JSON.stringify(response) + '\n');
  }
}
