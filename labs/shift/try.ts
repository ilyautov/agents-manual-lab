// Выдача для самостоятельной работы. Эталона и проверки здесь нет.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const moduleFor=(name:string)=>import(new URL('./student.ts?'+name,import.meta.url).href);
import type { Packet, Mode, Paper, Intent } from './contract.ts';

const [, , stage, path='input.json', checkpoint='handoff.json'] = process.argv;
const raw=readFileSync(path);
const fingerprint=createHash('sha256').update(raw).digest('hex');
const packet:Packet = JSON.parse(raw.toString());
if(!packet.cases.length) throw new Error('Пустая смена');
if (stage==='begin') {
  const programs={fixed:await moduleFor('fixed'),selective:await moduleFor('selective')};
  const runners=packet.cases.map(({task,papers})=>{
    function run(mode:Mode) {
      const {decide,dispatch}=programs[mode];
      const seen:Paper[]=[];
      for(;;){
        const step=decide(structuredClone(task),structuredClone(seen),mode);
        if(!('read' in step)) return {reads:seen.map(p=>p.id),claim:step,intent:dispatch(structuredClone(task),structuredClone(step))};
        const found=papers.find(p=>p.id===step.read);
        if(Object.keys(step).length!==1 || !found || seen.includes(found)) throw new Error('Невозможное чтение в карточке '+task.card);
        seen.push(found);
      }
    }
    return {card:task.card,run};
  });
  const selected=runners.map(r=>r.run('selective'));
  const results=runners.map((r,i)=>({card:r.card,selective:selected[i],fixed:r.run('fixed')}));
  writeFileSync(checkpoint,JSON.stringify({variant:packet.variant,fingerprint,results},null,2)+'\n',{flag:'wx'});
} else if(stage==='resume'){
  const {recover}=await moduleFor('resume');
  const prev=JSON.parse(readFileSync(checkpoint,'utf8'));
  if(prev.fingerprint!==fingerprint || prev.variant!==packet.variant || prev.results.length!==packet.cases.length) throw new Error('Проверьте вариант');
  console.log(JSON.stringify(packet.cases.map((c,i)=>{
    const row=prev.results[i];
    if(row.card!==c.task.card) throw new Error('Проверьте порядок');
    const intent:Intent|null=row.selective.intent;
    return {card:row.card,response:intent?recover(intent,c.after):null};
  }),null,2));
} else throw new Error('node try.ts begin|resume [input.json] [handoff.json]');
