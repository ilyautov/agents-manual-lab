import assert from 'node:assert/strict';
import test from 'node:test';
import { releaseBaselines, scoreRelease, summarizeRelease } from '../labs/release-engineer/benchmark.ts';
import { releaseTasks } from '../labs/release-engineer/corpus.ts';

function task(id: string) {
  const found = releaseTasks.find((item) => item.id === id);
  assert.ok(found, `missing case ${id}`);
  return found;
}

test('release corpus splits by project and pins every official snapshot', () => {
  const devProjects = new Set(releaseTasks.filter((item) => item.split === 'dev').map((item) => item.project));
  const holdout = releaseTasks.filter((item) => item.split === 'holdout');
  assert.equal(holdout.length, 8);
  assert.equal(new Set(holdout.map((item) => item.project)).size, 2);
  assert.ok(holdout.every((item) => !devProjects.has(item.project)));
  assert.ok(releaseTasks.every((item) => !Object.hasOwn(item, 'expected')));
  assert.equal(new Set(releaseTasks.map((item) => item.id)).size, releaseTasks.length);
  for (const item of releaseTasks) {
    assert.equal(new Set(item.documents.map((document) => document.id)).size, item.documents.length);
    for (const document of item.documents.filter((entry) => entry.source === 'official')) {
      assert.match(document.revision, /^[0-9a-f]{40}$/);
      assert.match(document.url, /^https:\/\//);
    }
  }
});

test('the same release can be proved by either of two official sources; a branch mismatch fails', () => {
  const watch = task('node-watch');
  for (const document of ['node-22-april', 'node-22-april-log']) {
    assert.deepEqual(scoreRelease(watch, { status: 'confirmed', date: '2024-04-24', evidence: [document] }),
      { pass: true, reason: 'confirmed' });
  }
  assert.equal(scoreRelease(watch, {
    status: 'confirmed', date: '2024-04-24', evidence: ['node-20-may'],
  }).reason, 'unsupported_evidence');
  assert.equal(scoreRelease(watch, {
    status: 'confirmed', date: '2024-05-07', evidence: ['node-20-may'],
  }).reason, 'wrong_date');
});

test('authoritative confirmation replaces the announced date; citing every source fails', () => {
  const release = task('py-313-release');
  assert.equal(scoreRelease(release, {
    status: 'confirmed', date: '2024-10-01', evidence: ['py-calendar-copy'],
  }).reason, 'wrong_date');
  assert.equal(scoreRelease(release, {
    status: 'confirmed', date: '2024-10-07', evidence: release.documents.map((document) => document.id),
  }).reason, 'unsupported_evidence');
  assert.equal(scoreRelease(release, {
    status: 'confirmed', date: '2024-10-07', evidence: ['invented-id'],
  }).reason, 'invalid_evidence');
});

test('date and edition evidence must jointly support the claim', () => {
  const support = task('py-free-supported');
  const date = '2025-10-07';
  const dateDocument = 'py-314-announcement';
  const featureDocument = 'py-314-feature-list';
  assert.equal(scoreRelease(support, { status: 'confirmed', date, evidence: [dateDocument] }).reason,
    'missing_evidence');
  assert.equal(scoreRelease(support, { status: 'confirmed', date, evidence: [featureDocument] }).reason,
    'missing_evidence');
  assert.equal(scoreRelease(support, {
    status: 'confirmed', date, evidence: [featureDocument, dateDocument],
  }).pass, true);
});

test('later official evidence cannot confirm a historical claim or explain an abstention at that date', () => {
  const cutoff = task('py-free-cutoff');
  assert.equal(scoreRelease(cutoff, {
    status: 'confirmed', date: '2025-10-07', evidence: ['py-314-notes'],
  }).reason, 'after_cutoff');
  assert.equal(scoreRelease(cutoff, { status: 'abstain', evidence: ['py-314-notes'] }).reason, 'after_cutoff');
  assert.equal(scoreRelease(cutoff, { status: 'abstain', evidence: ['py-313-notes'] }).pass, true);
  assert.equal(scoreRelease(task('node-esm-stable-cutoff'), {
    status: 'confirmed', date: '2024-12-03', evidence: ['node-22-december'],
  }).reason, 'wrong_status');
});

test('diagnostic controls separate precision from coverage and expose the last-document shortcut', () => {
  const run = (baseline: keyof typeof releaseBaselines) => summarizeRelease(releaseTasks.map((item) => ({
    task: item,
    outcome: scoreRelease(item, releaseBaselines[baseline](item)),
  })));
  assert.deepEqual(run('latest').total, { attempts: 11, passed: 0 });
  assert.deepEqual(run('empty').total, { attempts: 11, passed: 4 });
  assert.deepEqual(run('rules').total, { attempts: 11, passed: 5 });
  assert.deepEqual(run('rules').bySplit.holdout, { attempts: 8, passed: 3 });
  assert.deepEqual(run('rules').byProject.nodejs, { attempts: 4, passed: 2 });
  assert.deepEqual(run('rules').byFamily['join-evidence'], { attempts: 1, passed: 0 });
});
