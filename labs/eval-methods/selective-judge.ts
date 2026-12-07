import { observedMtBench } from './mt-bench.ts';

export type Preference = 'a' | 'b' | 'tie' | null;
type Pair = { questionId: number; human: Preference; ordered: readonly Preference[] };

export function stablePreference(pair: Pair): Preference {
  const [first, swapped] = pair.ordered;
  return first === swapped ? first ?? null : null;
}

export function selectiveJudgeNumbers() {
  const qwen = observedMtBench('qwen').perQuestion;
  const gemma = observedMtBench('gemma').perQuestion;
  const gems = new Map(gemma.map((row) => [row.questionId, row]));
  const known = qwen.filter(({ human }) => human !== null);
  const summarize = (choose: (q: Pair, g: Pair) => Preference, calls: number) => {
    const decisions = known.map((q) => {
      const peer = gems.get(q.questionId);
      if (!peer || peer.human !== q.human) throw new Error('Несопоставимые голоса MT-Bench');
      const pick = choose(q, peer);
      return { decided: pick !== null, wrong: pick !== null && pick !== q.human };
    });
    return {
      callsPerQuestion: calls,
      accepted: decisions.filter(({ decided }) => decided).length,
      wrong: decisions.filter(({ wrong }) => wrong).length,
      deferred: decisions.filter(({ decided }) => !decided).length,
    };
  };
  return {
    known: known.length,
    qwenFirst: summarize((q) => q.ordered[0] ?? null, 1),
    qwenStable: summarize((q) => stablePreference(q), 2),
    gemmaFirst: summarize((_q, g) => g.ordered[0] ?? null, 1),
    gemmaStable: summarize((_q, g) => stablePreference(g), 2),
    consensus: summarize((q, g) => {
      const first = stablePreference(q);
      return first === stablePreference(g) ? first : null;
    }, 4),
  };
}

if (import.meta.main) console.log(JSON.stringify(selectiveJudgeNumbers(), null, 2));
