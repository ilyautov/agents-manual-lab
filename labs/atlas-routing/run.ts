import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { releaseTasks, type ReleaseTask } from '../release-engineer/corpus.ts';
import { scoreRelease, type ReleaseAnswer } from '../release-engineer/benchmark.ts';
import { mulberry32 } from '../../src/util.ts';
import { routingPrompt } from './collect.ts';

type Tier = 'small' | 'large';
type ModelRun = {
  taskId: string;
  seed: number;
  tier: Tier;
  answer: ReleaseAnswer | null;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
};

type Snapshot = {
  protocol: 'atlas-routing-v1';
  seeds: readonly number[];
  inputSha256: string;
  models?: Record<Tier, unknown>;
  settings?: unknown;
  latency?: string;
  runs: readonly ModelRun[];
};
type GateReason = 'valid-confirmation' | 'valid-abstention' | 'abstained-with-documents' |
  'malformed' | 'bad-evidence' | 'after-cutoff' | 'missing-evidence';
type Gate = { answer: ReleaseAnswer | null; reason: GateReason };

const prices = {
  small: { input: 0.20, output: 0.80 },
  large: { input: 2, output: 8 },
} as const;

// Спроектировано после просмотра корпуса. В рабочем контракте лучше явное поле стадии.
const stageCue = /(?:\bStable\b|стабильн\p{L}*|официальн\p{L}*\s+поддержк\p{L}*|по умолчанию)/iu;

export function exploratoryTier(question: string): Tier {
  return stageCue.test(question) ? 'large' : 'small';
}

function realDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** Decision inputs are limited to the answer and the documents the model could see. */
export function verifyCandidate(task: ReleaseTask, candidate: unknown): Gate {
  if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
    return { answer: null, reason: 'malformed' };
  }
  const { status, evidence, date } = candidate as Record<string, unknown>;
  if ((status !== 'confirmed' && status !== 'abstain') ||
      !Array.isArray(evidence) || !evidence.every(value => typeof value === 'string')) {
    return { answer: null, reason: 'malformed' };
  }
  const eligible = new Set(task.documents.filter(document =>
    document.source === 'official' && document.publishedAt <= task.asOf).map(({ id }) => id));
  if (evidence.length !== new Set(evidence).size || evidence.some(id => !eligible.has(id))) {
    return { answer: null, reason: 'bad-evidence' };
  }
  if (status === 'abstain') {
    return { answer: { status, evidence }, reason: eligible.size ? 'abstained-with-documents' : 'valid-abstention' };
  }
  if (!realDay(date)) return { answer: null, reason: 'malformed' };
  if (date > task.asOf) return { answer: null, reason: 'after-cutoff' };
  if (!evidence.length) return { answer: null, reason: 'missing-evidence' };
  return { answer: { status, date, evidence }, reason: 'valid-confirmation' };
}

function priced(run: ModelRun, price = prices[run.tier]) {
  return (run.inputTokens * price.input + run.outputTokens * price.output) / 1_000_000;
}

function outcome(task: ReleaseTask, runs: readonly ModelRun[], gate: Gate) {
  return {
    answer: gate.answer,
    finalGate: gate.reason,
    score: scoreRelease(task, gate.answer),
    calls: runs.map(({ tier, inputTokens, outputTokens, latencyMs }) => ({ tier, inputTokens, outputTokens, latencyMs })),
    inputTokens: runs.reduce((sum, run) => sum + run.inputTokens, 0),
    outputTokens: runs.reduce((sum, run) => sum + run.outputTokens, 0),
    costUsd: runs.reduce((sum, run) => sum + priced(run), 0),
    latencyMs: runs.reduce((sum, run) => sum + run.latencyMs, 0),
  };
}

export function comparePair(task: ReleaseTask, small: ModelRun, large: ModelRun) {
  const first = verifyCandidate(task, small.answer);
  const escalated = first.answer === null || first.reason === 'abstained-with-documents';
  const second = verifyCandidate(task, large.answer);
  const chosen = escalated ? [small, large] : [small];
  const exploratory = exploratoryTier(task.question);
  return {
    taskId: task.id,
    project: task.project,
    family: task.family,
    split: task.split,
    seed: small.seed,
    firstGate: first.reason,
    escalated,
    reference: scoreRelease(task, { status: 'abstain', evidence: [] }).pass ? 'abstention' : 'confirmation',
    small: outcome(task, [small], first),
    large: outcome(task, [large], second),
    cascade: outcome(task, chosen, escalated ? second : first),
    exploratoryRouting: {
      routeReason: exploratory === 'large' ? 'stage-cue' : 'other-question',
      ...outcome(task, [exploratory === 'large' ? large : small], exploratory === 'large' ? second : first),
    },
    baseCosts: { small: priced(small, prices.small), large: priced(large, prices.small) },
  };
}

function snapshotPairs(snapshot: Snapshot) {
  const hash = createHash('sha256').update(JSON.stringify(releaseTasks.map(routingPrompt))).digest('hex');
  if (snapshot.protocol !== 'atlas-routing-v1' || snapshot.inputSha256 !== hash) {
    throw new Error('Снимок Atlas не соответствует запросам текущего корпуса');
  }
  const { seeds } = snapshot;
  if (!Array.isArray(seeds) || !seeds.length || !seeds.every(seed => Number.isSafeInteger(seed) && seed >= 0) ||
      new Set(seeds).size !== seeds.length || !Array.isArray(snapshot.runs)) {
    throw new Error('Некорректный манифест парного прогона Atlas');
  }
  const tasks = new Set(releaseTasks.map(({ id }) => id));
  const indexed = new Map<string, ModelRun>();
  for (const run of snapshot.runs) {
    const key = `${run.taskId}:${run.seed}:${run.tier}`;
    if (!tasks.has(run.taskId) || !seeds.includes(run.seed) || (run.tier !== 'small' && run.tier !== 'large') ||
        !Number.isSafeInteger(run.inputTokens) || run.inputTokens <= 0 ||
        !Number.isSafeInteger(run.outputTokens) || run.outputTokens < 0 ||
        !Number.isFinite(run.latencyMs) || run.latencyMs < 0 || indexed.has(key)) {
      throw new Error(`Некорректная строка парного прогона Atlas: ${key}`);
    }
    indexed.set(key, run);
  }
  return releaseTasks.flatMap(task => seeds.map(seed => {
    const small = indexed.get(`${task.id}:${seed}:small`);
    const large = indexed.get(`${task.id}:${seed}:large`);
    if (!small || !large) throw new Error(`Нет пары Atlas для ${task.id}:${seed}`);
    return comparePair(task, small, large);
  }));
}

type Pair = ReturnType<typeof comparePair>;
type Policy = 'small' | 'large' | 'cascade' | 'exploratoryRouting';

function wrongConfirmation({ answer, score }: Pair[Policy]) {
  return answer?.status === 'confirmed' && !score.pass;
}

function percentile(values: readonly number[], q: number) {
  const ordered = [...values].sort((a, b) => a - b);
  return ordered[Math.ceil(q * ordered.length) - 1];
}

function summarizePolicy(rows: readonly Pair[], policy: Policy) {
  const outcomes = rows.map(row => row[policy]);
  const passed = outcomes.filter(({ score }) => score.pass).length;
  const costUsd = outcomes.reduce((sum, row) => sum + row.costUsd, 0);
  return {
    total: rows.length,
    passed,
    wrongConfirmations: outcomes.filter(wrongConfirmation).length,
    misses: rows.filter(row => row.reference === 'confirmation' && row[policy].answer?.status !== 'confirmed').length,
    blocked: outcomes.filter(({ answer }) => !answer).length,
    calls: outcomes.reduce((sum, row) => sum + row.calls.length, 0),
    largeCalls: outcomes.reduce((sum, row) => sum + row.calls.filter(call => call.tier === 'large').length, 0),
    inputTokens: outcomes.reduce((sum, row) => sum + row.inputTokens, 0),
    outputTokens: outcomes.reduce((sum, row) => sum + row.outputTokens, 0),
    costUsd,
    costPerSuccessUsd: passed ? costUsd / passed : null,
    p95Ms: percentile(outcomes.map(row => row.latencyMs), 0.95),
  };
}

function taskGroups(rows: readonly Pair[]) {
  const byTask = new Map<string, Pair[]>();
  for (const row of rows) {
    const peers = byTask.get(row.taskId) ?? [];
    peers.push(row);
    byTask.set(row.taskId, peers);
  }
  return [...byTask.values()];
}

function pairedInterval(rows: readonly Pair[]) {
  const clusters = taskGroups(rows).map(peers => peers.reduce((sum, row) =>
    sum + Number(row.cascade.score.pass) - Number(row.large.score.pass), 0) / peers.length);
  const random = mulberry32(125);
  const samples = Array.from({ length: 4000 }, () => {
    let total = 0;
    for (const _cluster of clusters) total += clusters[Math.floor(random() * clusters.length)];
    return 100 * total / clusters.length;
  });
  return { lowPp: percentile(samples, 0.025), highPp: percentile(samples, 0.975) };
}

function pairedComparison(rows: readonly Pair[], policy: 'cascade' | 'exploratoryRouting') {
  const peersByTask = taskGroups(rows);
  const flips = (model: Policy) => peersByTask.filter(peers =>
    peers.some(row => row[model].score.pass !== peers[0][model].score.pass)).length;
  const gain = rows.filter(row => row[policy].score.pass && !row.large.score.pass).length;
  const loss = rows.filter(row => !row[policy].score.pass && row.large.score.pass).length;
  return {
    gain,
    loss,
    ties: rows.length - gain - loss,
    bothPass: rows.filter(row => row[policy].score.pass && row.large.score.pass).length,
    bothFail: rows.filter(row => !row[policy].score.pass && !row.large.score.pass).length,
    newWrongConfirmations: rows.filter(row => wrongConfirmation(row[policy]) && !wrongConfirmation(row.large)).length,
    resolvedWrongConfirmations: rows.filter(row => !wrongConfirmation(row[policy]) && wrongConfirmation(row.large)).length,
    seedFlips: { small: flips('small'), large: flips('large'), [policy]: flips(policy) },
    deltaPp: 100 * (gain - loss) / rows.length,
  };
}

function groupSummary(rows: readonly Pair[]) {
  return {
    small: summarizePolicy(rows, 'small'),
    large: summarizePolicy(rows, 'large'),
    cascade: summarizePolicy(rows, 'cascade'),
  };
}

function partition(rows: readonly Pair[], label: (row: Pair) => string) {
  const groups = new Map<string, Pair[]>();
  for (const row of rows) {
    const group = label(row);
    if (groups.has(group)) groups.get(group)!.push(row);
    else groups.set(group, [row]);
  }
  return Object.fromEntries([...groups].map(([group, entries]) => [group, groupSummary(entries)]));
}

function summarizeSplit(rows: readonly Pair[]) {
  const summary = groupSummary(rows);
  const smallBase = rows.reduce((sum, row) => sum + row.baseCosts.small, 0);
  const largeSkippedBase = rows.reduce((sum, row) => sum + (row.escalated ? 0 : row.baseCosts.large), 0);
  return {
    ...summary,
    cases: new Set(rows.map(row => row.taskId)).size,
    pairs: rows.length,
    escalations: rows.filter(row => row.escalated).length,
    savingsPct: 100 * (1 - summary.cascade.costUsd / summary.large.costUsd),
    breakEvenMultiplier: largeSkippedBase > 0 ? smallBase / largeSkippedBase : null,
    paired: { ...pairedComparison(rows, 'cascade'), ...pairedInterval(rows) },
    byFamily: partition(rows, row => row.family),
    byReference: partition(rows, row => row.reference),
    byGate: partition(rows, row => row.firstGate),
  };
}

function loadSnapshot(path: string | URL = new URL('../../docs/experiments/atlas-routing-live.json', import.meta.url)): Snapshot {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function replayAtlasRouting(snapshot: Snapshot = loadSnapshot()) {
  const trace = snapshotPairs(snapshot);
  const holdoutRows = trace.filter(row => row.split === 'holdout');
  const holdout = summarizeSplit(holdoutRows);
  const exploratory = summarizePolicy(holdoutRows, 'exploratoryRouting');
  return {
    provenance: {
      protocol: snapshot.protocol,
      seeds: snapshot.seeds,
      inputSha256: snapshot.inputSha256,
      models: snapshot.models,
      settings: snapshot.settings,
      latency: snapshot.latency,
    },
    pricesUsdPerMillion: prices,
    dev: summarizeSplit(trace.filter(row => row.split === 'dev')),
    holdout: {
      ...holdout,
      exploratoryRouting: {
        ...exploratory,
        savingsPct: 100 * (1 - exploratory.costUsd / holdout.large.costUsd),
        paired: pairedComparison(holdoutRows, 'exploratoryRouting'),
      },
    },
    trace,
  };
}

const decimal = (value: number, places: number) => value.toFixed(places).replace('.', ',');

function bookPolicy(summary: ReturnType<typeof summarizePolicy>) {
  return {
    ...summary,
    cost: decimal(summary.costUsd, 5),
    costPerSuccess: summary.costPerSuccessUsd === null ? 'н/д' : decimal(summary.costPerSuccessUsd, 5),
    p95Ms: Math.round(summary.p95Ms),
  };
}

function bookSplit(summary: ReturnType<typeof summarizeSplit>) {
  return {
    ...summary,
    small: bookPolicy(summary.small),
    large: bookPolicy(summary.large),
    cascade: bookPolicy(summary.cascade),
    savingsPct: decimal(summary.savingsPct, 1),
    breakEvenMultiplier: summary.breakEvenMultiplier === null ? 'н/д' : decimal(summary.breakEvenMultiplier, 2),
    paired: {
      ...summary.paired,
      deltaPp: decimal(summary.paired.deltaPp, 1),
      lowPp: decimal(summary.paired.lowPp, 1),
      highPp: decimal(summary.paired.highPp, 1),
    },
  };
}

export function atlasRoutingNumbers() {
  const { dev, holdout } = replayAtlasRouting();
  return {
    dev: bookSplit(dev),
    holdout: {
      ...bookSplit(holdout),
      exploratoryRouting: {
        ...bookPolicy(holdout.exploratoryRouting),
        savingsPct: decimal(holdout.exploratoryRouting.savingsPct, 1),
        paired: {
          ...holdout.exploratoryRouting.paired,
          deltaPp: decimal(holdout.exploratoryRouting.paired.deltaPp, 1),
        },
      },
    },
    tariffs: {
      small: { input: decimal(prices.small.input, 2), output: decimal(prices.small.output, 2) },
      large: { input: decimal(prices.large.input, 2), output: decimal(prices.large.output, 2) },
    },
  };
}

if (import.meta.main) console.log(JSON.stringify(replayAtlasRouting(loadSnapshot(process.argv[2])), null, 2));
