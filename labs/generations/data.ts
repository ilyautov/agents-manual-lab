import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { deepStrictEqual, ok, strictEqual } from 'node:assert';
import { options, type Prompt } from './inputs.ts';

export type Row = {
  id: string; text: string; input: number; output: number; ms: number;
  finish: 'stop' | 'length'; thinking: boolean; partialHash?: string; rejectedHash?: string;
};
export type Session = {
  name: string; model: string; runner: string; quant: string; parameters: number;
  templateHash: string; think: false | null; version: string; digest: string;
  date: string; options: typeof options; promptsHash: string; rows: Row[];
};

export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const promptsHash = (prompts: Prompt[]) => sha(JSON.stringify(prompts));
export function readLocked(name: string, checksum: string): Session[] {
  const raw = readFileSync(new URL(name, import.meta.url), 'utf8');
  strictEqual(sha(raw), checksum, 'Запись изменилась: ' + name);
  return JSON.parse(raw);
}
export const archive = readLocked('archive.json', '4aa8b8d01e7cb99549d88f12a42b82b6eeb446bba7a3b35dba1066218006e7aa');
export function validate(session: Session, prompts: Prompt[]) {
  const hex = /^[a-f0-9]{64}$/;
  strictEqual(session.promptsHash, promptsHash(prompts), 'Изменились входы');
  deepStrictEqual(session.options, options, 'Изменились настройки');
  deepStrictEqual(session.rows.map(r => r.id), prompts.map(p => p.id), 'Проверьте состав и порядок строк');
  ok(hex.test(session.digest) && hex.test(session.templateHash) && session.version && session.runner);
  ok(Number.isSafeInteger(session.parameters) && session.parameters > 0);
  for (const row of session.rows) {
    ok(typeof row.text === 'string' && typeof row.thinking === 'boolean');
    ok(Number.isFinite(row.ms) && row.ms > 0);
    ok([row.input, row.output].every(v => Number.isSafeInteger(v) && v > 0));
    ok(row.input + options.num_predict < options.num_ctx && row.output <= options.num_predict);
    ok((row.finish === 'stop' && row.partialHash === undefined &&
      (row.rejectedHash === undefined ? !!row.text.trim() : row.text === '' && hex.test(row.rejectedHash))) ||
      (row.finish === 'length' && row.rejectedHash === undefined && row.output === options.num_predict &&
        row.text === '' && hex.test(row.partialHash ?? '')), 'Незавершённый ответ');
  }
}
