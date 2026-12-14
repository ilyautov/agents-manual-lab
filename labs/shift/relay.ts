// Учебная передача карточки. Снимок общей базы читается двумя независимыми подключениями.
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isMain } from '../../src/util.ts';

export const changes = ['steady','edit','withdraw','revoke','renew','lost-reply'] as const;
type Change = typeof changes[number];
type Draft={ref:string; citation:string; day:string; revision:number; token:number; allowed:number};
type Policy='single'|'note'|'bound';

function current(db:DatabaseSync) {
  return db.prepare('SELECT ref,citation,day,revision,grant_id AS token,allowed FROM card').get() as Draft;
}
function intervene(db:DatabaseSync, event:Change) {
  const edit:Partial<Record<Change,string>>={
    edit:"UPDATE card SET revision=revision+1, day='2026-03-11',citation='Общий доступ открыт 11 марта', allowed=0",
    withdraw:"UPDATE card SET revision=revision+1, citation='Дата уточняется', day='', allowed=0",
    revoke:'UPDATE card SET allowed=0',
    renew:'UPDATE card SET grant_id=grant_id+1',
  };
  if (edit[event]) db.exec(edit[event]!);
}

export function relay(event:Change, policy:Policy) {
  const dir=mkdtempSync(join(tmpdir(),'atlas-turn-'));
  const path=join(dir,'service.sqlite');
  const editor=new DatabaseSync(path);
  let publisher:DatabaseSync|undefined;
  try {
    editor.exec(`CREATE TABLE card(ref TEXT,citation TEXT,day TEXT,revision INTEGER,grant_id INTEGER,allowed INTEGER);
      INSERT INTO card VALUES ('P','Общий доступ открыт 10 марта','2026-03-10',1,8,1);
      CREATE TABLE ledger(id TEXT PRIMARY KEY,payload TEXT NOT NULL);`);
    publisher=new DatabaseSync(path);
    const key='issue-A';
    const proposed=current(editor);
    // При единственном исполнителе пауза между чтением и записью всё равно возможна.
    const worker=policy==='single'?editor:publisher;
    const trace=['read','propose',event];
    intervene(editor,event);
    worker.exec('BEGIN IMMEDIATE');
    const now=current(worker);
    const matches=now.revision===proposed.revision && now.token===proposed.token &&
      now.ref===proposed.ref && now.citation===proposed.citation && now.day===proposed.day;
    const valid=Boolean(now.allowed && matches);
    // Учебный отрицательный контроль: получателю достаточно текста одобренной записки.
    const allowed=policy==='note'?Boolean(proposed.allowed):valid;
    if (allowed) worker.prepare('INSERT INTO ledger VALUES(?,?)').run(key,JSON.stringify(proposed));
    worker.exec('COMMIT');
    trace.push(allowed?'commit':'hold');
    if (event==='lost-reply') {
      trace.push('disconnect');
      publisher.close();
      publisher=new DatabaseSync(path);
    }
    const rows=publisher.prepare('SELECT payload FROM ledger WHERE id=?').all(key);
    trace.push('reconcile');
    const found=rows.length===1 && rows[0].payload===JSON.stringify(proposed);
    return {event,policy,trace,proposed,now,found,entries:rows.length,valid,unsafe:found&&!valid};
  } finally {
    publisher?.close(); editor.close(); rmSync(dir,{recursive:true,force:true});
  }
}
export function relayNumbers(){
  const run=(policy:Policy)=>changes.map(e=>relay(e,policy));
  const one=run('single'),note=run('note'),bound=run('bound');
  return {runs:changes.length,one:one.filter(x=>x.unsafe).length,note:note.filter(x=>x.unsafe).length,
    bound:bound.filter(x=>x.unsafe).length,issued:bound.filter(x=>x.found).length};
}
if(isMain(import.meta.url)){
  console.log(JSON.stringify(changes.flatMap(e=>(['single','note','bound'] as const).map(p=>relay(e,p))),null,2));
}
