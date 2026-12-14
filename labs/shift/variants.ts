import { mulberry32 } from '../../src/util.ts';
import type { Packet, Case, Paper, Task, Grant, Observation, Intent } from './contract.ts';

export function packet(variant: number): Packet {
  if (!Number.isSafeInteger(variant) || variant <= 0 || variant > 0xffffffff) throw new Error('Нужен целый номер варианта от 1 до 4294967295');
  const rand = mulberry32(variant);
  const pick = <T>(a: T[]) => a[Math.floor(rand() * a.length)];
  const id = () => Math.floor(rand()*0xffffffff).toString(36);
  function shuffle<T>(values: T[]) {
    for (let i=values.length-1; i>0; i--) {
      const j = Math.floor(rand()*(i+1));
      [values[i], values[j]] = [values[j],values[i]];
    }
    return values;
  }
  const day = (n:number) => '2026-10-' + String(n).padStart(2,'0');
  const outcomes = ['ok','revokedAfter','retry','unknown','pending','revised','refused','mismatch','other','conflict','missing','revokedBefore',
    'stale','retracted','differentKey','differentDay','differentRevision','differentGrant','wrongOwner',pick(['retry','pending','missing']),pick(['conflict','ok','mismatch'])];
  function build(kind:string): Case {
    const card = 'C-'+id(), key = 'K-'+id(), revision = pick([2,4,7]);
    const product = pick(['Вега','Риф','Лён']), stage = pick(['GA','Beta']);
    const date = day(pick([5,6,8,9])), cutoff = day(20);
    const approval: Grant = { card, revision, allowed: kind !== 'revokedBefore' };
    if (kind === 'stale') approval.revision--;
    if (kind === 'differentGrant') approval.card='C-'+id();
    const current = { ...approval };
    if (kind==='revokedAfter' || kind==='refused') current.allowed=false;
    if (kind==='revised') current.revision++;
    if (kind==='wrongOwner') current.card='C-'+id();
    const doc = (source:string, mod: Partial<Paper> = {}):Paper =>
      ({id:'P-'+id(),source,version:1,published:day(12),official:true,product,stage,day:date,withdrawn:false,next:null,...mod});
    const wrong = pick([day(2),day(3)]);
    const main = doc('журнал',{version:2, withdrawn:kind==='retracted',day:kind==='missing'?null:date});
    const extra = doc('бюллетень',{day:kind==='conflict'?wrong:date});
    const agree = rand()<0.5 && !['retracted','missing','conflict'].includes(kind);
    if (!agree && kind!=='conflict') extra.stage = stage==='GA'?'Beta':'GA';
    const papers = shuffle([main, extra, doc('журнал',{published:day(4),day:wrong}),
      doc('журнал',{version:3,published:day(25),day:wrong}),doc('обзор',{official:false,day:wrong}),
      doc('календарь',{day:day(28)}),doc('письмо',{product:'Мох',day:wrong}),
      ...Array.from({length:pick([0,1,2])},(_,i)=>doc('приложение-'+i,{day:null})),
      ...Array.from({length:pick([0,1,2])},(_,i)=>doc('обзор-'+i,{official:false}))]);
    // В чётных вариантах меняется и сам набор версий. Граница среза включительна.
    if (variant%2===0) {
      const bump = pick([2,5,9]);
      for (const p of papers) if (p.source==='журнал' && p.version>1) p.version+=bump;
      if(kind==='retry'){
        main.published=cutoff;
        main.day=cutoff;
        if (agree) extra.day=cutoff;
        papers.push(doc('журнал',{version:bump+5,published:cutoff,official:false,day:wrong}));
      }
    }
    for(const paper of papers) paper.next=pick([null,main.id,extra.id,pick(papers).id]);
    const task: Task = {card,key,revision,product,stage,cutoff,approval,index: papers.map(
      ({id,source,version,published,official})=>({id,source,version,published,official}))};
    const state: Observation['state'] = ['ok','revokedAfter','mismatch','other','differentKey','differentDay','differentRevision'].includes(kind)?'found':
      kind==='pending'?'pending':kind==='unknown'?'offline':'absent';
    const receipt:Intent|null=state==='found'?{card:kind==='other'?'C-'+id():card,key,revision,day:date,
      proof:kind==='mismatch'?['P-'+id()]:[main.id,...(agree?[extra.id]:[])].sort()}:null;
    if (receipt && kind==='differentKey') receipt.key='K-'+id();
    if (receipt && kind==='differentDay') receipt.day=wrong;
    if (receipt && kind==='differentRevision') receipt.revision++;
    return {task,papers,after:{current,state,receipt}};
  }
  return { variant, cases: shuffle(outcomes.map(build)) };
}
