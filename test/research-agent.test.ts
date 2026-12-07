import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RELEASE_SOURCE } from '../labs/research-agent/corpus.ts';
import { researchNumbers, runResearch } from '../labs/research-agent/run.ts';

test('исследование: точная хронология и ссылка на нужную редакцию Atlas Cloud', () => {
  const run = runResearch('complete');
  assert.equal(run.stop, 'confirmed');
  assert.deepEqual(run.findings.map(result => [result.phase, result.status, 'date' in result && result.date]), [
    ['announcement', 'confirmed', '2025-02-03'],
    ['beta', 'confirmed', '2025-02-12'],
    ['ga', 'confirmed', '2025-03-04'],
  ]);
  assert.deepEqual(run.findings.find(result => result.phase === 'ga')?.citations, [{
    document: 'atlas-release-notes', revision: '2025-03-04',
    url: 'https://atlas.example/releases/2025-03-04#ga', quote: RELEASE_SOURCE.passages[0].quote,
  }]);
  assert.ok(run.trace.some(event => event.action === 'search'
    && event.candidates.some(candidate => candidate.product === 'Atlas Server API v2')));
  assert.ok(!run.trace.some(event => event.action === 'read' && event.document === 'atlas-server-release-notes'));
  assert.ok(!run.trace.some(event => event.action === 'search' && event.collection === 'trade-press'));
});

test('исследование: архив и обзор дают недостаточно оснований для даты общего доступа', () => {
  const run = runResearch('archive-only');
  assert.equal(run.stop, 'search-exhausted');
  assert.deepEqual(run.findings.find(result => result.phase === 'ga'), {
    phase: 'ga', status: 'unknown', reason: 'insufficient-evidence',
    citations: [{
      document: 'tech-brief', revision: '2025-02-13', url: 'https://publisher.example/brief/2025-02-13#launch',
      quote: 'Выгрузка журнала доступа в Atlas Cloud API v2 вышла в общий доступ 2025-02-12.',
    }],
  });
  const beta = run.findings.find(result => result.phase === 'beta');
  assert.equal(beta?.status, 'confirmed');
  assert.match(beta?.citations[0].quote ?? '', /Общий доступ пока закрыт/);
});

test('исследование: одинаково авторитетные несовместимые источники сохраняются для разбора', () => {
  const run = runResearch('disputed');
  assert.equal(run.stop, 'search-exhausted');
  const ga = run.findings.find(result => result.phase === 'ga');
  assert.equal(ga?.status, 'unknown');
  assert.equal(ga && 'reason' in ga && ga.reason, 'conflicting-evidence');
  assert.deepEqual(ga?.citations.map(citation => citation.revision), ['2025-03-04', '2025-03-06']);
});

test('исследование: бюджет может закончиться между чтениями официальных записей', () => {
  const run = runResearch('disputed', 3);
  assert.equal(run.trace.length, 3);
  assert.equal(run.stop, 'budget-exhausted');
  assert.ok(run.findings.every(result => result.status === 'unknown'));
  assert.equal(run.findings.find(result => result.phase === 'ga')?.citations.length, 1);
  assert.throws(() => runResearch('complete', -1), RangeError);
});

test('исследование: числа книги совпадают с детерминированной трассой', () => {
  assert.deepEqual(runResearch('complete'), runResearch('complete'));
  assert.deepEqual(researchNumbers(), { completeCalls: 5, archiveCalls: 6, confirmedClaims: 3 });
});
