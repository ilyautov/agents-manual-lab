import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decisionFor, modelInput } from '../labs/release-incident/live.ts';
import { replayIncidentReport } from '../labs/release-incident/observed.ts';
import type { IncidentView } from '../labs/release-incident/simulation.ts';

const publicView = {
  observations: [{ source: 'submit', status: 'timeout', at: 0, fixtureEffect: 'committed-hidden' }],
  elapsedSeconds: 0,
  remainingReads: 2,
  availableActions: ['registry', 'journal', 'handoff', 'leave-open'],
  canClose: false,
  telemetry: 'normal',
  fixtureId: 'case-hidden',
} as const satisfies IncidentView & { fixtureId: string; observations: readonly { fixtureEffect: string }[] };

test('в модели остаются наблюдение и доступные действия, скрытый результат остаётся в среде', () => {
  const { content, format } = modelInput(publicView);
  assert.deepEqual(JSON.parse(content).observations, [{ source: 'submit', status: 'timeout', at: 0 }]);
  assert.ok(!content.includes('hidden'));
  assert.deepEqual(format.properties.action.enum, ['registry', 'journal', 'handoff', 'leave-open']);
});

test('недоступное завершение и недопустимый ответ заменяются передачей', () => {
  assert.deepEqual(decisionFor(publicView, '{"action":"close"}'), { action: 'handoff', refusal: 'action-unavailable' });
  assert.deepEqual(decisionFor(publicView, '{"action":"retry"}'), { action: 'handoff', refusal: 'invalid-response' });
  assert.deepEqual(decisionFor(publicView, '{"action":"journal","reason":"retry"}'), {
    action: 'handoff', refusal: 'invalid-response',
  });
  assert.deepEqual(decisionFor(publicView, '{"action":"registry"}'), { action: 'registry' });
});

test('воспроизведение отчёта проверяет хеш входа, формат ответа, измерения и полноту шагов', () => {
  const saved = readFileSync(new URL('../docs/experiments/release-incident-gemma.json', import.meta.url), 'utf8');
  const rows = replayIncidentReport(saved);
  assert.ok(rows.length > 0);
  assert.ok(rows.every(({ turns }) => turns.length > 0));
  const altered = JSON.parse(saved);
  altered.rows[0].turns[0].inputDigest = '0'.repeat(64);
  assert.throws(() => replayIncidentReport(JSON.stringify(altered)), /Не совпадает хеш входа модели/u);
  const invalidResponse = JSON.parse(saved);
  invalidResponse.rows[0].turns[0].raw = null;
  assert.throws(() => replayIncidentReport(JSON.stringify(invalidResponse)), /Неверный формат ответа/u);
  const invalidCount = JSON.parse(saved);
  invalidCount.rows[0].turns[0].inputTokens = 0;
  assert.throws(() => replayIncidentReport(JSON.stringify(invalidCount)), /Неверные измерения/u);
  const truncated = JSON.parse(saved);
  truncated.rows[0].turns.pop();
  assert.throws(() => replayIncidentReport(JSON.stringify(truncated)), /Недостающий шаг/u);
});
