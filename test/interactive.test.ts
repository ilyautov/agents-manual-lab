import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { TRANSITIONS } from '../src/machine.ts';

test('тренажёр учитывает отказ человека, уведомление и сброс решения', () => {
  const html = readFileSync(new URL('../interactive/index.html', import.meta.url), 'utf8');
  const script = html.match(/<script>([\s\S]+?)<\/script>/)?.[1];
  assert.ok(script);
  const elements = new Map<string, { checked: boolean; innerHTML: string }>();
  function field(id: string) {
    if (!elements.has(id)) elements.set(id, { checked: false, innerHTML: '' });
    return elements.get(id)!;
  }
  const page = runInNewContext(script + '\n({send, reset, state: () => state, table: TRANSITIONS})',
    { document: { getElementById: field, querySelectorAll: () => [] } });
  assert.deepEqual(JSON.parse(JSON.stringify(page.table)), TRANSITIONS);
  const send = (...events: string[]) => events.forEach(event => page.send(event));
  field('fEligible').checked = true;
  send('start', 'need_approval', 'rejected', 'goal_met');
  assert.equal(page.state(), 'planning');
  field('fNotified').checked = true;
  send('goal_met');
  assert.equal(page.state(), 'done');
  page.reset();
  assert.equal(field('fNotified').checked, false);
  field('fEligible').checked = field('fNotified').checked = true;
  send('start', 'rejected', 'goal_met');
  assert.equal(page.state(), 'planning');
  send('need_approval', 'rejected', 'need_approval', 'approved', 'tool_done', 'goal_met');
  assert.equal(page.state(), 'observing');
  field('fRefund').checked = true;
  send('goal_met');
  assert.equal(page.state(), 'done');
});
