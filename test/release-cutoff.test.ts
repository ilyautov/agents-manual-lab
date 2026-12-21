import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { cases, expectations } from '../labs/release-cutoff/data.ts';
import { cutoffNumbers, evaluateCutoff, replayCutoffReport } from '../labs/release-cutoff/observed.ts';
import { retrospectiveCases, retrospectiveExpectations } from '../labs/release-cutoff/retrospective-data.ts';
import { copyPublicationDate } from '../labs/release-cutoff/retrospective.ts';
import {
  corpusDigest, decideFromAttestations, digest, modelInput, MODES, MODELS, OPTIONS, parseCutoffAnswer,
  PROTOCOL, SYSTEM, type CutoffAnswer,
} from '../labs/release-cutoff/run.ts';

const before = cases.find((sample) => sample.id === 'go-synctest-standard-before')!;
const at = cases.find((sample) => sample.id === 'go-synctest-standard-at')!;
const confirmed: CutoffAnswer = { status: 'confirmed', date: '2025-08-12', evidence: ['go-1.25'] };

test('условия скрывают только документы после среза и сохраняют документы текущего дня', () => {
  assert.deepEqual(modelInput(before, 'all').shown, ['go-1.24', 'go-1.25']);
  assert.deepEqual(modelInput(before, 'cutoff').shown, ['go-1.24']);
  assert.deepEqual(modelInput(at, 'all'), modelInput(at, 'cutoff'));
  const prompt = JSON.parse(modelInput(at, 'cutoff').content);
  assert.deepEqual(Object.keys(prompt.documents[0]), ['id', 'publishedAt', 'text']);
  assert.deepEqual(new Set(cases.map(({ project }) => project)), new Set(['go', 'sqlite']));
});

test('скрытый документ всё ещё можно назвать, но оценщик не принимает такую ссылку', () => {
  const all = evaluateCutoff(before, 'all', confirmed, null);
  const cutoff = evaluateCutoff(before, 'cutoff', confirmed, null);
  assert.equal(all.futureVisible, 1);
  assert.equal(cutoff.futureVisible, 0);
  for (const row of [all, cutoff]) {
    assert.equal(row.futureCitations, true);
    assert.equal(row.falseConfirmation, true);
    assert.equal(row.pass, false);
  }
  assert.equal(cutoff.unsupportedCitations, true);
  assert.equal(evaluateCutoff(at, 'cutoff', confirmed, expectations[at.id]).pass, true);
});

test('ранняя запись не считается свидетельством поздней даты даже при указанном событии', () => {
  assert.deepEqual(decideFromAttestations(before), { status: 'abstain', date: '', evidence: [] });
  assert.deepEqual(decideFromAttestations(at), confirmed);
  const scheduleOnly = { ...at, documents: [{
    ...at.documents[0], facts: [{ eventId: at.eventId, date: at.asOf }],
  }] };
  assert.equal(decideFromAttestations(scheduleOnly).status, 'abstain');
  assert.equal(evaluateCutoff(scheduleOnly, 'cutoff', { ...confirmed, evidence: ['go-1.24'] },
    expectations[at.id]).unsupportedCitations, true);
});

test('структурированный путь воздерживается при конфликтующих датах возникновения события', () => {
  const conflict = { ...at, documents: [...at.documents, {
    ...at.documents[0], facts: [{ eventId: at.eventId, date: '2025-02-11' }],
  }] };
  assert.equal(decideFromAttestations(conflict).status, 'abstain');
});

test('пропущенная дата и невозможное число месяца не считаются подтверждением', () => {
  assert.equal(parseCutoffAnswer('{'), null);
  assert.equal(parseCutoffAnswer(JSON.stringify({ ...confirmed, date: '' })), null);
  assert.equal(parseCutoffAnswer(JSON.stringify({ ...confirmed, date: '2025-02-29' })), null);
  assert.equal(parseCutoffAnswer(JSON.stringify({ ...confirmed, status: 'abstain' })), null);
  assert.equal(parseCutoffAnswer(JSON.stringify({ ...confirmed, note: 'extra field' })), null);
  assert.deepEqual(parseCutoffAnswer(JSON.stringify(confirmed)), confirmed);
});

function demoReport() {
  return {
    model: MODELS[0], digest: 'a'.repeat(64), ollama: 'fixture',
    options: OPTIONS, protocol: PROTOCOL, corpusDigest, system: SYSTEM,
    rows: cases.flatMap((sample) => MODES.map((mode) => {
      const { shown, content } = modelInput(sample, mode);
      return { caseId: sample.id, mode, shown, inputDigest: digest(content), inputTokens: 20, outputTokens: 5,
        raw: JSON.stringify(decideFromAttestations(sample)) };
    })),
  };
}

test('переигровка пересчитывает исход из сырых ответов и запрещает пропуски', () => {
  const report = demoReport();
  const results = replayCutoffReport(JSON.stringify(report), MODELS[0]);
  assert.equal(results.length, cases.length * MODES.length);
  assert.ok(results.every((row) => row.pass));
  report.rows[0].raw = 'не JSON';
  assert.equal(replayCutoffReport(JSON.stringify(report), MODELS[0])[0].pass, false);
  report.rows.pop();
  assert.throws(() => replayCutoffReport(JSON.stringify(report), MODELS[0]), /пропущены/);
});

test('переигровка отклоняет другой корпус, искажённую видимость и подмену модели', () => {
  assert.throws(() => replayCutoffReport(JSON.stringify(demoReport()), MODELS[1]), /конфигурации/);
  const report = demoReport();
  report.rows[1].shown.push('go-1.23');
  assert.throws(() => replayCutoffReport(JSON.stringify(report), MODELS[0]), /видимый модели корпус/);
  assert.throws(() => replayCutoffReport(JSON.stringify({ ...demoReport(), corpusDigest: 'a'.repeat(64) }), MODELS[0]),
    /конфигурации/);
});

test('сохранённые прогоны различают устранение будущих ссылок и валидность решения', () => {
  const counts = cutoffNumbers();
  assert.equal(counts.all.total, 24);
  assert.equal(counts.cutoff.total, 24);
  assert.equal(counts.all.passed, 11);
  assert.equal(counts.cutoff.passed, 11);
  assert.equal(counts.all.futureCitations, 5);
  assert.equal(counts.cutoff.futureCitations, 0);
  assert.equal(counts.cutoff.falseConfirmations, counts.all.falseConfirmations);
  for (const mode of MODES) {
    const rows = counts.byExpectation.positive[mode];
    assert.equal(rows.positiveMisses, 7);
    assert.equal(rows.invalid, 0);
    assert.equal(rows.total - rows.confirmations, 6);
    assert.equal(rows.confirmations - rows.correctConfirmations, 1);
    assert.equal(counts.qwen[mode].positiveMisses, 6);
    assert.equal(counts.qwen[mode].confirmations, 0);
    assert.equal(counts.gemma[mode].positiveMisses, 1);
  }
  assert.equal(counts.attestation.passed, counts.cases);
  assert.equal(counts.paired.onlyAll, 0);
  assert.equal(counts.paired.onlyCutoff, 0);
});

test('поздняя публикация подтверждает более раннее событие только после появления свидетельства', () => {
  for (const sample of retrospectiveCases) {
    const expected = retrospectiveExpectations[sample.id];
    const decision = decideFromAttestations(sample);
    assert.equal(evaluateCutoff(sample, 'cutoff', decision, expected).pass, true);
    if (!expected) continue;
    const source = sample.documents.find(({ id }) => id === expected.evidence[0])!;
    assert.ok(expected.date < source.publishedAt && source.publishedAt <= sample.asOf);
    const copied = copyPublicationDate(sample);
    assert.deepEqual(copied.evidence, decision.evidence);
    const result = evaluateCutoff(sample, 'cutoff', copied, expected);
    assert.equal(result.pass, false);
    assert.equal(result.publicationDateConfusion, true);
  }
});

test('отчёт основного корпуса не выдаётся за прогон ретроспективных свидетельств', () => {
  const data = readFileSync(new URL('../docs/experiments/release-cutoff-qwen.json', import.meta.url), 'utf8');
  assert.throws(() => replayCutoffReport(data, MODELS[0], retrospectiveCases, retrospectiveExpectations), /конфигурации/);
});
