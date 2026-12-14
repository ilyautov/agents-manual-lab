/** Только установленные локальные сборки. Новые снимки всегда пишутся отдельно. */
import { existsSync, writeFileSync } from 'node:fs';
import { archive, promptsHash, sha, validate, type Row, type Session } from './data.ts';
import { intakePrompts, options, selected, type Prompt } from './inputs.ts';
import { allPrompts } from './replay.ts';

async function local(path: string, body?: object) {
  const response = await fetch('http://127.0.0.1:11434/api/' + path, {
    method: body ? 'POST' : 'GET', redirect: 'error',
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(150000),
  });
  if (!response.ok) throw Error(path + ' HTTP ' + response.status);
  return response.json();
}

export async function collect(name: string, prompts: Prompt[], api = local): Promise<Session> {
  const original = archive.find(r => r.name === name);
  if (!original) throw Error('Сборки нет в списке');
  const { model, digest, think, parameters, quant, runner, templateHash } = original;
  async function check() {
    const tag = (await api('tags')).models.find((m: { name: string }) => m.name === model);
    if (tag?.digest !== digest || tag.remote_model || tag.remote_host ||
        tag.details?.quantization_level !== quant || tag.details?.runner !== runner)
      throw Error('Нужна локальная сборка ' + model + ' ' + digest);
  }
  await check();
  const info = await api('show', { model });
  if (info.remote_model || info.remote_host || info.model_info?.['general.parameter_count'] !== parameters ||
      sha(info.template ?? '') !== templateHash) throw Error('Проверьте шаблон и веса ' + model);
  const version = (await api('version')).version;
  const base = { model, stream: false, think: think ?? undefined };
  const date = new Date().toISOString();
  await api('chat', { ...base, options: { ...options, num_predict: 4 },
    messages: [{ role: 'user', content: 'Сколько будет 1+1? Ответь цифрой.' }] });
  const rows: Row[] = [];
  for (const { id, system, user } of prompts) {
    const messages = [{ role: 'system', content: system }, { role: 'user', content: user }];
    const start = performance.now();
    const r = await api('chat', { ...base, options, messages });
    const ms = Math.round((performance.now() - start) * 10) / 10;
    if (!r.done || r.model !== model || typeof r.message?.content !== 'string')
      throw Error('Неполный ответ ' + model + ' ' + id);
    const cutoff = r.done_reason === 'length';
    // Сохраняем однословные ответы. Для пояснения или обрыва достаточно хеша и счётчиков.
    const rejected = !cutoff && !/^\S+$/.test(r.message.content.trim());
    rows.push({ id, text: cutoff || rejected ? '' : r.message.content, input: r.prompt_eval_count, output: r.eval_count,
      ms, finish: r.done_reason, thinking: !!r.message.thinking,
      ...(cutoff ? { partialHash: sha(r.message.content) } : rejected ? { rejectedHash: sha(r.message.content) } : {}) });
    console.error(model, id, r.done_reason, ms);
  }
  await check();
  const session = { name, model, runner, quant, parameters, templateHash, think, version,
    digest, date, options, promptsHash: promptsHash(prompts), rows };
  validate(session, prompts);
  return session;
}

if (import.meta.main) {
  const [file, ...requested] = process.argv.slice(2);
  const full = requested[0] === '--all-steps';
  if (full) requested.shift();
  const names = requested.length ? requested : selected;
  if (!file || existsSync(file) || names.some(n => full ? !archive.some(s => s.name === n) : !selected.includes(n)) || new Set(names).size !== names.length)
    throw Error('Укажите новый файл и при желании имена сборок: npm run agent:generations:record -- /tmp/first.json q25_3');
  const sessions = [];
  for (const name of names) sessions.push(await collect(name, full ? allPrompts : intakePrompts));
  writeFileSync(file, JSON.stringify(sessions, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
}
