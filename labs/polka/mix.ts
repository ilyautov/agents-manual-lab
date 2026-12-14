/** Придуманные группы пилота, отдельно от восьми диалогов. */
export const groups = [
  { name: 'Обычная поддержка', easy: { n: 10, solved: 8 }, hard: { n: 40, solved: 16 } },
  { name: 'С подсказками', easy: { n: 40, solved: 28 }, hard: { n: 10, solved: 3 } },
];
export function matchedMix(easyShare = 0.5) {
  if (!(easyShare >= 0 && easyShare <= 1)) throw new RangeError('Доля вне диапазона');
  return groups.map(({ name, easy, hard }) => {
    const rateEasy = easy.solved / easy.n;
    const rateHard = hard.solved / hard.n;
    return {
      name,
      easy: rateEasy,
      hard: rateHard,
      observed: (easy.solved + hard.solved) / (easy.n + hard.n),
      adjusted: easyShare * rateEasy + (1 - easyShare) * rateHard,
    };
  });
}
if (import.meta.main) {
  const rows = matchedMix(process.argv[2] === undefined ? 0.5 : Number(process.argv[2]));
  const percent = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 2 });
  console.table(rows.map(({ name, easy, hard, observed, adjusted }) => ({
    name,
    easy: percent.format(easy),
    hard: percent.format(hard),
    observed: percent.format(observed),
    adjusted: percent.format(adjusted),
  })));
}
