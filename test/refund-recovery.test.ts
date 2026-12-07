import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runRecoveryDemo } from '../labs/refund-pilot/recovery.ts';

test('другой процесс восстанавливает один платёж и ждёт подтверждения', () => {
  const { ordinary } = runRecoveryDemo();
  assert.equal(ordinary.termination, 'SIGKILL');
  assert.notEqual(ordinary.crashedPid, ordinary.recoveredPid);
  assert.equal(ordinary.afterCrash.checkpoint.status, 'open');
  assert.equal(ordinary.afterCrash.payments[0]?.status, 'pending');
  assert.equal(ordinary.afterResume.checkpoint.status, 'payment_pending');
  assert.equal(ordinary.afterSettlement.checkpoint.status, 'done');
  assert.equal(ordinary.afterSettlement.payments.length, 1);
  assert.equal(ordinary.afterSettlement.payments[0].amount, 3990);
  assert.equal(ordinary.afterSettlement.attempts, 1);
});

test('после изменения заявки старое согласие не разрешает новый платёж', () => {
  const { changedAfterEffect, changedBeforeEffect } = runRecoveryDemo();
  assert.equal(changedAfterEffect.afterResume.checkpoint.status, 'payment_pending');
  assert.equal(changedAfterEffect.afterSettlement.checkpoint.status, 'needs_review');
  assert.equal(changedAfterEffect.afterSettlement.payments.length, 1);
  assert.equal(changedAfterEffect.afterSettlement.payments[0].amount, 3990);
  assert.equal(changedAfterEffect.afterSettlement.attempts, 1);
  assert.equal(changedBeforeEffect.beforeRevision.checkpoint.intent?.proposal.revision, 1);
  assert.equal(changedBeforeEffect.beforeRevision.payments.length, 0);
  assert.equal(changedBeforeEffect.checkpoint.status, 'awaiting_approval');
  assert.equal(changedBeforeEffect.payments.length, 0);
  assert.equal(changedBeforeEffect.attempts, 0);
});
