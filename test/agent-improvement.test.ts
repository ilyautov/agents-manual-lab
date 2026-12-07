import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  compareStrategies,
  gradeCandidate,
  improvementNumbers,
  type ComparisonRow,
} from '../labs/agent-improvement/experiment.ts';

test('стратегии тратят одинаковый бюджет задачи с учётом служебных ролей', () => {
  for (const row of compareStrategies()) {
    const total = (steps: ComparisonRow['independent']['steps']) =>
      steps.reduce((sum, step) => sum + step.units, 0);
    assert.equal(total(row.single.steps), 8);
    assert.equal(total(row.independent.steps), 8);
    assert.equal(total(row.team.steps), 8);
    assert.equal(row.independent.steps.find(({ role }) => role === 'verifier')?.units, 2);
    assert.equal(row.team.steps.filter(({ role }) => role === 'coordinator')
      .reduce((sum, step) => sum + step.units, 0), 2);
  }
});

test('на архивной задаче проверяющий предпочитает текущий документ с датой другой стадии', () => {
  const result = compareStrategies().find(({ id }) => id === 'access-archive')!;
  assert.equal(result.single.answer.date, '2025-03-04');
  assert.equal(result.single.correct, true);
  assert.equal(result.independent.answer.date, '2025-02-12');
  assert.equal(result.independent.correct, false);
  assert.equal(result.independent.hasCorrectCandidate, true);
});

test('сверка двух источников требует объединить свидетельства даже при верной дате', () => {
  const result = compareStrategies().find(({ id }) => id === 'access-cross-check')!;
  assert.equal(result.independent.answer.date, '2025-03-04');
  assert.equal(result.independent.correct, false);
  assert.equal(result.team.correct, true);
  assert.equal(result.team.answer.sources.length, 2);
});

test('числа книги учитывают классы задач и ошибки выбора', () => {
  assert.deepEqual(improvementNumbers(), {
    budget: 8,
    generation: { single: 8, independent: 6, team: 6 },
    verifier: 2,
    coordinator: 2,
    cases: 6,
    outcomes: {
      archive: { cases: 2, single: 2, independent: 0, team: 1 },
      aliases: { cases: 2, single: 0, independent: 2, team: 1 },
      crossCheck: { cases: 2, single: 1, independent: 0, team: 2 },
    },
    misses: 1,
    coverage: 3,
    selected: 2,
    reversedAliases: 0,
  });
});

test('лишнее свидетельство не зачтётся вместе с правильными ссылками', () => {
  const answer = { date: '2025-03-04', sources: ['notes', 'registry'] };
  assert.equal(gradeCandidate(answer, { ...answer, sources: ['registry', 'notes'] }), true);
  assert.equal(gradeCandidate(answer, { ...answer, sources: [...answer.sources, 'beta'] }), false);
  assert.equal(gradeCandidate(answer, { ...answer, sources: ['notes', 'notes'] }), false);
});
