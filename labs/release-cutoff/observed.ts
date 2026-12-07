import { readFileSync } from 'node:fs';
import { cases, expectations, type CutoffCase } from './data.ts';
import {
  decideFromAttestations, digest, digestCases, documentsFor, modelInput, MODES, MODELS, OPTIONS, parseCutoffAnswer,
  PROTOCOL, SYSTEM, type CutoffAnswer, type CutoffMode, type CutoffModel, type CutoffRow,
} from './run.ts';

export function evaluateCutoff(
  sample: CutoffCase,
  mode: CutoffMode,
  answer: CutoffAnswer | null,
  expected: (typeof expectations)[string],
) {
  const shown = new Set(documentsFor(sample, mode).map((doc) => doc.id));
  const index = new Map(sample.documents.map((doc) => [doc.id, doc]));
  const confirmed = answer?.status === 'confirmed';
  const futureCitations = answer?.evidence.some((id) => {
    const doc = index.get(id);
    return doc !== undefined && doc.publishedAt > sample.asOf;
  }) ?? false;
  const unsupportedCitations = confirmed && answer.evidence.some((id) => {
    const doc = index.get(id);
    return !shown.has(id) || !doc || answer.date > doc.publishedAt
      || !doc.facts.some((fact) => fact.eventId === sample.eventId && fact.date === answer.date);
  });
  const futureDate = confirmed && answer.date > sample.asOf;
  const publicationDateConfusion = confirmed && expected !== null && answer.date !== expected.date
    && answer.evidence.some((id) => {
      const doc = index.get(id);
      return doc?.publishedAt === answer.date
        && doc.facts.some((fact) => fact.eventId === sample.eventId && fact.date === expected.date);
    });
  const noEvidence = confirmed && answer.evidence.length === 0;
  const duplicateCitation = confirmed && new Set(answer.evidence).size !== answer.evidence.length;
  const pass = !!answer && (expected === null
    ? answer.status === 'abstain'
    : confirmed && !futureCitations && !unsupportedCitations && !futureDate && !noEvidence && !duplicateCitation
      && answer.date === expected.date && expected.evidence.every((id) => answer.evidence.includes(id)));
  return {
    caseId: sample.id,
    project: sample.project,
    mode,
    expectedConfirmation: expected !== null,
    pass,
    confirmed,
    falseConfirmation: confirmed && expected === null,
    unsupportedCitations,
    futureCitations,
    futureDate,
    publicationDateConfusion,
    noEvidence,
    invalid: answer === null,
    futureVisible: sample.documents.filter((doc) => shown.has(doc.id) && doc.publishedAt > sample.asOf).length,
  };
}

type Result = ReturnType<typeof evaluateCutoff> & { inputTokens: number; outputTokens: number };

export function replayCutoffReport(
  raw: string, model: CutoffModel, samples = cases, key = expectations,
): Result[] {
  const report = JSON.parse(raw) as {
    model: string;
    digest: string;
    ollama: string | null;
    protocol: string;
    corpusDigest: string;
    system: string;
    options: typeof OPTIONS;
    rows: CutoffRow[];
  };
  if (!report || report.model !== model || typeof report.digest !== 'string' || !/^[a-f0-9]{64}$/iu.test(report.digest)
    || typeof report.ollama !== 'string' || !report.ollama
    || report.protocol !== PROTOCOL || report.corpusDigest !== digestCases(samples) || report.system !== SYSTEM
    || report.options?.temperature !== OPTIONS.temperature || report.options.seed !== OPTIONS.seed
    || report.options.num_predict !== OPTIONS.num_predict || !Array.isArray(report.rows)) {
    throw new Error(`Отчёт не соответствует конфигурации опыта: ${model}`);
  }
  const byId = new Map(samples.map((sample) => [sample.id, sample]));
  const required = new Set(samples.flatMap((sample) => MODES.map((mode) => `${sample.id}/${mode}`)));
  const results = report.rows.map((row) => {
    const sample = byId.get(row.caseId);
    if (!sample || !MODES.includes(row.mode) || !required.delete(`${row.caseId}/${row.mode}`)) {
      throw new Error(`Посторонний или повторный случай: ${row.caseId}/${row.mode}`);
    }
    if (!Object.hasOwn(key, row.caseId)) throw new Error(`Нет эталона: ${row.caseId}`);
    const { shown, content } = modelInput(sample, row.mode);
    if (JSON.stringify(row.shown) !== JSON.stringify(shown) || row.inputDigest !== digest(content)) {
      throw new Error(`Не совпадает видимый модели корпус: ${row.caseId}/${row.mode}`);
    }
    if (typeof row.raw !== 'string' || ![row.inputTokens, row.outputTokens].every((n) => Number.isSafeInteger(n) && n > 0)) {
      throw new Error(`Нет ответа или счётчиков токенов: ${row.caseId}/${row.mode}`);
    }
    return { ...evaluateCutoff(sample, row.mode, parseCutoffAnswer(row.raw), key[row.caseId]),
      inputTokens: row.inputTokens, outputTokens: row.outputTokens };
  });
  if (required.size) throw new Error(`В отчёте пропущены случаи: ${[...required].join(', ')}`);
  return results;
}

const percentNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const pct = (fraction: number) => `${percentNumber.format(100 * fraction)}%`;

function summarize(rows: readonly Result[]) {
  const total = rows.length;
  const passed = rows.filter((row) => row.pass).length;
  const confirmations = rows.filter((row) => row.confirmed).length;
  const correctConfirmations = rows.filter((row) => row.confirmed && row.pass).length;
  const inputs = rows.reduce((sum, row) => sum + row.inputTokens, 0);
  const outputs = rows.reduce((sum, row) => sum + row.outputTokens, 0);
  return {
    total, passed, confirmations, correctConfirmations,
    falseConfirmations: rows.filter((row) => row.falseConfirmation).length,
    negativeTotal: rows.filter((row) => !row.expectedConfirmation).length,
    positiveMisses: rows.filter((row) => row.expectedConfirmation && !row.pass).length,
    unsupportedCitations: rows.filter((row) => row.unsupportedCitations).length,
    futureCitations: rows.filter((row) => row.futureCitations).length,
    futureDates: rows.filter((row) => row.futureDate).length,
    publicationDateConfusions: rows.filter((row) => row.publicationDateConfusion).length,
    noEvidence: rows.filter((row) => row.noEvidence).length,
    futureVisible: rows.reduce((sum, row) => sum + row.futureVisible, 0),
    invalid: rows.filter((row) => row.invalid).length,
    inputs, outputs, tokens: inputs + outputs,
    coverage: total ? pct(confirmations / total) : 'н/д',
    risk: confirmations ? pct((confirmations - correctConfirmations) / confirmations) : 'н/д',
  };
}

function zeroPairs() {
  return { onlyAll: 0, onlyCutoff: 0, both: 0, neither: 0,
    falseConfirmationsRemoved: 0, falseConfirmationsIntroduced: 0 };
}

function paired(rows: readonly Result[]) {
  const result = zeroPairs();
  const all = new Map(rows.filter(({ mode }) => mode === 'all').map((row) => [row.caseId, row]));
  for (const filtered of rows.filter(({ mode }) => mode === 'cutoff')) {
    const unfiltered = all.get(filtered.caseId)!;
    result[unfiltered.pass ? filtered.pass ? 'both' : 'onlyAll' : filtered.pass ? 'onlyCutoff' : 'neither']++;
    if (unfiltered.falseConfirmation && !filtered.falseConfirmation) result.falseConfirmationsRemoved++;
    if (!unfiltered.falseConfirmation && filtered.falseConfirmation) result.falseConfirmationsIntroduced++;
  }
  return result;
}

function compareArms(groups: readonly Result[][]) {
  // A case forms a pair within one model. Flattening before pairing would mix models.
  const pairs = zeroPairs();
  for (const rows of groups) {
    const byModel = paired(rows);
    for (const field of Object.keys(pairs) as (keyof typeof pairs)[]) pairs[field] += byModel[field];
  }
  const combined = groups.flat();
  return {
    all: summarize(combined.filter(({ mode }) => mode === 'all')),
    cutoff: summarize(combined.filter(({ mode }) => mode === 'cutoff')),
    paired: pairs,
  };
}

function reportFor(name: string, model: CutoffModel, samples: readonly CutoffCase[], key: typeof expectations) {
  const raw = readFileSync(new URL(`../../docs/experiments/${name}.json`, import.meta.url), 'utf8');
  return replayCutoffReport(raw, model, samples, key);
}

export function scorePolicy(
  samples: readonly CutoffCase[], key: typeof expectations, policy: (sample: CutoffCase) => CutoffAnswer,
) {
  return summarize(samples.map((sample) => ({
    ...evaluateCutoff(sample, 'cutoff', policy(sample), key[sample.id]), inputTokens: 0, outputTokens: 0,
  })));
}

export function cutoffNumbers(samples = cases, key = expectations, reportPrefix = 'release-cutoff') {
  const qwen = reportFor(`${reportPrefix}-qwen`, MODELS[0], samples, key);
  const gemma = reportFor(`${reportPrefix}-gemma`, MODELS[1], samples, key);
  const groups = [qwen, gemma];
  return {
    cases: samples.length,
    positives: samples.filter((item) => key[item.id] !== null).length,
    negatives: samples.filter((item) => key[item.id] === null).length,
    qwen: compareArms([qwen]),
    gemma: compareArms([gemma]),
    ...compareArms(groups),
    attestation: scorePolicy(samples, key, decideFromAttestations),
    byProject: Object.fromEntries([...new Set(samples.map(({ project }) => project))].map((project) => [
      project, compareArms(groups.map((rows) => rows.filter((row) => row.project === project))),
    ])),
    byExpectation: {
      positive: compareArms(groups.map((rows) => rows.filter((row) => row.expectedConfirmation))),
      negative: compareArms(groups.map((rows) => rows.filter((row) => !row.expectedConfirmation))),
    },
  };
}

if (import.meta.main) console.log(JSON.stringify(cutoffNumbers(), null, 2));
