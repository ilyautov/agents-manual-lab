/** Два независимых учебных дня. Вся очередь доступна в начале смены. */
export const shifts = {
  quiet: { easy: 30, hard: 10 },
  peak: { easy: 40, hard: 12 },
};
export const terms = {
  minutes: 480, fixed: 4800, overtimeLimit: 80, overtimeRate: 15,
  perHint: 5, maintenance: 100, repeatMinutes: 20,
  ordinary: { easy: 8, hard: 20 }, assisted: { easy: 6, hard: 18 },
};

// Повторы добавляем только в опытной группе. Их полностью разбирает человек.
export function shift(day: keyof typeof shifts, hints: boolean, repeats = 0) {
  if (!Number.isInteger(repeats) || repeats < 0 || repeats > shifts[day].easy + shifts[day].hard ||
    (!hints && repeats)) throw new RangeError('Допустим один лишний повтор на проблему с подсказкой');
  const { easy, hard } = shifts[day];
  const duration = hints ? terms.assisted : terms.ordinary;
  const batch = (name: string, count: number, minutes: number) =>
    Array.from({ length: count }, (_, i) => ({ id: name + (i + 1), minutes }));
  const queue = [
    ...batch('E', easy, duration.easy),
    ...batch('H', hard, duration.hard),
    ...batch('R', repeats, terms.repeatMinutes),
  ];
  const load = queue.reduce((sum, task) => sum + task.minutes, 0);
  function pending(budget: number) {
    const result = [];
    for (const task of queue) {
      const spent = Math.min(budget, task.minutes);
      budget -= spent;
      if (spent < task.minutes) result.push({ id: task.id, minutes: task.minutes - spent });
    }
    return result;
  }
  const overtime = Math.min(Math.max(0, load - terms.minutes), terms.overtimeLimit);
  const tools = hints ? (easy + hard) * terms.perHint : 0;
  const support = hints ? terms.maintenance : 0;
  const paidExtra = overtime * terms.overtimeRate;
  return {
    day, hints, repeats, load, free: Math.max(0, terms.minutes - load), overtime,
    waiting: pending(terms.minutes), carry: pending(terms.minutes + overtime),
    tools, support, paidExtra, total: terms.fixed + paidExtra + tools + support,
  };
}

export function shiftNumbers() {
  const q = shift('quiet', false), h = shift('quiet', true);
  const p = shift('peak', false), a = shift('peak', true);
  const gain = p.total - a.total;
  const cost = h.total - q.total;
  function first(condition: (s: ReturnType<typeof shift>) => boolean) {
    for (let i = 0; i <= shifts.peak.easy + shifts.peak.hard; i++) {
      if (condition(shift('peak', true, i))) return i;
    }
    throw new Error('При заданной нагрузке граница не достигнута');
  }
  const breakEven = first((s) => s.total >= p.total);
  const both = first((s) => s.total + cost >= p.total);
  const stop = first((s) => s.carry.length > 0);
  const left = shift('peak', true, stop).carry;
  const summary = ({ load, free, waiting, overtime, total, tools, paidExtra }: ReturnType<typeof shift>) =>
    ({ load, free, waiting: waiting.length, overtime, total, tools, paidExtra });
  return {
    ...terms, ...shifts, q: summary(q), h: summary(h), p: summary(p), a: summary(a),
    gain, cost, net: gain - cost, savedQuiet: q.load - h.load, savedPeak: p.load - a.load,
    breakEven, both, stop, left: left.reduce((sum, job) => sum + job.minutes, 0),
  };
}

if (import.meta.main) {
  const repeats = Number(process.argv[2] ?? 0);
  const rows = [shift('quiet', false), shift('quiet', true), shift('peak', false), shift('peak', true, repeats)];
  console.table(rows.map(({ waiting, carry, ...row }) => ({ ...row, waiting: waiting.length, carry: carry.length })));
  for (const { day, hints, waiting, carry } of rows) {
    if (waiting.length) console.log({ day, hints, waiting, carry });
  }
  const [quiet, assisted, peak, trial] = rows;
  if (rows.some((r) => r.carry.length)) console.log('Остаток очереди. Назначьте дежурного, остановите расширение.');
  else console.log('Экономия за обе смены, ₽', quiet.total + peak.total - assisted.total - trial.total);
}
