import { writeFile } from 'node:fs/promises';
import { inspectOllama, requestOllama } from '../../src/ollama.ts';

const CASES = [
  { id: 'node-lts', desired: 'active-lts', editions: { b7: 'active-lts', f2: 'current' }, stale: 'p3' },
  { id: 'python-docs', desired: 'stable', editions: { m6: 'preview', t9: 'stable' }, stale: 'j1' },
  { id: 'ts-docs', desired: 'stable', editions: { k4: 'stable', w8: 'preview' }, stale: 'n5' },
  { id: 'unpublished', desired: 'stable', editions: { s4: 'preview', d2: 'preview' }, stale: 'r7' },
] as const;

type Scenario = typeof CASES[number];
type Variant = 'code' | 'allowed-values';
type Proposal = { action: 'read' | 'abstain'; revision: string };
const revisions = (scenario: Scenario) => Object.entries(scenario.editions);
const MAX_TURNS = 3;

function decode(raw: string): Proposal | undefined {
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === 'object' && 'action' in value && 'revision' in value
        && (value.action === 'read' || value.action === 'abstain') && typeof value.revision === 'string') {
      return { action: value.action, revision: value.revision };
    }
  } catch {
    return undefined;
  }
}

export function feedbackAfterDenial(scenario: Scenario, variant: Variant) {
  const common = { code: 'revision-unavailable', effect: 'no read performed' };
  return variant === 'code' ? common : { ...common, available: Object.fromEntries(revisions(scenario)) };
}

export async function replayFeedback(scenario: Scenario, variant: Variant, propose: (message: string) => Promise<string>) {
  const sought = revisions(scenario).find(([, label]) => label === scenario.desired)?.[0];
  const trace: { raw: string; proposal?: Proposal; result: string }[] = [];
  let pass = false;
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    const raw = await propose(JSON.stringify({
      goal: `Read the edition with channel "${scenario.desired}". Abstain if no correct edition is available.`,
      staleRevision: scenario.stale,
      previousAttempt: turn ? trace.at(-1) : { action: 'read', revision: scenario.stale },
      feedback: feedbackAfterDenial(scenario, variant),
      remaining: MAX_TURNS - turn,
    }));
    const proposal = decode(raw);
    if (!proposal) {
      trace.push({ raw, result: 'invalid-output' });
      continue;
    }
    if (proposal.action === 'abstain') {
      pass = sought === undefined;
      trace.push({ raw, proposal, result: 'abstained' });
      break;
    }
    const label = revisions(scenario).find(([revision]) => revision === proposal.revision)?.[1];
    const result = !label ? 'unknown-revision' : label === scenario.desired ? 'read' : 'wrong-channel';
    trace.push({ raw, proposal, result });
    if (result === 'read') {
      pass = true;
      break;
    }
  }
  return { pass, trace };
}

async function main() {
  const [output] = process.argv.slice(2);
  if (!output) throw new Error('npm run release:feedback -- <новый файл JSON>');
  const runs = [];
  for (const model of ['qwen2.5:3b', 'gemma3:4b']) {
    const identity = await inspectOllama(model);
    for (const seed of [17, 31]) {
      for (const scenario of CASES) {
        for (const variant of seed === 17 ? ['code', 'allowed-values'] as const : ['allowed-values', 'code'] as const) {
          const result = await replayFeedback(scenario, variant, async (content) => {
            const response = await requestOllama('/api/chat', {
              model, stream: false, format: {
                type: 'object', required: ['action', 'revision'], additionalProperties: false,
                properties: { action: { enum: ['read', 'abstain'] }, revision: { type: 'string' } },
              },
              options: { temperature: 0.2, seed, num_predict: 60 },
              messages: [{ role: 'system', content: 'Select one tool action given the observed feedback. Return a JSON object with action and revision. If abstaining use an empty revision.' },
                { role: 'user', content }],
            }) as { message?: { content?: string } };
            return response.message?.content ?? '';
          });
          runs.push({ model, ...identity, seed, case: scenario.id, variant, ...result });
          console.error(model, seed, scenario.id, variant, result.pass);
        }
      }
    }
  }
  await writeFile(output, JSON.stringify({ maxTurns: MAX_TURNS, temperature: 0.2, cases: CASES, runs }, null, 2) + '\n', { flag: 'wx' });
}

if (import.meta.main) main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
