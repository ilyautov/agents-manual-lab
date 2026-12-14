import { delivery } from './delivery.ts';
import { cases, type Task, type Result } from './challenge.ts';
export type Judge = (t: Task, r: Result) => boolean;
export { first, second } from './reference.ts';

export function evaluate(judge: Judge, family: string) {
  const inputs = family === 'тариф' ? cases : family === 'доставка' ? delivery : undefined;
  if (!inputs) throw new RangeError('Нет такого семейства');
  const rows = inputs.map(([label, task, result, expected]) => {
    const accepted = judge(structuredClone(task), structuredClone(result));
    if (typeof accepted !== 'boolean') throw new TypeError('Оценщик должен вернуть boolean');
    return { label, expected, accepted };
  });
  return {
    family,
    rows,
    wrongPass: rows.filter((r) => !r.expected && r.accepted).length,
    wrongFail: rows.filter((r) => r.expected && !r.accepted).length,
  };
}
if (import.meta.main) {
  const [mode = 'tariff', ...rest] = process.argv.slice(2);
  if (rest.length || !['tariff', 'inputs', 'delivery'].includes(mode)) {
    console.error('npm run polka:review -- tariff|inputs|delivery');
    process.exitCode = 2;
  } else if (mode === 'inputs') {
    console.log(JSON.stringify(delivery.map(([label, task, result]) => ({ label, task, result })), null, 2));
  } else {
    const { judge } = await import('./candidate.ts');
    const { rows, ...result } = evaluate(judge, mode === 'delivery' ? 'доставка' : 'тариф');
    console.log('candidate.ts', result);
    console.table(rows);
  }
}
