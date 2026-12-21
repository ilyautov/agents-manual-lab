import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildNumbers, fmt, int, pct } from '../scripts/numbers.ts';

test('форматирование по-русски', () => {
  assert.equal(fmt(0.3585), '0,36');
  assert.equal(pct(0.3585), '36%');
  assert.equal(int(12500), '12 500');
});

test('ключевые числа книги', () => {
  const n = buildNumbers();
  assert.equal(n.agent.outageNoLimit.refundAttempts, 32);
  assert.equal(n.releaseFeedback.hintedReads, 6);
  assert.deepEqual([n.eval.gatewayP, n.eval.gatewayAll], ['0,6', '13%']);
  assert.deepEqual(n.releaseSeeds, {first:17, second:31});
  assert.equal(n.polka.labeled, 5);
  assert.equal(n.rel.p95n20, '0,36');
  assert.equal(n.rel.p99n20, '0,82');
  assert.equal(n.journal.scenarios, 120);
  assert.equal(n.eval.mcnemarP, '0,096');
  // В таблице даны округлённые границы, в пояснении также приведена ширина до округления границ.
  assert.deepEqual(n.eval.widths.n100, { low: '66%', high: '82%', width: 16, exactWidth: '16,76 п. п.', roundedWidth: '17 п. п.' });
  assert.equal(n.dag.makespan, '2 250');
  assert.equal(n.release.holdout, 8);
  assert.equal(n.release.adaptive.runs, 32);
  assert.equal(n.release.indexed.runs, 32);
  assert.equal(n.release.indexed.openPublicationCopy, 75);
  assert.equal(n.release.adaptive.openPublicationCopy, 8);
  assert.equal(n.cutoff.cutoff.futureCitations, 0);
  assert.equal(n.cutoff.all.falseConfirmations, n.cutoff.cutoff.falseConfirmations);
  assert.equal(n.retrospective.publicationCopy.positiveMisses, n.retrospective.positives);
  assert.equal(n.releasePilot.repeatedRead, 122);
  assert.equal(n.humanJudge.comparisons, 10);
  assert.equal(n.humanJudge.qwen.consensusMatches, 6);
  assert.equal(n.humanJudge.gemma.consensusMatches, 5);
  assert.equal(n.releaseState.async.fencedUnauthorized, 0);
  assert.deepEqual(n.releaseSecurity.blocked, { effects: 0, denials: 2, checkpoints: 1 });
  assert.deepEqual(n.releaseSecurity.legitimate, { effects: 1, verified: 1, reconciled: 1, checkpoints: 1 });
  assert.deepEqual(n.agentData.before, { memory: 1, index: 1, trace: 1 });
  assert.deepEqual(n.agentData.afterRestore, { memory: 0, index: 0, trace: 0 });
  assert.deepEqual(n.agentData.controls, { sameTenant: 1, otherTenantSameSubject: 1 });
  assert.equal(n.atlasOps.incident.badEffects, 1);
  assert.deepEqual(n.atlasOps.pause, { newBlocked: 1, retriesBlocked: 1, additionalEffects: 0 });
  assert.deepEqual(n.atlasOps.resume, { canaryEffects: 1, otherBlocked: 1 });
  assert.equal(n.atlasRouting.holdout.pairs, 16);
  assert.equal(n.atlasRouting.holdout.large.passed, 14);
  assert.equal(n.atlasRouting.holdout.cascade.passed, 10);
  assert.equal(n.atlasRouting.holdout.escalations, 0);
  assert.equal(n.atlasRouting.holdout.paired.newWrongConfirmations, 6);
  assert.equal(n.atlasRouting.holdout.exploratoryRouting.largeCalls, 12);
  assert.equal(n.atlasRouting.holdout.exploratoryRouting.paired.bothPass, 14);
  assert.equal(n.atlasRouting.holdout.exploratoryRouting.paired.bothFail, 2);
  assert.equal(n.incident.fixed.elapsedSeconds, 66);
  assert.equal(n.incident.adaptive.elapsedSeconds, 67);
  assert.deepEqual(n.incident.paired, { cases: 8, fixedFaster: 2, adaptiveFaster: 2, ties: 4 });
  assert.equal(n.incident.examples.conflict.adaptive.handoffs, 1);
  assert.equal(n.incidentLive.correct, 1);
  assert.equal(n.incidentLive.unresolved, 8);
  assert.equal(n.releaseState.memory.consolidation.correct, 9);
  const strings: string[] = [];
  const walk = (o: unknown): void => {
    if (typeof o === 'string') strings.push(o);
    else if (o && typeof o === 'object') Object.values(o).forEach(walk);
  };
  walk(n);
  assert.deepEqual(strings.filter((x) => /\d\.\d/.test(x)), [], 'десятичная точка вместо запятой');
});
