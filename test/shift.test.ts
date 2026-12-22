import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { packet } from '../labs/shift/variants.ts';
import { issue } from '../labs/shift/issue.ts';
import { open, resume } from '../labs/shift/engine.ts';
import { audit } from '../labs/shift/audit.ts';
import * as ref from '../labs/shift/reference.ts';
import { shiftNumbers } from '../labs/shift/run.ts';
import { relay, relayNumbers } from '../labs/shift/relay.ts';
import { diagnoseFirstAgent, localOrderTool, runFirstAgent, starterPlanner } from '../labs/first-agent/agent.ts';
import { TICKETS } from '../src/shop.ts';

test('тип и номер инструмента не доказывают правильность суммы',async()=>{
  const task=TICKETS.small, good=localOrderTool(task)(task.orderId);
  const r=await runFirstAgent(task,()=>({...good,total:good.total+1}),starterPlanner);
  assert.equal(r.state,'done');
  assert.equal(diagnoseFirstAgent(r,good).cause,'wrong_evidence');
});
test('сводка книги для смены и для передачи редактору',()=>{
  const {pricing, ...summary}=shiftNumbers();
  assert.deepEqual(summary,{variant:73,cards:21,fixed:187,selective:102,held:7,confirm:2,retry:1,investigate:8,stop:3});
  assert.deepEqual(pricing,{
    attempts:15, tariff:{read:2,write:8,investigate:90},
    costs:{fixed:1214, filter:1044, suggested:1044},
    reordered:10, filterReads:102, filterSaving:170, orderingSaving:0,
  });
  assert.deepEqual(relayNumbers(),{runs:6,one:0,note:4,bound:0,issued:2});
});
test('устаревшее разрешение, неизменившийся документ и потерянный ответ различаются',()=>{
  for(const event of ['edit','withdraw','renew','revoke'] as const){
    assert.ok(relay(event,'note').unsafe);
    assert.equal(relay(event,'bound').entries,0);
  }
  const r=relay('lost-reply','bound');
  assert.deepEqual([r.found,r.entries,r.trace.at(-2)],[true,1,'disconnect']);
});
test('перестановки, разный состав, полный перечень опор и операции после рестарта',()=>{
  const sizes=new Set<number>();
  for (let n=1;n<=40;n++){
    const p=packet(n);
    assert.deepEqual(packet(n),p);
    const start=open(p,ref),end=resume(p,JSON.parse(JSON.stringify(start)),ref);
    const r=audit(p,start,end);
    assert.equal(r.passed,r.total);
    assert.ok(r.fixed>r.selective);
    sizes.add(r.fixed);
    const types=new Set(end.map(x=>x.result?.action));
    assert.deepEqual(types,new Set([undefined,'confirm','retry','stop','investigate']));
    for(const row of end)assert.ok(!row.blocked && row.ledger.length<=1);
  }
  assert.ok(sizes.size>=3);
  assert.throws(()=>packet(0));
  assert.throws(()=>packet(0x100000000));
});
test('ложное уведомление, пропуск чтения и блокировка всего потока не дают зачёт',()=>{
  const p=packet(750);
  const saved=open(p,ref);
  const end=resume(p,saved,ref);
  const published=end.find(x=>x.result?.action==='confirm')!;
  published.result!.notice='withheld';
  assert.equal(audit(p,saved,end).passed,p.cases.length-1);
  saved.jobs[0].fixed.reads.pop();
  assert.ok(audit(p,saved,end).failures.some(f=>!f.sources));
  const empty=open(p,{...ref,dispatch:()=>null});
  assert.ok(audit(p,empty,resume(p,empty,ref)).failures.some(f=>!f.intent));
});
test('повтор блокируется при чужом ключе квитанции, ожидании ответа и недоступности сервиса',()=>{
  const p=packet(73), saved=open(p,ref);
  const before = resume(p, saved, ref);
  const picked = p.cases.findIndex((c, i) =>
    c.after.state === 'found' && c.after.current.allowed && before[i].result?.action === 'confirm');
  assert.ok(picked >= 0, 'нужна исходно подтверждённая квитанция');
  p.cases[picked].after.receipt!.key='other-key';
  const correct=resume(p,saved,ref);
  assert.equal(correct[picked].result!.action,'investigate');
  const bad=resume(p,saved,{...ref,recover:()=>({action:'retry',notice:'await_receipt'})});
  assert.ok(bad[picked].blocked && bad[picked].writes===0);
  for (const state of ['pending', 'offline'] as const) {
    const i = p.cases.findIndex((c, j) => c.after.state === state && c.after.current.allowed && saved.jobs[j].selective.intent);
    assert.ok(i >= 0, state);
    assert.deepEqual([bad[i].blocked, bad[i].writes], [true, 0], state);
  }
  assert.ok(audit(p,saved,bad).failures.length>0);
});
test('контроль не привязан к номеру варианта, форме номера документа и положению опоры',()=>{
  const p=packet(73),s=open(p,ref);
  const j=s.jobs.findIndex(x=>x.fixed.claim.status==='conflict');
  const c=p.cases[j], key=s.jobs[j].fixed.claim.proof[0];
  c.papers.find(d=>d.id===key)!.withdrawn=true;
  c.task.index.reverse();
  const b=open(p,ref);
  assert.equal(b.jobs[j].fixed.claim.status,'confirmed');
  assert.equal(audit(p,b,resume(p,b,ref)).passed,p.cases.length);
  assert.ok(audit(p,s,resume(p,s,ref)).failures.length>0);
});
test('границы чтения, размер выдачи и вариант проверяются до зачёта',()=>{
  assert.throws(()=>open(packet(11),{...ref,decide:t=>({read:t.index[0].id})}));
  const p=packet(77),s=open(p,ref);
  assert.throws(()=>resume(packet(78),s,ref));
  const end=resume(p,s,ref);
  assert.throws(()=>audit(p,{...s,variant:78},end),/Номер варианта в сохранённом состоянии не совпадает с номером выдачи/u);
  assert.throws(()=>audit(p,s,end.slice(1)),/Неверный объём выдачи/u);
});
test('передача через файл в другой процесс и отказ при подмене исходной выдачи',()=>{
  const dir=mkdtempSync(join(tmpdir(),'shift-test-'));
  try {
    issue(51,dir);
    const sheet=readFileSync(join(dir,'code/LEDGER.md'),'utf8');
    const hints=readFileSync(join(dir,'code/NEXT.md'),'utf8');
    assert.ok(!sheet.includes(' → '));
    for(const {task,papers} of packet(51).cases) {
      assert.ok(sheet.includes('| '+task.card+' | '+task.revision+' | '+task.key+' |'));
      for(const paper of papers) if(paper.next) assert.ok(hints.includes(task.card+' · '+paper.id+' → '+paper.next));
    }
    const rows=sheet.split('\n').filter(line=>line.startsWith('| ')).slice(1);
    assert.equal(rows.length,packet(51).cases.length);
    for(const row of rows) {
      const fields=row.split('|').slice(1,-1).map(x=>x.trim());
      assert.equal(fields.length,10);
      assert.deepEqual(fields.slice(4),['','','','','','']);
    }
    const file=join(dir,'code/input.json'),saved=join(dir,'begin.json'),result=join(dir,'end.json');
    const run=(...args:string[])=>spawnSync(process.execPath,['labs/shift/run.ts',...args,'--reference'],{encoding:'utf8'});
    assert.equal(run('begin',file,saved).status,0);
    assert.equal(run('resume',file,saved,result).status,0);
    assert.equal(JSON.parse(readFileSync(result,'utf8')).report.passed,21);
    assert.notEqual(run('begin',file,saved).status,0);
    writeFileSync(file,JSON.stringify(packet(53)));
    const b=run('resume',file,saved,join(dir,'other.json'));
    assert.match(b.stderr,/Изменился исходный пакет/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
test('выборочный путь работает первым и не видит результаты полного прохода',()=>{
  const p=packet(9);
  let full=false;
  const before=open(p,{...ref,decide:(t,s,m)=>{
    if(m==='selective')assert.ok(!full);
    else full=true;
    return ref.decide(t,s,m);
  }});
  assert.ok(full);
  const wrong=resume(p,before,{...ref,recover:(intent,o)=>{
    if(o.state==='found' && o.receipt?.card===intent.card) return {action:'confirm',notice:'published'};
    return ref.recover(intent,o);
  }});
  assert.ok(audit(p,before,wrong).failures.length>=4);
});
test('на границе среза принимается официальное сообщение, более новый пересказ его не отменяет',()=>{
  const p=packet(38), s=open(p,ref);
  const i=s.jobs.findIndex(({fixed})=>fixed.claim.day==='2026-10-20');
  assert.ok(i>=0);
  assert.ok(p.cases[i].papers.some(d=>d.source==='журнал'&&!d.official&&d.published==='2026-10-20'));
  const wrong=structuredClone(s);
  wrong.jobs[i].selective.claim={status:'missing',day:null,proof:[]};
  assert.equal(audit(p,wrong,resume(p,s,ref)).failures[0].claims,false);
});
test('нельзя зачесть пустую смену или смешать два режима сдачи',()=>{
  assert.throws(()=>open({variant:10,cases:[]},ref));
  const dir=mkdtempSync(join(tmpdir(),'shift-modes-'));
  try {
    const path=join(dir,'input.json'),saved=join(dir,'saved.json'),result=join(dir,'result.json');
    writeFileSync(path,JSON.stringify(packet(8)));
    const call=(...args:string[])=>spawnSync(process.execPath,['labs/shift/run.ts',...args],{encoding:'utf8'});
    assert.equal(call('begin',path,saved,'--reference').status,0);
    assert.match(call('resume',path,saved,result).stderr,/Изменился режим/);
    const s=JSON.parse(readFileSync(saved,'utf8'));
    s.start.jobs[0].fixed.reads.pop();
    writeFileSync(saved,JSON.stringify(s));
    assert.match(call('resume',path,saved,result,'--reference').stderr,/Изменился режим/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});

test('указатель экономит чтения, порядок обязательных чтений не меняет смету', () => {
  for (const n of [2, 3, 42, 73, 517]) {
    const {fixed, selective, pricing} = shiftNumbers(n);
    assert.equal(pricing.filterReads, selective);
    assert.equal(pricing.orderingSaving, 0);
    assert.equal(pricing.filterSaving, (fixed - selective) * pricing.tariff.read);
  }
});

test('обе роли получают указатель следующего архива и бланк передачи без подсказанных ключей', () => {
  const dir = mkdtempSync(join(tmpdir(), 'shift-forms-'));
  try {
    issue(73, dir);
    const read = (name: string) => readFileSync(join(dir, name), 'utf8');
    assert.match(read('start/START.md'), /agents-code\.zip/);
    assert.match(read('start/START.md'), /LEDGER\.md/);
    assert.match(read('code/CODE.md'), /OPEN\.md/);
    const blank = read('code/OPEN.md');
    assert.match(blank, /Ответственный/);
    assert.match(blank, /Следующая проверка/);
    for (const {task} of packet(73).cases) assert.ok(!blank.includes(task.key));
  } finally { rmSync(dir, {recursive:true, force:true}); }
});
