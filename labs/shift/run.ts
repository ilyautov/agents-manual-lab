import { readFileSync, writeFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import { isMain } from '../../src/util.ts';
import { packet } from './variants.ts';
import { open, resume, type Checkpoint } from './engine.ts';
import { audit } from './audit.ts';
import * as reference from './reference.ts';
import type { Packet } from './contract.ts';

export function shiftNumbers(variant = 73) {
  const p=packet(variant);
  const start=open(p,reference);
  const end=resume(p,JSON.parse(JSON.stringify(start)),reference);
  const check=audit(p,start,end);
  if (check.passed!==check.total) throw new Error('Контроль смены не прошёл');
  // Тот же указатель без предложений. Для сравнения сохраняем контракт и поток.
  const plain=structuredClone(p);
  for (const item of plain.cases) for (const paper of item.papers) paper.next=null;
  const baseline=open(plain,reference);
  const after=resume(plain,baseline,reference);
  const control=audit(plain,baseline,after);
  if (control.passed!==check.total || !isDeepStrictEqual(end,after))
    throw new Error('После отключения подсказок изменился результат смены');
  const reordered=start.jobs.filter((job,i)=>
    !isDeepStrictEqual(job.selective.reads, baseline.jobs[i].selective.reads)).length;
  const actions=end.map(e=>e.result?.action);
  const attempts=actions.filter(Boolean).length+actions.filter(x=>x==='retry').length;
  const investigations=actions.filter(x=>x==='investigate').length;
  const tariff={read:2,write:8,investigate:90};
  const total=(reads:number)=>reads*tariff.read+attempts*tariff.write+investigations*tariff.investigate;
  const costs={fixed:total(check.fixed), filter:total(control.selective), suggested:total(check.selective)};
  return {variant:p.variant,cards:check.total,fixed:check.fixed,selective:check.selective,
    held:actions.filter(x=>!x).length,confirm:actions.filter(x=>x==='confirm').length,
    retry:actions.filter(x=>x==='retry').length,investigate:actions.filter(x=>x==='investigate').length,
    stop:actions.filter(x=>x==='stop').length,
    pricing:{attempts,tariff,costs,reordered,filterReads:control.selective,
      filterSaving:costs.fixed-costs.filter,orderingSaving:costs.filter-costs.suggested}};
}

const hash=(s:Checkpoint)=>createHash('sha256').update(JSON.stringify(s)).digest('hex');

if (isMain(import.meta.url)) {
  const args=process.argv.slice(2);
  const useReference=args.at(-1)==='--reference';
  if (useReference) args.pop();
  const [op,source,state,out]=args;
  const save=(file:string,obj:unknown)=>writeFileSync(file,JSON.stringify(obj,null,2)+'\n',{flag:'wx'});
  if (op==='issue' && args.length===3) {
    save(state,packet(Number(source)));
  } else if ((op==='begin'&&args.length===3)||(op==='resume'&&args.length===4)) {
    const solution=useReference?reference:await import("./student.ts");
    const raw=readFileSync(source);
    const input:Packet=JSON.parse(raw.toString());
    const fingerprint=createHash('sha256').update(raw).digest('hex');
    const file=new URL(useReference?'./reference.ts':'./student.ts',import.meta.url);
    const version=createHash('sha256').update(readFileSync(file)).digest('hex');
    if (op==='begin') {
      const fixed=useReference?reference:await import(new URL('./student.ts?fixed',import.meta.url).href);
      const start=open(input,solution,fixed);
      save(state,{fingerprint,version,useReference,start,checksum:hash(start)});
      console.log('Сохранено заданий',start.jobs.length);
    } else {
      const stored:{fingerprint:string;version:string;useReference:boolean;start:Checkpoint;checksum:string}=JSON.parse(readFileSync(state,'utf8'));
      if (stored.fingerprint!==fingerprint) throw new Error('Изменился исходный пакет');
      if(stored.version!==version || stored.useReference!==useReference || stored.checksum!==hash(stored.start))
        throw new Error('Изменился режим, файл решения или журнал. Повторите оба запуска.');
      const end=resume(input,stored.start,solution);
      const report=audit(input,stored.start,end);
      save(out,{end,report});
      console.log(report);
      if (report.passed!==report.total) process.exitCode=1;
    }
  } else if (op==='summary' && args.length===1) console.log(shiftNumbers());
  else throw new Error('shift issue N input.json | begin input.json saved.json | resume input.json saved.json result.json | summary');
}
