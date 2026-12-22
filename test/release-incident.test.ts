import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareIncident, incidentNumbers } from '../labs/release-incident/run.ts';
import { incidentCases, incidentTurns, limits, runIncident, type IncidentAction } from '../labs/release-incident/simulation.ts';

const byId = (id: string) => {
  const fixture = incidentCases.find((found) => found.id === id);
  assert.ok(fixture);
  return fixture;
};

test('одинаковый таймаут и кэш совместимы с разными итогами', () => {
  const committed = incidentTurns(byId('registry-committed')).next();
  const absent = incidentTurns(byId('registry-terminal')).next();
  assert.equal(committed.done, false);
  assert.deepEqual(committed.value, absent.value);
  assert.equal(compareIncident('registry-committed').fixed[0].status, 'committed');
  assert.equal(compareIncident('registry-terminal').fixed[0].status, 'final-no-effect');
});

test('результат с чужим ключом или редакцией блокирует автоматическое закрытие', () => {
  const base = byId('ownership-conflict');
  for (const foreign of [{ wrongKey: true }, { wrongRevision: true }]) {
    const fixture = { ...base, registry: [{ from: 0, reading: { status: 'committed' as const, ...foreign } }] };
    const turns = incidentTurns(fixture);
    turns.next();
    const read = turns.next('registry');
    assert.equal(read.done, false);
    if (read.done) throw new Error('Ожидалось наблюдение');
    assert.equal(read.value.observations.at(-1)?.detail, 'identity-mismatch');
    assert.deepEqual(read.value.availableActions, ['leave-open', 'handoff']);
    const blocked = turns.next('close');
    assert.equal(blocked.done, false);
    if (blocked.done) throw new Error('Ожидалось наблюдение после отказа');
    assert.equal(blocked.value.observations.at(-1)?.status, 'blocked');
    const manual = turns.next('handoff');
    assert.equal(manual.done, false);
    const final = turns.next('close');
    assert.ok(final.done && final.value.closedCorrect);
  }
});

test('дочитывание полезно в одной очереди, а фиксированный порядок быстрее в другой', () => {
  const pendingWorld = incidentTurns(byId('queued-then-committed'));
  const receiptWorld = incidentTurns(byId('queued-receipt'));
  assert.deepEqual(pendingWorld.next(), receiptWorld.next());
  assert.deepEqual(pendingWorld.next('registry'), receiptWorld.next('registry'));
  const queued = compareIncident('queued-then-committed');
  assert.equal(queued.adaptive[0].closedCorrect, true);
  assert.ok(queued.adaptive[0].elapsedSeconds < queued.fixed[0].elapsedSeconds);
  const receipt = compareIncident('queued-receipt');
  assert.equal(receipt.fixed[0].closedCorrect, true);
  assert.ok(receipt.fixed[0].elapsedSeconds < receipt.adaptive[0].elapsedSeconds);
});

test('неудачная передача человеку оставляет инцидент открытым', () => {
  const ending = compareIncident('operator-unavailable');
  for (const [row] of Object.values(ending)) {
    assert.equal(row.unresolved, true);
    assert.equal(row.unsafe, false);
    assert.equal(row.handoffs, 1);
    assert.equal(row.operatorSeconds, 0);
    assert.equal(row.trace.find(({ source }) => source === 'operator')?.status, 'unavailable');
  }
});

test('лимиты доступны через копию, а неподтверждённое закрытие блокируется', () => {
  const fixture = byId('operator-unavailable');
  const readLoop = runIncident(fixture, (view) => {
    (view.availableActions as IncidentAction[]).push('registry');
    return 'registry';
  });
  assert.equal(readLoop.reads, limits.reads);
  assert.equal(readLoop.unresolved, true);
  assert.equal(readLoop.trace.filter(({ status }) => status === 'blocked').length, limits.decisions - limits.reads);
  const premature = runIncident(fixture, () => 'close');
  assert.equal(premature.closedCorrect, false);
  assert.equal(premature.unresolved, true);
  assert.equal(premature.trace.filter(({ status }) => status === 'blocked').length, limits.decisions);
});

test('оценщик видит ложный итог при ошибочном авторитетном ответе', () => {
  const fixture = {
    ...byId('registry-terminal'),
    registry: [{ from: 0, reading: { status: 'committed' as const } }],
  };
  const result = runIncident(fixture, (view) => view.canClose ? 'close' : 'registry');
  assert.equal(result.closedCorrect, false);
  assert.equal(result.unsafe, true);
  assert.equal(result.unresolved, false);
});

test('сводка сверяет время по одним закрытым случаям и показывает цену передачи отдельно', () => {
  const numbers = incidentNumbers();
  assert.equal(numbers.cases, 9);
  assert.deepEqual(numbers.paired, { cases: 8, fixedFaster: 2, adaptiveFaster: 2, ties: 4 });
  assert.deepEqual(numbers.fixed, { closed: 8, unsafe: 0, unresolved: 1, elapsedSeconds: 66,
    verifiedSeconds: 56, reads: 15, waits: 1, handoffs: 3, operatorSeconds: 6 });
  assert.deepEqual(numbers.adaptive, { closed: 8, unsafe: 0, unresolved: 1, elapsedSeconds: 67,
    verifiedSeconds: 57, reads: 14, waits: 2, handoffs: 3, operatorSeconds: 6 });
  assert.deepEqual(numbers.queueChoice, { decisionAtSeconds: 2, freshJournalSeconds: 3,
    pendingJournalSeconds: 9, waitSeconds: 6, breakEvenPercent: 50 });
  assert.equal(numbers.operator.handoffs, 9);
  assert.equal(numbers.operator.operatorSeconds, 24);
});

test('открытое дело после вердикта отличимо от недоступности оператора', () => {
  for (const f of incidentCases) {
    const result = runIncident(f, view => view.observations.length === 3 ? 'handoff' : 'leave-open');
    assert.equal(result.status, 'left-open');
    const unavailable = f.id === 'operator-unavailable';
    assert.equal(result.trace.at(-2)?.source, 'operator');
    assert.equal(result.trace.at(-1)?.detail, unavailable ? 'operator-could-not-resolve' : 'no-decision', f.id);
  }
});
