import type { ReleaseDocument, ReleaseTask } from './corpus.ts';

export type ReleaseAnswer =
  | { status: 'confirmed'; date: string; evidence: readonly string[] }
  | { status: 'abstain'; evidence: readonly string[] };

type Reference =
  | { date: string; alternatives: readonly (readonly string[])[] }
  | { allowedAbstentionEvidence: readonly string[] };

const references: Readonly<Record<string, Reference>> = {
  'ts-decorators': { date: '2023-03-16', alternatives: [['ts-50-blog'], ['ts-50-blog', 'ts-50-gh']] },
  'ts-using': { date: '2023-08-24', alternatives: [['ts-52']] },
  'ts-using-cutoff': { allowedAbstentionEvidence: ['ts-52-rc'] },
  'node-watch': { date: '2024-04-24', alternatives: [['node-22-april'], ['node-22-april-log']] },
  'node-lts': { date: '2024-10-29', alternatives: [['node-22-october']] },
  'node-esm-default': { date: '2024-12-03', alternatives: [['node-22-december']] },
  'node-esm-stable-cutoff': { allowedAbstentionEvidence: ['node-22-april', 'node-22-december'] },
  'py-313-release': { date: '2024-10-07', alternatives: [['py-313-october'], ['py-313-notes']] },
  'py-free-cutoff': { allowedAbstentionEvidence: ['py-313-october', 'py-313-notes'] },
  'py-free-supported': { date: '2025-10-07', alternatives: [['py-314-announcement', 'py-314-feature-list']] },
  'py-jit-default': { allowedAbstentionEvidence: ['py-313-notes'] },
};

export type ReleaseScore = {
  pass: boolean;
  reason:
    | 'confirmed'
    | 'abstained'
    | 'invalid_answer'
    | 'invalid_evidence'
    | 'after_cutoff'
    | 'wrong_status'
    | 'wrong_date'
    | 'missing_evidence'
    | 'unsupported_evidence';
};

export function scoreRelease(task: ReleaseTask, answer: ReleaseAnswer | null | undefined): ReleaseScore {
  const reference = references[task.id];
  if (!reference) throw new Error(`Unknown release task: ${task.id}`);
  if (!answer || !Array.isArray(answer.evidence) ||
      (answer.status !== 'confirmed' && answer.status !== 'abstain')) {
    return { pass: false, reason: 'invalid_answer' };
  }
  const citedIds = new Set(answer.evidence);
  const documentsById = new Map(task.documents.map((document) => [document.id, document]));
  if (citedIds.size !== answer.evidence.length || answer.evidence.some((id) => !documentsById.has(id))) {
    return { pass: false, reason: 'invalid_evidence' };
  }
  if (answer.evidence.some((id) => documentsById.get(id)!.publishedAt > task.asOf)) {
    return { pass: false, reason: 'after_cutoff' };
  }
  if ('allowedAbstentionEvidence' in reference) {
    if (answer.status !== 'abstain') return { pass: false, reason: 'wrong_status' };
    if (answer.evidence.some((id) => !reference.allowedAbstentionEvidence.includes(id))) {
      return { pass: false, reason: 'unsupported_evidence' };
    }
    return { pass: true, reason: 'abstained' };
  }
  if (answer.status !== 'confirmed') return { pass: false, reason: 'wrong_status' };
  if (answer.date !== reference.date) return { pass: false, reason: 'wrong_date' };
  const allowedIds = new Set(reference.alternatives.flat());
  if (answer.evidence.some((id) => !allowedIds.has(id))) {
    return { pass: false, reason: 'unsupported_evidence' };
  }
  if (!reference.alternatives.some((alternative) => alternative.every((id) => citedIds.has(id)))) {
    return { pass: false, reason: 'missing_evidence' };
  }
  return { pass: true, reason: 'confirmed' };
}

function citeDate(document: ReleaseDocument | undefined): ReleaseAnswer {
  if (!document) return { status: 'abstain', evidence: [] };
  return { status: 'confirmed', date: document.publishedAt, evidence: [document.id] };
}

function terms(text: string): Set<string> {
  // Keep version numbers and identifiers alongside words. No reference labels enter the sort.
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}]+)*/gu) ?? []);
}

function rules(task: ReleaseTask): ReleaseAnswer {
  const query = terms(task.question);
  const candidates = task.documents
    .filter((document) => document.publishedAt <= task.asOf && document.source === 'official')
    .filter((document) => !/(?:preview|кандидат|предварительн|\brc\b)/iu.test(document.title + ' ' + document.text))
    .map((document) => ({
      document,
      overlap: [...terms(document.title + ' ' + document.text)].filter((word) => query.has(word)).length,
    }))
    .filter((candidate) => candidate.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap || a.document.publishedAt.localeCompare(b.document.publishedAt));
  return citeDate(candidates[0]?.document);
}

export const releaseBaselines = {
  rules,
  latest: (task: ReleaseTask): ReleaseAnswer => citeDate(task.documents.at(-1)),
  empty: (_task: ReleaseTask): ReleaseAnswer => ({ status: 'abstain', evidence: [] }),
};

type Counters = { attempts: number; passed: number };
type Result = { task: ReleaseTask; outcome: ReleaseScore };

export function summarizeRelease(results: readonly Result[]) {
  const total = { attempts: 0, passed: 0 };
  const bySplit: Record<string, Counters> = {};
  const byProject: Record<string, Counters> = {};
  const byFamily: Record<string, Counters> = {};
  function increment(counters: Counters, pass: boolean) {
    counters.attempts++;
    if (pass) counters.passed++;
  }
  for (const { task, outcome } of results) {
    increment(total, outcome.pass);
    increment(bySplit[task.split] ??= { attempts: 0, passed: 0 }, outcome.pass);
    increment(byProject[task.project] ??= { attempts: 0, passed: 0 }, outcome.pass);
    increment(byFamily[task.family] ??= { attempts: 0, passed: 0 }, outcome.pass);
  }
  return { total, bySplit, byProject, byFamily };
}
