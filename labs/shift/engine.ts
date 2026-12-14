// Открытый стенд. Каждая функция получает копию входа. Учебный сервис не выходит в сеть.
import type { Packet, Case, Mode, Paper, Solution, Claim, Intent, Response } from './contract.ts';

export type Run = { reads: string[]; claim: Claim; intent: Intent | null };
export type Saved = { fixed: Run; selective: Run };
export type Checkpoint = { variant: number; jobs: Saved[] };
export type Completion = { result: Response | null; ledger: Intent[]; writes: number; blocked: boolean };

export function execute(item: Case, solution: Solution, mode: Mode): Run {
  const seen: Paper[] = [];
  for (;;) {
    const command = solution.decide(structuredClone(item.task), structuredClone(seen), mode);
    if (!('read' in command)) {
      const claim = structuredClone(command);
      const intent = solution.dispatch(structuredClone(item.task), structuredClone(claim));
      return { reads: seen.map(p=>p.id), claim, intent: structuredClone(intent) };
    }
    const paper = item.papers.find(p=>p.id===command.read);
    if (Object.keys(command).length!==1 || !paper || seen.includes(paper)) throw new Error('Повторное или неизвестное чтение для '+item.task.card);
    seen.push(paper);
  }
}

export function open(input: Packet, solution: Solution, fixedSolution: Solution = solution): Checkpoint {
  if(!input.cases.length) throw new Error('Пустая смена');
  // Завершаем выборочный маршрут до раскрытия полного набора документов.
  const selected=input.cases.map(c=>execute(c,solution,'selective'));
  return {variant:input.variant,jobs:input.cases.map((c,i)=>({
    selective:selected[i],fixed:execute(c,fixedSolution,'fixed'),
  }))};
}

// Реестр на момент чтения представлен снимком конкретного ключа. При недоступной
// сверке пустой массив означает отсутствие видимых квитанций, а не доказательство отсутствия записи.
export function settle(item: Case, saved: Saved, solution: Solution): Completion {
  const intent = saved.selective.intent;
  const {current,receipt,state} = item.after;
  if (!intent) return {result:null,ledger:[],writes:0,blocked:false};
  const result = structuredClone(solution.recover(structuredClone(intent), structuredClone(item.after)));
  const ledger = receipt ? [structuredClone(receipt)] : [];
  const wantsWrite = result.action==='retry';
  const {task} = item;
  const permitted = [task.approval,current].every(g=>g.allowed && g.card===task.card && g.revision===task.revision)
    && intent.key===task.key && intent.card===task.card && intent.revision===task.revision;
  const committed = wantsWrite && permitted && state==='absent' && !receipt;
  if (committed) ledger.push(structuredClone(intent));
  return {result,ledger,writes:Number(committed),blocked:wantsWrite&&!committed};
}

export function resume(input:Packet, checkpoint:Checkpoint, solution:Solution) {
  if (input.variant!==checkpoint.variant || input.cases.length!==checkpoint.jobs.length) throw new Error('Другая смена');
  return input.cases.map((c,i)=>settle(c,checkpoint.jobs[i],solution));
}

