import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { auditBenchmark, grade, portableNumbers, replayRelease } from '../labs/portable-eval/run.ts';

test('эталон проходит оба оценщика, ложная дата отклоняется обоими', () => {
  const { oracle, wrongDate } = auditBenchmark();
  assert.deepEqual(oracle, { date: 'pass', evidence: 'pass' });
  assert.deepEqual(wrongDate, { date: 'wrong-date', evidence: 'wrong-date' });
});

test('поверхностный оценщик пропускает дату со свидетельством от другой редакции', () => {
  assert.deepEqual(auditBenchmark().staleEvidence, { date: 'pass', evidence: 'wrong-evidence' });
});

test('оценщик отклоняет артефакт с отсутствующим или нестроковым полем', () => {
  assert.equal(grade('atlas-audit-export', null, 'evidence'), 'invalid-report');
  assert.equal(grade('atlas-audit-export', { date: 20250304 }, 'evidence'), 'invalid-report');
});

test('CLI считает повреждённый JSON отклонённым артефактом, ошибку доступа выделяет отдельно', () => {
  const dir = mkdtempSync(join(tmpdir(), 'atlas-report-'));
  const file = join(dir, 'report.json');
  const cli = fileURLToPath(new URL('../labs/portable-eval/run.ts', import.meta.url));
  try {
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
