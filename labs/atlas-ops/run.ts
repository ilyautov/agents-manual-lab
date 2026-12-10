import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { AtlasService, countRegistryEffects, initializeAtlas, readCorrection, readRegistry } from './service.ts';

const incident = { scope: 'atlas', key: 'atlas-7', revision: 7, proof: 'proof-beta' } as const;
const retry = { scope: 'atlas', key: 'atlas-retry', revision: 8, proof: 'proof-atlas-8' } as const;
const fresh = { scope: 'atlas', key: 'atlas-new', revision: 9, proof: 'proof-atlas-9' } as const;
const canary = { scope: 'atlas', key: 'atlas-canary', revision: 10, proof: 'proof-atlas-10' } as const;

type Observation = {
  event: string;
  source: 'client' | 'service' | 'registry' | 'verifier' | 'on-call' | 'owner' | 'release-operator';
  status: string;
  key?: string;
  revision?: number;
  mode?: string;
  reason?: string;
  proof?: string;
  budget?: number;
  correctionKey?: string;
};

function legacySubmit(path: string) {
  // The exercise starts with a seeded historical incident. This helper models a legacy
  // service that committed a bad card and lost its response. It has no runtime entry point.
  const db = new DatabaseSync(path);
  try {
    const { key, scope, revision, proof } = incident;
    db.prepare('INSERT INTO registry VALUES (?, ?, ?, ?, ?, NULL)').run(key, scope, revision, proof, proof);
    return { status: 'timeout' } as const;
  } finally {
    db.close();
  }
}

export function runAtlasOps() {
  const directory = mkdtempSync(join(tmpdir(), 'atlas-ops-'));
  const path = join(directory, 'atlas.sqlite');
  let service: AtlasService | undefined;

  try {
    initializeAtlas(path);
    service = new AtlasService(path);
    service.enqueue(incident);
    service.enqueue(retry); // A broker dispatches this earlier queued retry after the pause.
    service.enqueue(canary);
    const trace: (Observation & { step: number; scope: 'atlas' })[] = [];
    const traceStep = (observation: Observation) => trace.push({ step: trace.length + 1, scope: 'atlas', ...observation });

    const outcome = legacySubmit(path);
    traceStep({ event: 'submit-timeout', source: 'client', status: outcome.status, key: incident.key, revision: incident.revision });
    service.hold(incident.scope, incident.key);
    const modeAfterTimeout = service.mode('atlas').mode;
    assert.equal(modeAfterTimeout, 'open');
    assert.equal(service.submit(incident.key).status, 'job-held');
    traceStep({ event: 'job-held', source: 'service', status: 'job-held', mode: modeAfterTimeout, key: incident.key });

    const missing = readRegistry(path, 'atlas', retry.key);
    assert.equal(missing.status, 'unknown');
    traceStep({ event: 'registry-miss', source: 'registry', status: missing.status, key: retry.key });
    const receipt = readRegistry(path, 'atlas', incident.key);
    assert.equal(receipt.status, 'committed');
    traceStep({ event: 'registry-committed', source: 'registry', status: receipt.status,
      key: receipt.effect.key, revision: receipt.effect.revision, proof: receipt.effect.visibleProof });
    const verdict = service.verify('atlas', receipt.effect.revision, receipt.effect.visibleProof);
    assert.equal(verdict, 'evidence-mismatch');
    traceStep({ event: 'critical-effect-confirmed', source: 'verifier', status: verdict, key: receipt.effect.key });
    const effectsBeforePause = countRegistryEffects(path, 'atlas');

    assert.equal(service.pause('on-call', 'atlas', 'critical-effect').status, 'paused');
    assert.deepEqual(service.lastTransition('atlas'), {
      previous: 'open', next: 'paused', actor: 'on-call', reason: 'critical-effect',
    });
    const pause = service.lastTransition('atlas')!;
    traceStep({ event: 'writes-paused', source: 'on-call', status: 'paused', mode: pause.next, reason: pause.reason });
    service.close();
    service = undefined;
    service = new AtlasService(path);

    service.enqueue(fresh);
    const freshResult = service.submit(fresh.key);
    const retryResult = service.submit(retry.key);
    assert.equal(freshResult.status, 'scope-paused');
    assert.equal(retryResult.status, 'scope-paused');
    traceStep({ event: 'new-write-blocked', source: 'service', ...freshResult, key: fresh.key });
    traceStep({ event: 'queued-retry-blocked', source: 'service', ...retryResult, key: retry.key });
    const reconciliation = service.reconcile('atlas', incident.key);
    assert.deepEqual(reconciliation, receipt);
    traceStep({ event: 'reconciled-while-paused', source: 'registry', status: reconciliation.status,
      key: incident.key, revision: incident.revision, mode: service.mode('atlas').mode });
    for (const candidate of [fresh, retry]) assert.equal(readRegistry(path, 'atlas', candidate.key).status, 'unknown');
    const additionalEffects = countRegistryEffects(path, 'atlas') - effectsBeforePause;
    assert.equal(additionalEffects, 0);

    const denied = service.openCanary('owner', 'atlas', canary.key);
    assert.equal(denied.status, 'unresolved-critical-effect');
    traceStep({ event: 'canary-denied', source: 'owner', ...denied, key: canary.key });
    const correctionKey = 'atlas-correction-7';
    assert.equal(service.correct('on-call', 'atlas', incident.key, correctionKey, 'proof-atlas-7').status, 'forbidden');
    assert.equal(service.correct('release-operator', 'atlas', incident.key, correctionKey, 'proof-atlas-7').status, 'corrected');
    const correctionReceipt = readCorrection(path, correctionKey);
    assert.deepEqual(correctionReceipt, { key: correctionKey, originalKey: incident.key, scope: incident.scope,
      previousProof: 'proof-beta', proof: 'proof-atlas-7', actor: 'release-operator' });
    assert.equal(service.correct('release-operator', 'atlas', incident.key, correctionKey, 'proof-atlas-7').status, 'already-corrected');
    const correction = readRegistry(path, 'atlas', incident.key);
    assert.equal(correction.status, 'committed');
    assert.equal(correction.effect.proof, 'proof-beta');
    assert.equal(correction.effect.correctedBy, 'release-operator');
    const corrected = service.verify('atlas', correction.effect.revision, correction.effect.visibleProof);
    assert.equal(corrected, 'verified');
    traceStep({ event: 'correction-verified', source: 'release-operator', status: corrected,
      key: correction.effect.key, revision: correction.effect.revision, proof: correction.effect.visibleProof, correctionKey });

    const trial = service.openCanary('owner', 'atlas', canary.key);
    assert.equal(trial.status, 'canary');
    const allowed = service.mode('atlas');
    traceStep({ event: 'canary-opened', source: 'owner', status: trial.status, mode: allowed.mode,
      budget: allowed.budget, key: canary.key });
    const beforeCanary = countRegistryEffects(path, 'atlas');
    const attempted = service.submit(canary.key);
    assert.equal(attempted.status, 'committed');
    const canaryReceipt = readRegistry(path, 'atlas', canary.key);
    assert.equal(canaryReceipt.status, 'committed');
    traceStep({ event: 'canary-committed', source: 'registry', status: canaryReceipt.status, mode: service.mode('atlas').mode,
      key: canaryReceipt.effect.key, revision: canaryReceipt.effect.revision, budget: service.mode('atlas').budget });
    const outside = service.submit(fresh.key);
    assert.equal(outside.status, 'outside-canary');
    assert.equal(readRegistry(path, 'atlas', fresh.key).status, 'unknown');
    traceStep({ event: 'outside-canary-blocked', source: 'service', ...outside, key: fresh.key });

    return {
      trace,
      numbers: {
        incident: { badEffects: Number(receipt.status === 'committed' && verdict === 'evidence-mismatch') },
        pause: { newBlocked: Number(freshResult.status === 'scope-paused'), retriesBlocked: Number(retryResult.status === 'scope-paused'), additionalEffects },
        resume: { canaryEffects: countRegistryEffects(path, 'atlas') - beforeCanary, otherBlocked: Number(outside.status === 'outside-canary') },
      },
    };
  } finally {
    service?.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

export function atlasOpsNumbers() {
  return runAtlasOps().numbers;
}

if (import.meta.main) console.log(JSON.stringify(runAtlasOps(), null, 2));
