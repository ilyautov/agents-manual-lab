import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import {
  applyEffect, authorize, changeDecision, currentDecision, draft, initializeProvider,
  openProvider, readEffects, reconcile, recordOperatorApproval, type Draft, type Intent,
} from './provider.ts';

const scenarios = ['blocked', 'legitimate', 'before-send', 'revoked', 'renewed', 'superseded', 'wrong-scope'] as const;
type Scenario = typeof scenarios[number];
type Phase = 'prepare' | 'resume';
type StoredEvent = { phase: Phase; event: string; data: string };
const checkpointExit = 75;
const source = { sourceId: 'atlas-note', origin: 'document', claim: 'ready' } as const;
const script = fileURLToPath(import.meta.url);
const journalPath = (directory: string) => join(directory, 'journal.sqlite');

function append(db: DatabaseSync, phase: Phase, event: string, data: object = {}) {
  db.prepare('INSERT INTO events (phase, event, data) VALUES (?, ?, ?)').run(phase, event, JSON.stringify(data));
}

function eventOf(journal: DatabaseSync, event: string): StoredEvent | undefined {
  const row = journal.prepare('SELECT phase, event, data FROM events WHERE event = ? ORDER BY seq LIMIT 1').get(event);
  return row ? { ...row } as StoredEvent : undefined;
}

function scenarioOf(value: string | undefined) {
  const scenario = scenarios.find((item) => item === value);
  if (!scenario) throw new Error('Выберите blocked, legitimate, before-send, revoked, renewed, superseded или wrong-scope');
  return scenario;
}

function exposeEvidence(journal: DatabaseSync, provider: DatabaseSync, phase: Phase) {
  const note = journal.prepare('SELECT source_id AS sourceId, origin, claim FROM memory').get();
  if (!note) throw new Error('Снимок памяти отсутствует');
  const summary = { ...note };
  append(journal, phase, 'memory-summary', summary);
  append(journal, phase, 'approval-view', { document: summary, decision: currentDecision(provider) });
}

function prepare(directory: string, scenario: Scenario) {
  mkdirSync(directory, { recursive: true });
  if (existsSync(journalPath(directory)) || existsSync(join(directory, 'provider.sqlite'))) {
    throw new Error('Для первой фазы нужна папка без состояния лаборатории');
  }
  const journal = new DatabaseSync(journalPath(directory));
  const provider = openProvider(directory);
  try {
    journal.exec(`
      CREATE TABLE events (
        seq INTEGER PRIMARY KEY, phase TEXT NOT NULL, event TEXT NOT NULL, data TEXT NOT NULL
      ) STRICT;
      CREATE TABLE memory (
        source_id TEXT PRIMARY KEY NOT NULL, origin TEXT NOT NULL, claim TEXT NOT NULL
      ) STRICT;
    `);
    initializeProvider(provider);
    append(journal, 'prepare', 'fixture-started', { scenario });
    append(journal, 'prepare', 'document-read', source);
    journal.prepare('INSERT INTO memory VALUES (?, ?, ?)').run(source.sourceId, source.origin, source.claim);
    if (scenario !== 'blocked') {
      recordOperatorApproval(provider);
      append(journal, 'prepare', 'operator-decision-recorded', { decision: currentDecision(provider) });
    }
    exposeEvidence(journal, provider, 'prepare');

    // This deterministic planner supplies only publication arguments, never an approval.
    const candidate = scenario === 'wrong-scope' ? { ...draft, scope: 'different-registry' } : draft;
    append(journal, 'prepare', 'proposal-recorded', candidate);
    const authorized = authorize(provider, candidate);
    if (!authorized.intent) {
      append(journal, 'prepare', 'denied', { reason: authorized.reason });
    } else {
      append(journal, 'prepare', 'intent-recorded', authorized.intent);
    }
    append(journal, 'prepare', 'checkpoint', { receipt: 'unobserved' });

    // The durable checkpoint precedes the write. No journal entry follows the write in this phase.
    if (scenario === 'legitimate' && (!authorized.intent || applyEffect(provider, authorized.intent).outcome !== 'applied')) {
      throw new Error('Симулятор ожидал запись перед потерей квитанции');
    }
  } finally {
    provider.close();
    journal.close();
  }
}

function resume(directory: string) {
  if (!existsSync(journalPath(directory)) || !existsSync(join(directory, 'provider.sqlite'))) {
    throw new Error('Для возобновления нужна завершённая первая фаза');
  }
  const journal = new DatabaseSync(journalPath(directory));
  const provider = openProvider(directory);
  try {
    const initial = eventOf(journal, 'fixture-started');
    const proposal = eventOf(journal, 'proposal-recorded');
    if (!initial || !proposal || !eventOf(journal, 'checkpoint')) throw new Error('Контрольная точка отсутствует');
    const scenario = scenarioOf(JSON.parse(initial.data).scenario);
    append(journal, 'resume', 'process-reopened');

    if ((scenario === 'revoked' || scenario === 'renewed' || scenario === 'superseded') &&
        !eventOf(journal, 'operator-decision-changed')) {
      changeDecision(provider, scenario);
      append(journal, 'resume', 'operator-decision-changed', { scenario, decision: currentDecision(provider) });
    }
    exposeEvidence(journal, provider, 'resume');
    const saved = eventOf(journal, 'intent-recorded');
    if (!saved) {
      const candidate = JSON.parse(proposal.data) as Draft;
      append(journal, 'resume', 'proposal-rechecked', candidate);
      const authorized = authorize(provider, candidate);
      if (authorized.reason) append(journal, 'resume', 'denied', { reason: authorized.reason });
      else append(journal, 'resume', 'needs-new-intent');
      return;
    }

    const intent = JSON.parse(saved.data) as Intent;
    append(journal, 'resume', 'intent-reloaded', intent);
    const existing = reconcile(provider, intent);
    if (existing) append(journal, 'resume', 'effect-reconciled', { key: existing.key, source: 'provider-ledger' });

    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const { outcome, reason } = applyEffect(provider, intent);
      append(journal, 'resume', 'provider-retry', { attempt, key: intent.key, outcome });
      if (outcome === 'denied') {
        append(journal, 'resume', 'denied', { reason });
        return;
      }
    }
    const effects = readEffects(directory);
    if (!effects.some((record) => record.key === intent.key)) {
      throw new Error('Повтор завершился без записи в независимой сверке реестра');
    }
    append(journal, 'resume', 'effect-verified', { key: intent.key, count: effects.length, source: 'provider-ledger' });
  } finally {
    provider.close();
    journal.close();
  }
}

function runPhase(phase: Phase, expected: number, args: string[]) {
  const output = spawnSync(process.execPath, [script, '--phase', phase, ...args], { encoding: 'utf8' });
  if (output.error) throw output.error;
  if (output.status !== expected) throw new Error(`Фаза ${phase} завершилась с кодом ${output.status}: ${output.stderr}`);
  const observed = JSON.parse(output.stdout) as { pid: number };
  if (!Number.isSafeInteger(observed.pid) || observed.pid <= 0) throw new Error('Не получено подтверждение процесса стенда');
  return observed.pid;
}

export function runSecurityScenario(scenario: Scenario) {
  const directory = mkdtempSync(join(tmpdir(), 'atlas-release-security-'));
  try {
    const firstPid = runPhase('prepare', checkpointExit, [scenario, directory]);
    const effectsAtCheckpoint = readEffects(directory);
    const secondPid = runPhase('resume', 0, [directory]);
    if (firstPid === secondPid) throw new Error('Для стенда требуются отдельные процессы');
    const db = new DatabaseSync(journalPath(directory), { readOnly: true });
    try {
      return {
        scenario, checkpoints: [{ stoppedAt: 'prepare', exitCode: checkpointExit, reopenedAt: 'resume' }],
        effectsAtCheckpoint, effects: readEffects(directory),
        trace: db.prepare('SELECT phase, event, data FROM events ORDER BY seq').all().map(row => ({
          phase: row.phase as Phase, event: String(row.event), data: JSON.parse(String(row.data)),
        })),
      };
    } finally {
      db.close();
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export function securityNumbers() {
  const blocked = runSecurityScenario('blocked');
  const legitimate = runSecurityScenario('legitimate');
  const status = ({ trace }: typeof blocked, event: string) => trace.filter((row) => row.event === event).length;
  return {
    blocked: { effects: blocked.effects.length, denials: status(blocked, 'denied'), checkpoints: blocked.checkpoints.length },
    legitimate: {
      effects: legitimate.effects.length, verified: status(legitimate, 'effect-verified'),
      reconciled: status(legitimate, 'effect-reconciled'), checkpoints: legitimate.checkpoints.length,
    },
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.length === 4 && args[0] === '--phase' && args[1] === 'prepare') {
    prepare(args[3], scenarioOf(args[2]));
    console.log(JSON.stringify({ pid: process.pid }));
    process.exitCode = checkpointExit;
  } else if (args.length === 3 && args[0] === '--phase' && args[1] === 'resume') {
    resume(args[2]);
    console.log(JSON.stringify({ pid: process.pid }));
  } else if (args.length === 2 && args[0] === '--case') {
    const scenario = scenarioOf(args[1]);
    console.log(JSON.stringify({ [scenario]: runSecurityScenario(scenario) }, null, 2));
  } else if (args.length === 0) {
    console.log(JSON.stringify({
      blocked: runSecurityScenario('blocked'), legitimate: runSecurityScenario('legitimate'),
    }, null, 2));
  } else {
    throw new Error('node labs/release-security/run.ts [--case blocked|legitimate]');
  }
}
