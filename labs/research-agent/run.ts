import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CORPUS, CORPUS_REVISION, DISPUTED_SOURCE, FEATURE, PHASES, PRODUCT, RELEASE_SOURCE } from './corpus.ts';
import type { Collection, Phase, Source } from './corpus.ts';

type Scenario = 'complete' | 'archive-only' | 'disputed';
type Citation = { document: string; revision: string; url: string; quote: string };
type Evidence = Citation & { date: string; phase: Phase; authorized: boolean };
type Finding = { phase: Phase; citations: Citation[] } & (
  | { status: 'confirmed'; date: string }
  | { status: 'unknown'; reason: 'insufficient-evidence' | 'conflicting-evidence' }
);
type SearchResult = Pick<Source, 'document' | 'revision' | 'product'>;
type Event = (
  | { action: 'search'; collection: Collection; candidates: SearchResult[] }
  | { action: 'read'; document: string; revision: string }
);

const SEARCH_ORDER: readonly Collection[] = ['release-notes', 'news', 'trade-press'];
const SOURCE_FOR_PHASE: Record<Phase, Collection> = {
  announcement: 'news', beta: 'release-notes', ga: 'release-notes',
};

function findingsFrom(evidence: Evidence[], checked: ReadonlySet<Collection>): Finding[] {
  return PHASES.map(phase => {
    const relevant = evidence.filter(item => item.phase === phase);
    const primary = relevant.filter(item => item.authorized);
    const dates = new Set(primary.map(item => item.date));
    const citations = (dates.size > 0 ? primary : relevant).map(({ document, revision, url, quote }) =>
      ({ document, revision, url, quote }));
    if (dates.size === 1 && checked.has(SOURCE_FOR_PHASE[phase])) {
      return { phase, status: 'confirmed', date: primary[0].date, citations };
    }
    return {
      phase, status: 'unknown', citations,
      reason: dates.size > 1 ? 'conflicting-evidence' : 'insufficient-evidence',
    };
  });
}

export function runResearch(scenario: Scenario, maxCalls = 12) {
  if (!Number.isSafeInteger(maxCalls) || maxCalls < 0) throw new RangeError('Invalid call budget');

  const corpus = scenario === 'disputed' ? [...CORPUS, DISPUTED_SOURCE]
    : CORPUS.filter(source => scenario === 'complete' || source !== RELEASE_SOURCE);
  const trace: Event[] = [];
  const evidence: Evidence[] = [];
  const checked = new Set<Collection>();

  search: for (const collection of SEARCH_ORDER) {
    if (trace.length === maxCalls) break;
    const candidates = corpus.filter(source => source.collection === collection);
    trace.push({
      action: 'search', collection,
      candidates: candidates.map(({ document, revision, product }) => ({ document, revision, product })),
    });

    for (const source of candidates.filter(candidate => candidate.product === PRODUCT)) {
      if (trace.length === maxCalls) break search;
      const { document, revision } = source;
      trace.push({ action: 'read', document, revision });
      for (const { anchor, quote, claim } of source.passages) {
        if (claim?.feature !== FEATURE) continue;
        evidence.push({
          document, revision, url: `${source.url}#${anchor}`, quote, phase: claim.phase,
          date: claim.date, authorized: SOURCE_FOR_PHASE[claim.phase] === source.collection,
        });
      }
    }
    checked.add(collection);
    if (findingsFrom(evidence, checked).every(finding => finding.status === 'confirmed')) break;
  }

  const findings = findingsFrom(evidence, checked);
  const stop = findings.every(finding => finding.status === 'confirmed') ? 'confirmed'
    : checked.size === SEARCH_ORDER.length ? 'search-exhausted' : 'budget-exhausted';
  return { corpusRevision: CORPUS_REVISION, scenario, product: PRODUCT, feature: FEATURE, trace, findings, stop };
}

export function researchNumbers() {
  const complete = runResearch('complete');
  const archive = runResearch('archive-only');
  return {
    completeCalls: complete.trace.length,
    archiveCalls: archive.trace.length,
    confirmedClaims: complete.findings.filter(finding => finding.status === 'confirmed').length,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify({
    complete: runResearch('complete'),
    archive: runResearch('archive-only'),
    disputed: runResearch('disputed'),
  }, null, 2));
}
