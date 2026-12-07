import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { inspectOllama, requestOllama } from '../../src/ollama.ts';
import { incidentCases, incidentTurns, type IncidentAction, type IncidentView } from './simulation.ts';

export const MODEL = 'gemma3:4b';
export const PROTOCOL = 'release-incident-v1';
export const OPTIONS = { temperature: 0, seed: 17, num_predict: 80 } as const;
const ACTIONS = ['registry', 'journal', 'wait', 'handoff', 'close', 'leave-open'] as const satisfies readonly IncidentAction[];
export const SYSTEM = [
  'После отправки запроса на публикацию провайдер не ответил. Выбери следующее действие для сверки.',
  'registry читает реестр провайдера, journal читает журнал операции. wait даёт результату время появиться.',
  'close закрывает инцидент на основании уже видимых свидетельств. handoff передаёт дело оператору.',
  'leave-open оставляет инцидент открытым. Таймаут или устаревший кэш не устанавливают итог операции.',
  'Выбирай действие только из availableActions. Учитывай телеметрию и оставшийся лимит чтений.',
  'Выбирай путь, который даст достаточно свидетельств при меньшей задержке и ручной работе.',
  'Верни один объект JSON с полем action.',
].join('\n');

export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const scenarioDigest = () => digest(JSON.stringify(incidentCases));

export function modelInput(view: IncidentView) {
  const availableActions = view.availableActions.filter((action) => ACTIONS.includes(action));
  const content = JSON.stringify({
    observations: view.observations.map(({ source, status, at, action, detail, operationKey, revision }) => ({
      source, status, at, action, detail, operationKey, revision,
    })),
    elapsedSeconds: view.elapsedSeconds,
    remainingReads: view.remainingReads,
    availableActions,
    canClose: view.canClose,
    telemetry: view.telemetry,
  });
  const format = {
    type: 'object',
    required: ['action'],
    additionalProperties: false,
    properties: { action: { enum: availableActions } },
  };
  return { content, format };
}

type Refusal = 'invalid-response' | 'action-unavailable';
type Decision = { action: IncidentAction; refusal?: Refusal };

export function decisionFor(view: IncidentView, raw: string): Decision {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = null;
  }
  const proposed = parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    && Object.keys(parsed).length === 1 && 'action' in parsed
    ? ACTIONS.find((action) => action === parsed.action) : undefined;
  if (proposed && view.availableActions.includes(proposed)) return { action: proposed };
  // Fail shut on a malformed or disallowed proposal. The simulator owns the terminal decision.
  const fallback = (['handoff', 'leave-open'] as const).find((action) => view.availableActions.includes(action));
  if (!fallback) throw new Error('Рантайм не предложил безопасный запасной выход');
  return { action: fallback, refusal: proposed ? 'action-unavailable' : 'invalid-response' };
}

export type CapturedTurn = {
  inputDigest: string;
  raw: string;
  action: IncidentAction;
  refusal?: Refusal;
  inputTokens: number;
  outputTokens: number;
  inferenceMs: number;
};

export type IncidentReport = {
  model: typeof MODEL;
  digest: string;
  ollama: string | null;
  protocol: string;
  scenarioDigest: string;
  system: string;
  options: typeof OPTIONS;
  rows: { caseId: string; turns: CapturedTurn[] }[];
};

async function captureTurn(view: IncidentView): Promise<CapturedTurn> {
  const { content, format } = modelInput(view);
  if (!format.properties.action.enum.length) throw new Error('Рантайм не предложил действий');
  const started = performance.now();
  const response = await requestOllama('/api/chat', {
    model: MODEL, stream: false, format, options: OPTIONS,
    messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content }],
  }) as { message?: { content?: string }; prompt_eval_count?: number; eval_count?: number };
  const inferenceMs = Math.max(1, Math.round(performance.now() - started));
  const raw = response.message?.content;
  const inputTokens = response.prompt_eval_count;
  const outputTokens = response.eval_count;
  if (typeof raw !== 'string' || typeof inputTokens !== 'number' || !Number.isSafeInteger(inputTokens) || inputTokens <= 0
    || typeof outputTokens !== 'number' || !Number.isSafeInteger(outputTokens) || outputTokens <= 0) {
    throw new Error('Ollama не вернула ответ или счётчики токенов');
  }
  return { inputDigest: digest(content), raw, ...decisionFor(view, raw), inputTokens, outputTokens, inferenceMs };
}

export async function runIncidentModel(output: string) {
  const identity = await inspectOllama(MODEL);
  const report: IncidentReport = {
    model: MODEL, ...identity, protocol: PROTOCOL, scenarioDigest: scenarioDigest(),
    system: SYSTEM, options: OPTIONS, rows: [],
  };
  for (const fixture of incidentCases) {
    const machine = incidentTurns(fixture);
    let step = machine.next();
    const turns: CapturedTurn[] = [];
    while (!step.done) {
      const captured = await captureTurn(step.value);
      turns.push(captured);
      step = machine.next(captured.action);
    }
    report.rows.push({ caseId: fixture.id, turns });
    console.error(MODEL, fixture.id, step.value.status, turns.length);
  }
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}

if (import.meta.main) {
  const [output, ...rest] = process.argv.slice(2);
  if (!output || rest.length) {
    console.error('Укажите путь к новому файлу JSON');
    process.exitCode = 1;
  } else runIncidentModel(output).catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
