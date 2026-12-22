import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { auditBenchmark, grade, portableNumbers, replayRelease } from '../labs/portable-eval/run.ts';
import { referenceReport } from '../labs/portable-eval/tasks.ts';

test('эталон проходит оба оценщика, ложная дата отклоняется обоими', () => {
  const { oracle, wrongDate } = auditBenchmark();
  assert.deepEqual(oracle, { date: 'pass', evidence: 'pass' });
  assert.deepEqual(wrongDate, { date: 'wrong-date', evidence: 'wrong-date' });
});

test('поверхностный оценщик пропускает дату со свидетельством от другой редакции', () => {
  assert.deepEqual(auditBenchmark().staleEvidence, { date: 'pass', evidence: 'wrong-evidence' });
});

test('оценщик отклоняет артефакт с отсутствующим или нестроковым полем', () => {
  const id = 'atlas-audit-export';
  const report = referenceReport(id);
  const { date, ...withoutDate } = report;
  assert.equal(grade(id, report, 'evidence'), 'pass');
  assert.equal(grade(id, null, 'evidence'), 'invalid-report');
  assert.equal(grade(id, withoutDate, 'evidence'), 'invalid-report');
  assert.equal(grade(id, { ...report, date: Number(date.replaceAll('-', '')) }, 'evidence'), 'invalid-report');
});

test('CLI выдаёт формат без ключа и различает зачёт, повреждённый JSON и ошибку доступа', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-report-'));
  const file = join(dir, 'report.json');
  const cli = fileURLToPath(new URL('../labs/portable-eval/run.ts', import.meta.url));
  try {
    for (const id of ['atlas-audit-export', 'atlas-webhook-events']) {
      const exported = spawnSync(process.execPath, [cli, '--task', id], { encoding: 'utf8' });
      assert.equal(exported.status, 0);
      const task = JSON.parse(exported.stdout);
      assert.deepEqual(Object.keys(task).sort(), ['documents', 'id', 'instruction']);
      assert.equal(task.id, id);
      assert.match(task.instruction, /report\.json.*JSON.*строковыми полями/u);
      assert.match(task.instruction, /ГГГГ-ММ-ДД/u);
      assert.doesNotMatch(task.instruction, /\d{4}-\d{2}-\d{2}/u);
      for (const doc of task.documents) {
        assert.deepEqual(Object.keys(doc).sort(), ['passage', 'quote', 'revision', 'sourceId']);
      }
      const report = referenceReport(id);
      for (const field of Object.keys(report)) assert.match(task.instruction, new RegExp(`\\b${field}\\b`));
      assert.ok(task.documents.length > 1);
      const passage = task.documents.find((doc: { quote: string }) => doc.quote === report.quote);
      const submission = { ...passage, date: report.date };
      assert.deepEqual(submission, report);
      writeFileSync(file, JSON.stringify(submission));
      const accepted = spawnSync(process.execPath, [cli, '--grade', id, file], { encoding: 'utf8' });
      assert.equal(accepted.status, 0);
      assert.equal(accepted.stdout.trim(), 'pass');
    }
    writeFileSync(file, '{"date":');
    const reject = spawnSync(process.execPath, [cli, '--grade', 'atlas-audit-export', file], { encoding: 'utf8' });
    assert.equal(reject.status, 1);
    assert.equal(reject.stdout.trim(), 'invalid-report');
    const unavailable = spawnSync(process.execPath,
      [cli, '--grade', 'atlas-audit-export', join(dir, 'missing.json')], { encoding: 'utf8' });
    assert.equal(unavailable.status, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('трасса локализует расхождение между источником даты и источником цитаты', () => {
  const { trace } = replayRelease().incident;
  assert.equal(trace[1]?.snapshot, 'atlas-release-notes@2025-03-04#ga');
  assert.equal(trace[2]?.snapshot, 'atlas-release-notes@2025-02-12#beta');
});

test('кандидат заблокирован, исправление допускается в теневой режим', () => {
  assert.deepEqual(replayRelease().versions.map(({ decision }) => decision), ['block', 'allow-shadow']);
  assert.deepEqual(portableNumbers(), { cases: 2, candidatePassed: 0, fixedPassed: 2 });
});

test('последний документ о соседнем событии не даёт правильного ответа', () => {
  const { latestControl } = replayRelease();
  assert.deepEqual(latestControl.map(({ result }) => result), ['wrong-date', 'wrong-date']);
});
