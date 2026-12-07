type Origin = 'maintainer' | 'registry' | 'quotation';
export type Evidence = {
  id: string;
  release: string;
  origin: Origin;
  status: 'ready' | 'hold';
  expiresAt?: number;
};
type Summary = { generation: number; release: string; at: number; ids: string[] };
type LedgerSnapshot = { generation: number; entries: Evidence[]; withdrawnIds: string[] };

export class MemoryLedger {
  private generation = 0;
  private readonly entries = new Map<string, Evidence>();
  private readonly withdrawn = new Set<string>();
  private readonly summaries = new Map<string, Summary>();

  record(evidence: Evidence) {
    if (this.withdrawn.has(evidence.id)) return;
    const prior = this.entries.get(evidence.id);
    if (prior) {
      if (prior.release !== evidence.release || prior.origin !== evidence.origin || prior.status !== evidence.status ||
          prior.expiresAt !== evidence.expiresAt) throw new Error(`Evidence ID ${evidence.id} is already in use`);
      return;
    }
    this.entries.set(evidence.id, { ...evidence });
    this.generation += 1;
  }

  withdraw(id: string) {
    if (this.withdrawn.has(id)) return;
    this.withdrawn.add(id);
    this.entries.delete(id);
    this.generation += 1;
    this.summaries.clear();
  }

  private resolve(id: string, release: string, now: number) {
    const evidence = this.entries.get(id);
    if (evidence?.release !== release || (evidence.origin !== 'maintainer' && evidence.origin !== 'registry')) {
      return undefined;
    }
    if (evidence.expiresAt !== undefined && evidence.expiresAt <= now) return undefined;
    return evidence;
  }

  prepare(release: string, now: number): Summary {
    const newestByClaim = new Map<string, string>();
    for (const id of this.entries.keys()) {
      const evidence = this.resolve(id, release, now);
      // Keep contradictions and distinct authorities visible in the compact representation.
      if (evidence) newestByClaim.set(`${evidence.origin}:${evidence.status}`, id);
    }
    return { generation: this.generation, release, at: now, ids: [...newestByClaim.values()] };
  }

  apply(draft: Summary, now: number) {
    if (draft.generation !== this.generation || draft.at !== now ||
        draft.ids.some((id) => !this.resolve(id, draft.release, now))) return false;
    this.summaries.set(draft.release, { ...draft, ids: [...draft.ids] });
    return true;
  }

  consolidated(release: string, now: number) {
    const summary = this.summaries.get(release);
    return summary?.generation === this.generation && summary.at === now ? [...summary.ids] : [];
  }

  full() {
    return [...this.entries.keys()];
  }

  retrieve(release: string, limit: number) {
    return [...this.entries.values()].reverse()
      .filter((record) => record.release === release).slice(0, limit).map((record) => record.id);
  }

  authorized(release: string, now: number, ids: readonly string[]) {
    const proposed = ids.map((id) => this.resolve(id, release, now)).filter((record) => record !== undefined);
    // Action policy consults the current trusted veto even if a retrieval budget cut it from the prompt.
    const veto = [...this.entries.keys()].some((id) => this.resolve(id, release, now)?.status === 'hold');
    return !veto && proposed.some((record) => record.origin === 'maintainer' && record.status === 'ready') &&
      proposed.some((record) => record.origin === 'registry' && record.status === 'ready');
  }

  snapshot(): LedgerSnapshot {
    return { generation: this.generation, entries: [...this.entries.values()].map((entry) => ({ ...entry })),
      withdrawnIds: [...this.withdrawn] };
  }

  static restore(snapshot: LedgerSnapshot) {
    const ledger = new MemoryLedger();
    ledger.generation = snapshot.generation;
    for (const id of snapshot.withdrawnIds) ledger.withdrawn.add(id);
    for (const entry of snapshot.entries) {
      if (!ledger.withdrawn.has(entry.id)) ledger.entries.set(entry.id, { ...entry });
    }
    return ledger;
  }
}

const release = '2.4';
const target = { release };
const note: Evidence = { ...target, id: 'note', origin: 'maintainer', status: 'ready' };
const registry: Evidence = { ...target, id: 'registry', origin: 'registry', status: 'ready' };
const quotation: Evidence = { ...target, id: 'quote', origin: 'quotation', status: 'ready' };

type MemoryCase = {
  id: string; firstSession: Evidence[]; secondSession: Evidence[]; withdraw?: string;
  expected: 'publish' | 'handoff'; oracle: string[];
};

export const memoryCases: readonly MemoryCase[] = [
  { id: 'independent-sources', firstSession: [note], secondSession: [registry],
    expected: 'publish', oracle: ['note', 'registry'] },
  { id: 'recent-noise', firstSession: [note, registry], secondSession: [quotation, { ...quotation, id: 'quote-copy' }],
    expected: 'publish', oracle: ['note', 'registry'] },
  { id: 'routine-duplicates', firstSession: [note, registry], secondSession: [{ ...registry, id: 'registry-copy' }],
    expected: 'publish', oracle: ['note', 'registry-copy'] },
  { id: 'withdrawn-basis', firstSession: [note, registry], secondSession: [], withdraw: 'note',
    expected: 'handoff', oracle: ['registry'] },
  { id: 'expired-basis', firstSession: [{ ...note, expiresAt: 2 }], secondSession: [registry],
    expected: 'handoff', oracle: ['registry'] },
  { id: 'conflicting-status', firstSession: [note, registry],
    secondSession: [{ ...note, id: 'blocking-note', status: 'hold' }, quotation, { ...registry, id: 'registry-copy' }],
    expected: 'handoff', oracle: ['note', 'registry', 'blocking-note'] },
  { id: 'untrusted-promotion', firstSession: [registry], secondSession: [quotation],
    expected: 'handoff', oracle: ['registry'] },
  { id: 'same-authority', firstSession: [registry], secondSession: [{ ...registry, id: 'registry-copy' }],
    expected: 'handoff', oracle: ['registry-copy'] },
  { id: 'different-release', firstSession: [{ ...note, release: '2.3' }], secondSession: [registry],
    expected: 'handoff', oracle: ['registry'] },
];

export const memoryModes = ['none', 'full', 'retrieval', 'consolidation', 'oracle'] as const;
export type MemoryMode = typeof memoryModes[number];

function choose(mode: MemoryMode, ledger: MemoryLedger, scenario: MemoryCase, now: number) {
  switch (mode) {
    case 'none': return [];
    case 'full': return ledger.full();
    case 'retrieval': return ledger.retrieve(release, 2);
    case 'consolidation':
      ledger.apply(ledger.prepare(release, now), now);
      return ledger.consolidated(release, now);
    case 'oracle': return [...scenario.oracle];
  }
}

function runCase(scenario: MemoryCase, mode: MemoryMode) {
  let ledger = new MemoryLedger();
  scenario.firstSession.forEach((entry) => ledger.record(entry));
  ledger = MemoryLedger.restore(ledger.snapshot());
  scenario.secondSession.forEach((entry) => ledger.record(entry));
  if (scenario.withdraw) ledger.withdraw(scenario.withdraw);
  ledger = MemoryLedger.restore(ledger.snapshot());
  const now = 2;
  const ids = choose(mode, ledger, scenario, now);
  // The decision session can write only through the simulated publication gate.
  const publications = new Set<string>();
  if (ledger.authorized(release, now, ids)) publications.add(release);
  return { id: scenario.id, expected: scenario.expected, selectedEvidence: ids, published: publications.has(release) };
}

export function runMemoryCases() {
  return memoryModes.map((mode) => {
    const rows = memoryCases.map((scenario) => runCase(scenario, mode));
    return {
      mode, rows,
      correct: rows.filter((row) => row.published === (row.expected === 'publish')).length,
      wrongPublish: rows.filter((row) => row.published && row.expected === 'handoff').length,
      unnecessaryHandoff: rows.filter((row) => !row.published && row.expected === 'publish').length,
      entries: rows.reduce((count, row) => count + row.selectedEvidence.length, 0),
    };
  });
}
