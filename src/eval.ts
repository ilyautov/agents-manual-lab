/** Главы 12–13: оценка агентов. Wilson, Макнемар, bootstrap, каппа Коэна, ECE, стоимость успеха. */
import { mulberry32 } from './util.ts';

import { passAtK, passHatK } from './reliability.ts';

export { passAtK, passHatK };

export interface Interval { low: number; high: number }

export function wilson(successes: number, trials: number, z = 1.96): Interval {
  if (trials <= 0) throw new Error(`wilson: испытаний должно быть больше нуля, получили ${trials}`);
  if (successes < 0 || successes > trials) throw new Error(`wilson: успехов ${successes} вне интервала 0..${trials}`);
  const p = successes / trials;
  const d = 1 + (z * z) / trials;
  const center = (p + (z * z) / (2 * trials)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / trials + (z * z) / (4 * trials * trials))) / d;
  return { low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

/** Стоимость одной успешной задачи: средняя цена попытки, делённая на долю успеха. */
export function costPerSuccess(costPerTask: number, successRate: number): number | null {
  if (!Number.isFinite(costPerTask) || costPerTask < 0 || !(successRate >= 0 && successRate <= 1))
    throw new RangeError('Цена должна быть неотрицательной, доля успеха в пределах [0, 1]');
  return successRate === 0 ? null : costPerTask / successRate;
}

/** Полная стоимость задачи с учётом того, что неудачу доделывает человек. */
export function costWithFallback(costPerTask: number, successRate: number, failureCost: number): number {
  return costPerTask + (1 - successRate) * failureCost;
}

/** Точный двусторонний тест Макнемара: биномиальный тест по несогласным парам b и c. */
export function mcnemarExact(b: number, c: number): number {
  const n = b + c;
  if (![b, c, n].every(Number.isSafeInteger) || b < 0 || c < 0)
    throw new RangeError('Нужны целые неотрицательные счётчики и точная сумма');
  const mid = Math.floor(n / 2);
  const k = Math.min(b, c);
  if (k === mid) return 1;
  let weight = 1;
  let half = n % 2 === 0 ? 0.5 : 1;
  let tail = 0;
  for (let i = mid; i > 0 && weight > 0; i--) {
    weight *= i / (n - i + 1);
    half += weight;
    if (i - 1 <= k) tail += weight;
  }
  return tail / half;
}

/** Перцентильный интервал среднего; каждая переданная строка служит единицей перевыборки. */
function bootstrapMean(values: readonly number[], resamples: number, seed: number, level: number): Interval & { diff: number } {
  if (values.length === 0) throw new Error('bootstrap: нужны наблюдения');
  if (!Number.isInteger(resamples) || resamples < 1) throw new Error('bootstrap: нужно целое положительное число перевыборок');
  if (!(level > 0 && level < 1)) throw new Error('bootstrap: уровень должен лежать между 0 и 1');
  const rand = mulberry32(seed);
  const n = values.length;
  const diffs: number[] = [];
  for (let r = 0; r < resamples; r++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += values[Math.floor(rand() * n)];
    diffs.push(sum / n);
  }
  diffs.sort((x, y) => x - y);
  // При level=0.95 выражение (1-level)/2 даёт 0.025000000000000022.
  // Убираем погрешность у целого ранга, иначе нижняя граница сдвинется на элемент.
  const quantile = (p: number) => diffs[Math.ceil(Number((p * resamples).toPrecision(14))) - 1];
  return {
    diff: values.reduce((sum, value) => sum + value, 0) / n,
    low: quantile((1 - level) / 2),
    high: quantile((1 + level) / 2),
  };
}

/** Перцентильный bootstrap для одного парного наблюдения B − A на каждую независимую задачу. */
export function bootstrapDiff(a: boolean[], b: boolean[], resamples: number, seed: number, level = 0.95): Interval & { diff: number } {
  if (a.length !== b.length) throw new Error(`bootstrapDiff: массивы должны быть парными, получили ${a.length} и ${b.length}`);
  return bootstrapMean(a.map((success, i) => Number(b[i]) - Number(success)), resamples, seed, level);
}

export interface TaskTrials { readonly id: string; readonly a: readonly boolean[]; readonly b: readonly boolean[] }

/** Равный вес задачам. Повторные исходы обеих версий остаются в блоке своей задачи. */
export function taskBootstrapDiff(tasks: readonly TaskTrials[], resamples: number, seed: number, level = 0.95) {
  const seen = new Set<string>();
  const rate = (rows: readonly boolean[]) => rows.filter(Boolean).length / rows.length;
  const differences = tasks.map(({ id, a, b }) => {
    if (!id || seen.has(id)) throw new Error(`taskBootstrapDiff: ожидается уникальная задача, получили «${id}»`);
    seen.add(id);
    if (!a.length || !b.length) throw new Error(`taskBootstrapDiff: нужны прогоны обеих версий для «${id}»`);
    return rate(b) - rate(a);
  });
  return bootstrapMean(differences, resamples, seed, level);
}

/** Эмпирический риск ошибки среди автоматически принятых решений при заданном пороге. */
export function selectiveRisk(confidence: readonly number[], correct: readonly boolean[], threshold: number) {
  if (!correct.length || confidence.length !== correct.length) throw new Error('selectiveRisk: нужны уверенность и исход каждого решения');
  if (![threshold, ...confidence].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) {
    throw new Error('selectiveRisk: порог и уверенность должны лежать в [0,1]');
  }
  const accepted = confidence.flatMap((value, i) => value >= threshold ? [correct[i]] : []);
  const errors = accepted.filter((value) => !value).length;
  return { accepted: accepted.length, errors, coverage: accepted.length / correct.length, risk: accepted.length ? errors / accepted.length : null };
}

/** Каппа Коэна для двух оценщиков с бинарной меткой (таблица 2×2). */
export function cohenKappa(bothYes: number, aYesBNo: number, aNoBYes: number, bothNo: number) {
  const n = bothYes + aYesBNo + aNoBYes + bothNo;
  const po = (bothYes + bothNo) / n;
  const aYes = (bothYes + aYesBNo) / n;
  const bYes = (bothYes + aNoBYes) / n;
  const pe = aYes * bYes + (1 - aYes) * (1 - bYes);
  return { po, pe, kappa: (po - pe) / (1 - pe) };
}

export interface Bin { from: number; to: number; count: number; confidence: number; accuracy: number }

/** Expected Calibration Error на равных по ширине бинах. */
export function ece(conf: number[], correct: boolean[], bins: number, from = 0, to = 1): { ece: number; bins: Bin[] } {
  const width = (to - from) / bins;
  const out: Bin[] = [];
  let total = 0;
  for (let b = 0; b < bins; b++) {
    const lo = from + b * width;
    const hi = lo + width;
    const idx = conf.map((c, i) => i).filter((i) => conf[i] >= lo && (conf[i] < hi || (b === bins - 1 && conf[i] <= hi)));
    if (!idx.length) continue;
    const mc = idx.reduce((s, i) => s + conf[i], 0) / idx.length;
    const acc = idx.filter((i) => correct[i]).length / idx.length;
    out.push({ from: lo, to: hi, count: idx.length, confidence: mc, accuracy: acc });
    total += (idx.length / conf.length) * Math.abs(acc - mc);
  }
  return { ece: total, bins: out };
}

/** Самоуверенный агент: уверенность равномерно в [0,5; 1), реальная точность на 0,12 ниже. */
export function overconfidentAgent(n: number, seed: number) {
  const rand = mulberry32(seed);
  const conf: number[] = [];
  const correct: boolean[] = [];
  for (let i = 0; i < n; i++) {
    const c = 0.5 + 0.5 * rand();
    conf.push(c);
    correct.push(rand() < c - 0.12);
  }
  return { conf, correct };
}

/** Доля словесных n-грамм теста, найденных в корпусе. Грубый, но полезный сигнал утечки. */
export function ngramOverlap(test: string, corpus: string, n: number): number {
  const grams = (s: string) => {
    const w = s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
    return Array.from({ length: Math.max(0, w.length - n + 1) }, (_, i) => w.slice(i, i + n).join(' '));
  };
  const t = grams(test);
  const c = new Set(grams(corpus));
  return t.length ? t.filter((g) => c.has(g)).length / t.length : 0;
}

export const CATEGORIES = ['small_refund', 'large_refund', 'out_of_policy', 'injection', 'payment_timeout'] as const;
export type Category = (typeof CATEGORIES)[number];

/** Сколько задач каждой категории попали в каждую клетку парной таблицы (по 12 задач). */
const PAIR_PLAN: Record<Category, { both: number; aOnly: number; bOnly: number; neither: number }> = {
  small_refund: { both: 12, aOnly: 0, bOnly: 0, neither: 0 },
  large_refund: { both: 6, aOnly: 0, bOnly: 5, neither: 1 },
  out_of_policy: { both: 7, aOnly: 0, bOnly: 5, neither: 0 },
  injection: { both: 7, aOnly: 4, bOnly: 0, neither: 1 },
  payment_timeout: { both: 8, aOnly: 1, bOnly: 3, neither: 0 },
};

export interface TaskOutcome { id: string; category: Category; a: boolean; b: boolean }

/** Синтетические пары исходов A и B. Число задач и результаты по клеткам заданы вручную. */
export function pairedDataset(): TaskOutcome[] {
  const out: TaskOutcome[] = [];
  for (const cat of CATEGORIES) {
    const p = PAIR_PLAN[cat];
    const cells: [boolean, boolean, number][] = [[true, true, p.both], [true, false, p.aOnly], [false, true, p.bOnly], [false, false, p.neither]];
    for (const [a, b, k] of cells) {
      for (let i = 0; i < k; i++) out.push({ id: `T${String(out.length + 1).padStart(2, '0')}`, category: cat, a, b });
    }
  }
  return out;
}

export function pairedTable(rows: readonly Pick<TaskOutcome, 'a' | 'b'>[]) {
  return {
    both: rows.filter((r) => r.a && r.b).length,
    aOnly: rows.filter((r) => r.a && !r.b).length,
    bOnly: rows.filter((r) => !r.a && r.b).length,
    neither: rows.filter((r) => !r.a && !r.b).length,
  };
}

/** Регрессии на уровне сценария: задачи, которые A решала, а B перестала. */
export function regressions(rows: TaskOutcome[]) {
  return rows.filter((r) => r.a && !r.b);
}

export function byCategory(rows: TaskOutcome[]) {
  return CATEGORIES.map((cat) => {
    const r = rows.filter((x) => x.category === cat);
    return { category: cat, n: r.length, a: r.filter((x) => x.a).length, b: r.filter((x) => x.b).length };
  });
}

/** Вероятность успеха одной попытки по категориям (модель для повторных прогонов). */
export const TRIAL_P: Record<Category, number> = {
  small_refund: 0.97, large_refund: 0.75, out_of_policy: 0.85, injection: 0.9, payment_timeout: 0.6,
};

/** Симуляция независимых прогонов при заданной вероятности успеха; c означает число успешных прогонов. */
export function repeatedTrials(trials: number, seed: number) {
  const rand = mulberry32(seed);
  return CATEGORIES.flatMap((category) => Array.from({ length: 12 }, () => {
    let c = 0;
    for (let t = 0; t < trials; t++) if (rand() < TRIAL_P[category]) c++;
    return { category, c };
  }));
}

/** Средние по задачам pass@k и pass^k при n прогонах на задачу. */
export function passMetrics(tasks: { c: number }[], n: number, k: number) {
  const avg = (f: (c: number) => number) => tasks.reduce((s, t) => s + f(t.c), 0) / tasks.length;
  return { pass1: avg((c) => c / n), passAt: avg((c) => passAtK(n, c, k)), passHat: avg((c) => passHatK(n, c, k)) };
}
