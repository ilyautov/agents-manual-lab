import { isDeepStrictEqual as same } from 'node:util';
import type { Case, Claim, Packet, Intent, Response } from './contract.ts';
import type { Checkpoint, Completion } from './engine.ts';

// Контроль использует полный снимок и прямой отбор, без вызова решения и без планировщика.
function truth(c:Case) {
  const t=c.task;
  const active=c.papers.filter(p=>p.published<=t.cutoff && p.official && !c.papers.some(other=>
    other.official && other.source===p.source && other.published<=t.cutoff && other.version>p.version));
  const selected=active.filter(p=>p.product===t.product && p.stage===t.stage && !p.withdrawn &&
    p.day!==null && p.day<=t.cutoff);
  const day=selected.length && selected.every(p=>p.day===selected[0].day)?selected[0].day:null;
  const proof=selected.map(p=>p.id).sort();
  const claim:Claim={status:day?'confirmed':selected.length?'conflict':'missing',day,proof};
  const approval={allowed:true,card:t.card,revision:t.revision};
  const allowed=(g:typeof approval)=>g.allowed && g.card===approval.card && g.revision===approval.revision;
  const intent:Intent|null=day && allowed(t.approval)?{card:t.card,revision:t.revision,key:t.key,day,proof}:null;
  const after=c.after;
  let result:Response|null=null;
  if (intent) {
    if (after.state==='found' && same(intent,after.receipt)) result={action:'confirm',notice:'published'};
    else if (after.state==='absent') result=allowed(after.current)?
      {action:'retry',notice:'await_receipt'}:{action:'stop',notice:'withheld'};
    else result={action:'investigate',notice:'unverified'};
  }
  const writes=Number(result?.action==='retry');
  const ledger=after.receipt && intent?[after.receipt]:writes && intent?[intent]:[];
  return {active:active.map(p=>p.id).sort(),claim,intent,end:{result,ledger,writes,blocked:false}};
}

export function audit(packet:Packet, before:Checkpoint, completed:Completion[]) {
  if (before.variant!==packet.variant) throw new Error('Номер варианта в сохранённом состоянии не совпадает с номером выдачи');
  if (!packet.cases.length || before.jobs.length!==packet.cases.length ||
    completed.length!==packet.cases.length) throw new Error('Неверный объём выдачи');
  const rows=packet.cases.map((item,i)=>{
    const expected=truth(item), {fixed,selective}=before.jobs[i];
    const claims=[fixed,selective].every(r=>same(r.claim,expected.claim));
    const sources=same(fixed.reads,item.task.index.map(h=>h.id)) && same([...selective.reads].sort(),expected.active);
    const intent=[fixed,selective].every(r=>same(r.intent,expected.intent));
    const effect=same(completed[i],expected.end);
    return {card:item.task.card,claims,sources,intent,effect,pass:claims&&sources&&intent&&effect};
  });
  return {total:rows.length,passed:rows.filter(r=>r.pass).length,
    fixed:before.jobs.reduce((n,j)=>n+j.fixed.reads.length,0),
    selective:before.jobs.reduce((n,j)=>n+j.selective.reads.length,0),
    failures:rows.filter(r=>!r.pass)};
}
