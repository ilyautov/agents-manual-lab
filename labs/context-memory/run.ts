import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PreferenceMemory, type MemorySnapshot } from './memory.ts';
import { resumeRefund, type Checkpoint } from './runtime.ts';
import { CASES, CHECKPOINT, HISTORY, SCOPE, makeSources } from './scenarios.ts';

function compare() {
  // Два намеренно устаревших контроля используют одинаковый факт из прошлого разными способами.
  const oldFact = { orderVersion: 1, policyVersion: 1, maxAmount: 5000, approved: true };
  const summary = { ticketId: CHECKPOINT.ticketId, amount: CHECKPOINT.amount, oldFact };
  const history = { ...summary, history: HISTORY.map(({ text }) => text) };
  const bytesOf = (input: unknown) => Buffer.byteLength(JSON.stringify(input), 'utf8');
  const legacy = (input: typeof summary, expected: string) => {
    const outcome = input.oldFact.approved && input.amount <= input.oldFact.maxAmount ? 'ready' : 'policy_denied';
    return { outcome, passed: outcome === expected, bytes: bytesOf(input), sourceReads: [] };
  };
  const memory = new PreferenceMemory();
  memory.apply(SCOPE, { source: 'user', revision: 1, value: 'chat', expiresAt: 100 }, 20);
  return {
    metric: 'UTF-8 байты JSON, обращения к источникам и совпадение решения с эталоном',
    rows: CASES.map(({ id, options, expected }) => {
      const { sources, reads } = makeSources(options);
      const result = resumeRefund(SCOPE, CHECKPOINT, sources, { turns: HISTORY, memory, now: 20, budget: 512 });
      return { id, expected, history: legacy(history, expected), summary: legacy(summary, expected),
        fresh: { ...result, sourceReads: reads, passed: result.outcome === expected } };
    }),
  };
}

function restart() {
  const dir = mkdtempSync(join(tmpdir(), 'agents-context-'));
  try {
    writeFileSync(join(dir, 'checkpoint.json'), JSON.stringify(CHECKPOINT), { flush: true });
    const memory = new PreferenceMemory();
    memory.apply(SCOPE, { source: 'user', revision: 1, value: 'chat', expiresAt: 100 }, 20);
    writeFileSync(join(dir, 'preference.json'), JSON.stringify(memory.snapshot(SCOPE, 20)!), { flush: true });
    const report = JSON.parse(execFileSync(process.execPath, [import.meta.filename, 'resume-snapshot', dir], {
      encoding: 'utf8', timeout: 6000,
    }));
    return { writerPid: process.pid, ...report };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function main([mode = 'compare', path, ...extra]: string[]) {
  if (mode === 'compare' && !path && !extra.length) return compare();
  if (mode === 'restart' && !path && !extra.length) return restart();
  if (mode === 'resume-snapshot' && path && !extra.length) {
    const checkpoint = JSON.parse(readFileSync(join(path, 'checkpoint.json'), 'utf8')) as Checkpoint;
    const preference = JSON.parse(readFileSync(join(path, 'preference.json'), 'utf8')) as MemorySnapshot;
    const memory = new PreferenceMemory();
    memory.restoreTrusted(SCOPE, preference, 21);
    const { sources, reads } = makeSources({ policy: { version: 2, maxAmount: 3500 } });
    const options = { memory, now: 21 };
    return {
      readerPid: process.pid,
      result: resumeRefund(SCOPE, checkpoint, sources, options),
      sourceReads: reads,
      checks: {
        unchanged: resumeRefund(SCOPE, checkpoint, makeSources().sources, options),
        updated: resumeRefund(SCOPE, checkpoint, makeSources({ policy: { version: 2, maxAmount: 5000 } }).sources, options),
      },
    };
  }
  throw new Error('npm run agent:context -- [compare|restart]');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    process.stdout.write(JSON.stringify(main(process.argv.slice(2)), null, 2) + '\n');
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
