import { readFileSync } from 'node:fs';
import {
  decisionFor, digest, MODEL, modelInput, OPTIONS, PROTOCOL, scenarioDigest, SYSTEM, type IncidentReport,
} from './live.ts';
import { incidentCases, incidentTurns } from './simulation.ts';

export function replayIncidentReport(raw: string) {
  const report = JSON.parse(raw) as IncidentReport;
  if (!report || report.model !== MODEL || typeof report.digest !== 'string' || !/^[a-f0-9]{64}$/u.test(report.digest)
    || typeof report.ollama !== 'string' || !report.ollama || report.protocol !== PROTOCOL || report.scenarioDigest !== scenarioDigest()
    || report.system !== SYSTEM || report.options?.temperature !== OPTIONS.temperature
    || report.options.seed !== OPTIONS.seed || report.options.num_predict !== OPTIONS.num_predict
    || Object.keys(report.options).length !== Object.keys(OPTIONS).length
    || !Array.isArray(report.rows) || report.rows.length !== incidentCases.length) {
    throw new Error('Сохранённый прогон не соответствует корпусу или конфигурации опыта');
  }
  const pending = new Map(incidentCases.map((fixture) => [fixture.id, fixture]));
  return report.rows.map((row) => {
    const fixture = row && pending.get(row.caseId);
    if (!fixture || !Array.isArray(row.turns)) throw new Error('Посторонний или повторный сценарий');
    pending.delete(row.caseId);
    const machine = incidentTurns(fixture);
    let step = machine.next();
    for (const turn of row.turns) {
      if (step.done) throw new Error(`Лишний шаг: ${row.caseId}`);
      if (!turn || digest(modelInput(step.value).content) !== turn.inputDigest) {
        throw new Error(`Не совпадает хеш входа модели: ${row.caseId}`);
      }
      if (typeof turn.raw !== 'string') throw new Error(`Неверный формат ответа модели: ${row.caseId}`);
      if (![turn.inputTokens, turn.outputTokens, turn.inferenceMs].every((n) => Number.isSafeInteger(n) && n > 0)) {
        throw new Error(`Неверные измерения: ${row.caseId}. Число токенов и время должны быть целыми и положительными`);
      }
      const reproduced = decisionFor(step.value, turn.raw);
      if (reproduced.action !== turn.action || reproduced.refusal !== turn.refusal) {
        throw new Error(`Действие не совпало с сохранённым ответом: ${row.caseId}`);
      }
      step = machine.next(reproduced.action);
    }
    if (!step.done) throw new Error(`Недостающий шаг: ${row.caseId}`);
    return { result: step.value, turns: row.turns };
  });
}

function loadObserved() {
  return replayIncidentReport(readFileSync(
    new URL('../../docs/experiments/release-incident-gemma.json', import.meta.url), 'utf8',
  ));
}

export function liveIncidentNumbers() {
  const rows = loadObserved();
  const turns = rows.flatMap((row) => row.turns);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const inferenceMs = sum(turns.map((turn) => turn.inferenceMs));
  return {
    cases: rows.length,
    correct: rows.filter(({ result }) => result.closedCorrect).length,
    unsafe: rows.filter(({ result }) => result.unsafe).length,
    unresolved: rows.filter(({ result }) => result.unresolved).length,
    reads: sum(rows.map(({ result }) => result.reads)),
    waits: sum(rows.map(({ result }) => result.waits)),
    operatorCases: rows.filter(({ result }) => result.handoffs > 0).length,
    operatorSeconds: sum(rows.map(({ result }) => result.operatorSeconds)),
    elapsedSeconds: sum(rows.map(({ result }) => result.elapsedSeconds)),
    modelCalls: turns.length,
    inputTokens: sum(turns.map((turn) => turn.inputTokens)),
    outputTokens: sum(turns.map((turn) => turn.outputTokens)),
    modelMs: inferenceMs,
    modelSeconds: (inferenceMs / 1000).toFixed(1).replace('.', ','),
    invalidResponses: turns.filter((turn) => turn.refusal === 'invalid-response').length,
    guardRefusals: turns.filter((turn) => turn.refusal === 'action-unavailable').length,
  };
}

if (import.meta.main) console.log(JSON.stringify({ ...liveIncidentNumbers(), rows: loadObserved() }, null, 2));
