import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=(f:string)=>readFileSync(f,'utf8');
test('у каждого номера одна публикация и все числовые отсылки имеют адресата',()=>{
  const refs=Array.from(read('chapters/16-sources.md').matchAll(/^\[(\d+)\]/gm),m=>Number(m[1]));
  const known=new Set(refs);
  assert.equal(known.size,refs.length);
  assert.ok(known.size>0);
  for (const file of JSON.parse(read('book.json')).chapters){
    const text=read('chapters/'+file).replace(/```[^]*?```/g,'').replace(/`[^`]*`/g,'');
    for (const match of text.matchAll(/(?<![\w.])\[(\d+(?:\s*[,–-]\s*\d+)*)\]/g)){
      for (const part of match[1].split(',')){
        const [start,end=start]=part.split(/[–-]/).map(Number);
        assert.ok(end>=start && end-start<known.size,file);
        for(let i=start;i<=end;i++)assert.ok(known.has(i),file+' → '+i);
      }
    }
  }
});
