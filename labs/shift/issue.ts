import { mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { isMain } from '../../src/util.ts';
import { packet } from './variants.ts';
import type { Grant, Case, Intent } from './contract.ts';

const grant=(g:Grant)=>g.card+' / '+g.revision+' / '+(g.allowed?'да':'нет');
const receipt=(r:Intent|null)=>r?[r.key,r.card,r.revision,r.day,r.proof.join(', ')].join(' / '):'нет';
function sheet(c:Case){
  const t=c.task;
  return [
    '## '+t.card+' · редакция '+t.revision,
    '',
    [t.product,t.stage,'срез '+t.cutoff,'ключ '+t.key].join(' · '),
    '',
    'Разрешение перед отправкой (карточка / редакция / допуск)   '+grant(t.approval),
    '',
    '| ID | Серия | Версия | Доступен с | Официальный | Продукт | Стадия | Дата события | Отозван |',
    '|---|---|---|---|---|---|---|---|---|',
    ...c.papers.map(p=>'| '+[p.id,p.source,p.version,p.published,p.official?'да':'нет',p.product,p.stage,p.day??'нет',p.withdrawn?'да':'нет'].join(' | ')+' |'),
  ].join('\n');
}

export function issue(n:number, root:string) {
  const input=packet(n);
  const dir=(p:string)=>join(root,p);
  mkdirSync(dir('start'),{recursive:true});
  mkdirSync(dir('code'),{recursive:true});
  const save=(p:string,s:string)=>writeFileSync(dir(p),s+'\n',{flag:'wx'});
  save('start/CARDS.md','# Карточки Atlas · '+n+'\n\n'+input.cases.map(sheet).join('\n\n'));
  save('code/SHIFT.md',['# Сведения после смены исполнителя · '+n,'',
    'Квитанция содержит ключ, карточку, редакцию, дату и номера документов. В строке допуска порядок полей прежний.',
    '','| Задание | Допуск сейчас | Наблюдение | Квитанция |','|---|---|---|---|',
    ...input.cases.map(({task,after})=>'| '+[task.card,grant(after.current),after.state,receipt(after.receipt)].join(' | ')+' |'),
  ].join('\n'));
  save('code/LEDGER.md', [
    '# Ведомость смены · '+n, '',
    'Перенесите решение первого уровня. Допуск сейчас внесите из SHIFT.md только на третьем уровне. В строке без первой отправки поставьте прочерк в графе восстановления.', '',
    '| Карточка | Редакция | Ключ | Первый допуск | Допуск сейчас | Прочитано | Опоры | Намерение | Восстановление | Ответственный |',
    '|---|---|---|---|---|---|---|---|---|---|',
    ...input.cases.map(({task}) =>
      '| '+[task.card,task.revision,task.key,grant(task.approval),'','','','','',''].join(' | ')+' |'),
  ].join('\n'));
  save('code/NEXT.md', [
    '# Предложения после чтения · '+n, '',
    'Ведущий открывает одну строку после чтения документа. Отсутствие строки означает, что предложения нет.', '',
    ...input.cases.flatMap(({task,papers}) => papers.filter(p=>p.next!==null)
      .map(p=>'* '+task.card+' · '+p.id+' → '+p.next)),
  ].join('\n'));
  save('code/OPEN.md', [
    '# Передача открытых операций · '+n, '',
    'Передал ____________________  Принял ____________________  Дата и время ____________________', '',
    'Добавьте строку на каждый незакрытый ключ. Приложите регламент и ведомость LEDGER.md. Для следующей проверки укажите условие или срок. Не копируйте сюда закрытые операции.', '',
    '| Карточка и редакция | Ключ | Что установлено | Чего не знаем | Что запрещено | Ответственный | Следующая проверка |',
    '|---|---|---|---|---|---|---|',
    '| | | | | | | |', '',
    '## Заполняет получатель', '',
    'По регламенту, CARDS.md, SHIFT.md и копии ведомости со скрытыми графами «Восстановление» и «Ответственный» выпишите открытые ключи до сверки со списком автора. Для каждого назовите допустимое действие и основание. Отметьте первое расхождение или подтвердите совпадение списков. Укажите, когда остановите выпуск и кто его возобновит.', '',
    'Сверку выполнял ____________________  Помощь автора ____________________',
  ].join('\n'));
  save('code/input.json',JSON.stringify(input,null,2));
  save('code/package.json',JSON.stringify({private:true,type:'module',engines:{node:'>=24'}}));
  for(const file of ['START.md','CODE.md','contract.ts','student.ts','try.ts']) {
    copyFileSync(join(import.meta.dirname,file==='student.ts'?'blank.ts':file),dir((file==='START.md'?'start/':'code/')+file));
  }
}

if (isMain(import.meta.url)) {
  if(process.argv.length!==4) throw new Error('node labs/shift/issue.ts НОМЕР НОВАЯ_ПАПКА');
  issue(Number(process.argv[2]),process.argv[3]);
}
