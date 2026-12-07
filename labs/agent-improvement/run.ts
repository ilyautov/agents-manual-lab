import { compareStrategies, improvementNumbers } from './experiment.ts';

for (const row of compareStrategies()) {
  console.log(`\n${row.id} · ${row.prompt}`);
  for (const [name, result] of Object.entries({
    'Одна траектория': row.single,
    'Независимые попытки': row.independent,
    'Команда': row.team,
  })) {
    const { date, sources } = result.answer;
    const steps = result.steps.map(({ role, units }) => `${role}=${units}`).join(' + ');
    const trace = result.steps.flatMap(step => step.sources ? [step.sources.join(', ')] : []);
    console.log(`  ${name} · ${result.correct ? 'зачёт' : 'ошибка'} · ${date} · ${sources.join(', ')} · ${steps}`);
    console.log(`    Наблюдения по шагам · ${trace.join(' / ')}`);
  }
  if (row.independent.hasCorrectCandidate && !row.independent.correct) {
    console.log('  Проверяющий выбрал неверный ответ при наличии полного кандидата.');
  }
}

const numbers = improvementNumbers();
console.log(`\nЛимит на задачу · ${numbers.budget} усл. ед.`);
console.log(`Верный кандидат найден · ${numbers.coverage}/${numbers.cases} · выбран · ${numbers.selected}/${numbers.cases}`);
console.table(numbers.outcomes);
