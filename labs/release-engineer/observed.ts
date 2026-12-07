import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { releaseTasks } from './corpus.ts';
import { releaseBaselines, scoreRelease, type ReleaseAnswer } from './benchmark.ts';

import { applyReply, decodeStep, MAX_TURNS, PROTOCOL, SAMPLING, SEEDS, SYSTEM } from './live.ts';

type Row = {
  task: string;
  seed: number;
  mode: 'adaptive' | 'version-index';
  answer?: ReleaseAnswer;
  outcome: { pass: boolean; reason: string };
  trace: { raw: string; step: unknown; feedback?: string; accepted: boolean; inputTokens: number; outputTokens: number; elapsedMs: number }[];
};

const tasks = releaseTasks.filter((task) => task.split === 'holdout');
const expectedDigest = createHash('sha256').update(JSON.stringify(tasks)).digest('hex');
const taskById = new Map(tasks.map((task) => [task.id, task]));

function readReport(name: string, model: string) {
  const report = JSON.parse(readFileSync(new URL(`../../docs/experiments/${name}`, import.meta.url), 'utf8')) as {
    model: string;
    corpusDigest: string;
    seeds: number[];
    protocol: string;
    system: string;
    maxTurns: number;
    split: string;
    digest: string;
    ollama: string;
    temperature: number;
    numPredict: number;
    rows: Row[];
  };
  if (report.model !== model || report.protocol !== PROTOCOL || report.system !== SYSTEM || report.maxTurns !== MAX_TURNS
    || report.split !== 'holdout' || !/^[a-f0-9]{64}$/i.test(report.digest) || !report.ollama
    || report.temperature !== SAMPLING.temperature || report.numPredict !== SAMPLING.numPredict
    || String(report.seeds) !== String(SEEDS)) throw new Error(`Протокол или модель отличаются: ${name}`);
  if (report.corpusDigest !== expectedDigest) throw new Error(`Корпус прогона устарел: ${name}`);
  const expected = new Set(tasks.flatMap(({ id }) =>
    SEEDS.flatMap((seed) => ['adaptive', 'version-index'].map((mode) => `${id}:${seed}:${mode}`))));
  for (const row of report.rows) {
    const task = taskById.get(row.task);
    if (!task || !expected.delete(`${row.task}:${row.seed}:${row.mode}`)) throw new Error(`Лишний прогон: ${row.task}`);
    if (!row.trace.length || row.trace.length > MAX_TURNS) throw new Error(`Неверная длина трассы для ${row.task}`);
    const read = new Map<string, typeof task.documents[number]>();
    let final: ReleaseAnswer | undefined;
    for (const entry of row.trace) {
      if (final || ![entry.inputTokens, entry.outputTokens].every((n) => Number.isSafeInteger(n) && n > 0)) {
        throw new Error(`Неверный шаг или счётчики токенов для ${row.task}`);
      }
      const { step, feedback, answer } = applyReply(task, read, entry.raw);
      if (entry.accepted !== (feedback === undefined) || feedback !== entry.feedback
          || JSON.stringify(entry.step) !== JSON.stringify(step)) throw new Error(`Трасса не воспроизводится: ${row.task}`);
      final = answer;
    }
    if (JSON.stringify(final) !== JSON.stringify(row.answer) || (!final && row.trace.length !== MAX_TURNS)) {
      throw new Error(`Трасса не даёт заявленного результата: ${row.task}`);
    }
    const result = row.answer ? scoreRelease(task, row.answer) : { pass: false, reason: 'turn-budget' };
    if (row.outcome.pass !== result.pass || row.outcome.reason !== result.reason) {
      throw new Error(`Изменился вердикт для ${row.task}: ${name}`);
    }
  }
  if (expected.size) throw new Error(`Неполный результат: ${name}`);
  return report.rows;
}

const count = (value: number) => new Intl.NumberFormat('ru-RU').format(value);

function summarize(rows: Row[]) {
  const trace = rows.flatMap((row) => row.trace);
  const passed = rows.filter((row) => row.outcome.pass).length;
  const confirmed = rows.filter((row) => row.outcome.pass && row.answer?.status === 'confirmed').length;
  const tokens = trace.reduce((sum, step) => sum + (step.inputTokens ?? 0) + (step.outputTokens ?? 0), 0);
  let openDateFields = 0;
  let openPublicationCopy = 0;
  for (const row of rows) {
    for (const { raw, accepted } of row.trace) {
      if (!accepted) continue;
      const step = decodeStep(raw);
      if (step.kind !== 'read') continue;
      const date: unknown = JSON.parse(raw).date;
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(date)) continue;
      openDateFields++;
      const source = taskById.get(row.task)?.documents.find(({ id }) => id === step.id);
      if (source?.publishedAt === date) openPublicationCopy++;
    }
  }

  return {
    runs: rows.length, passed, calls: trace.length, tokens: count(tokens), openDateFields, openPublicationCopy,
    acceptedAbstentionsWithEvidence: rows.filter((row) => row.outcome.pass && row.answer?.status === 'abstain' && row.answer.evidence.length > 0).length,
    acceptedAbstentionsWithoutEvidence: rows.filter((row) => row.outcome.pass && row.answer?.status === 'abstain' && row.answer.evidence.length === 0).length,
    perSuccess: passed ? count(Math.round(tokens / passed)) : 'н/д',
    confirmed, perConfirmed: confirmed ? count(Math.round(tokens / confirmed)) : 'н/д',
    failures: Object.fromEntries([...new Set(rows.filter((row) => !row.outcome.pass).map((row) => row.outcome.reason))]
      .map((reason) => [reason, rows.filter((row) => !row.outcome.pass && row.outcome.reason === reason).length])),
    byProject: Object.fromEntries([...new Set(tasks.map((task) => task.project))].map((project) => {
      const group = rows.filter((row) => taskById.get(row.task)?.project === project);
      return [project, { runs: group.length, passed: group.filter((row) => row.outcome.pass).length }];
    })),
  };
}

export function releaseNumbers() {
  const qwen = readReport('release-holdout-qwen.json', 'qwen2.5:3b');
  const gemma = readReport('release-holdout-gemma.json', 'gemma3:4b');
  const rows = [...qwen, ...gemma];
  const a = (group: Row[]) => summarize(group.filter((row) => row.mode === 'adaptive'));
  const b = (group: Row[]) => summarize(group.filter((row) => row.mode === 'version-index'));
  const baseline = (agent: (task: typeof tasks[number]) => ReleaseAnswer) =>
    tasks.filter((task) => scoreRelease(task, agent(task)).pass).length;
  return {
    corpus: releaseTasks.length, holdout: tasks.length, dev: releaseTasks.length - tasks.length,
    baseline: { rule: baseline(releaseBaselines.rules), latest: baseline(releaseBaselines.latest),
      abstain: baseline(releaseBaselines.empty) },
    qwen: { adaptive: a(qwen), indexed: b(qwen) },
    gemma: { adaptive: a(gemma), indexed: b(gemma) },
    adaptive: a(rows), indexed: b(rows),
  };
}

if (import.meta.main) console.log(JSON.stringify(releaseNumbers(), null, 2));
