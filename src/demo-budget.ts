import { runUnderBudget, taskCost } from './budget.ts';
for (const n of [4, 8, 12, 20]) {
  const c = taskCost(n);
  console.log(`Шаги: ${String(n).padStart(2)}. ${c.input + c.output} токенов, ${c.cost.toFixed(4).replace('.', ',')} $`);
}
for (const tokens of [1e9, 60000, 60050]) {
  const run = runUnderBudget({ steps: 100, tokens, cost: 0.2, ms: 1e9 }, 30);
  console.log(`Лимиты 0,20 $ и ${tokens} токенов`, run);
}
