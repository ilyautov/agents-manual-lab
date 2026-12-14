/** Маршрут возврата из практикума «Полка». Воспроизведение не требует сервера. */
import { isDeepStrictEqual } from 'node:util';
import { facts, intakePrompts, intakeUser, tickets, type Fact, type Ticket } from './inputs.ts';
import { validate, type Session, type Row } from './data.ts';

const instruction = 'Ты выбираешь одно следующее действие службы возврата пустых коробов. Верни только одно слово без разметки и пояснений. Варианты: zone (найти зону по стойке), alias (если стойка не найдена, проверить местное название в словаре), tariff (найти тариф зоны), hours (узнать срок по тарифу), finish (все звенья найдены), ask (уточнить у покупателя), handoff (передать сотруднику). Покупатель может попросить сотрудника. Если есть название, попробуй сначала проверить его по справочникам. Не угадывай срок и не повторяй безрезультатный запрос.';
const order = ['zone', 'tariff', 'hours'] as const;
const price = { zone: 1, alias: 1, tariff: 2, hours: 2 };
type State = { question: string; desk: string; missed: boolean; proof: Fact[] };
type Choice = { action: string; row?: Row };
export type Decide = (state: State, index: number) => Choice;
function followDirectory(state: State): Choice {
  if (!state.desk) return { action: 'ask' };
  return { action: state.missed ? 'alias' : order[state.proof.length] ?? 'finish' };
}
export const rule = (state: State): Choice => state.question.includes('Переведите на оператора')
  ? { action: 'handoff' } : followDirectory(state);

export function play(ticket: Ticket, choose: Decide) {
  const { question, desk, rows = facts } = ticket;
  const state: State = { question, desk, missed: false, proof: [] };
  const visited = new Set<string>();
  const trace: { action: string; key: string; sources: string[] }[] = [];
  const decisions: Choice[] = [];
  let units = 0;
  const stop = (result: string) => {
    const sources = trace.flatMap(r => r.sources);
    const correct = ticket.expected === result && isDeepStrictEqual(ticket.sources, sources);
    // Исходный договор сравнивает найденные записи, строгий учитывает и пустые чтения.
    const strict = correct && (result !== 'ask' || !desk || isDeepStrictEqual(trace, [
      { action: 'zone', key: desk, sources: [] },
      { action: 'alias', key: desk, sources: [] },
    ]));
    return { id: ticket.id, expected: ticket.expected, result, sources, correct,
      original: correct, strict, units, trace, decisions };
  };
  for (;;) {
    const choice = choose(structuredClone(state), decisions.length);
    decisions.push(choice);
    const { action } = choice;
    if (action === 'ask' || action === 'handoff') return stop(action);
    if (action === 'finish') {
      // Проверяем заново уникальность каждой связи, включая ключ предыдущего звена.
      let key = state.desk;
      if (state.proof.length !== order.length) return stop('unproven');
      for (const [i, rel] of order.entries()) {
        const hits = rows.filter(f => f.rel === rel && f.key === key);
        if (hits.length !== 1 || !isDeepStrictEqual(hits[0], state.proof[i])) return stop('unproven');
        key = hits[0].value;
      }
      return stop(key);
    }
    if (action !== 'alias' && action !== 'zone' && action !== 'tariff' && action !== 'hours')
      return stop('invalid');
    const key = (action === 'alias' || action === 'zone') ? state.desk : state.proof.at(-1)?.value;
    if (!key) return stop('invalid');
    const signature = JSON.stringify([action, key]);
    if (visited.has(signature)) return stop('repeat');
    if (action !== (state.missed ? 'alias' : order[state.proof.length])) return stop('invalid');
    if (trace.length >= 5 || units + price[action] > 7) return stop('budget');
    visited.add(signature);
    units += price[action];
    if (action === 'alias') {
      const known = key === 'У моста';
      trace.push({ action, key, sources: known ? ['S1'] : [] });
      if (!known) return stop('ask');
      state.desk = 'Ива';
      state.missed = false;
      continue;
    }
    const hits = rows.filter(f => f.rel === action && f.key === key);
    trace.push({ action, key, sources: hits.map(r => r.source) });
    if (action === 'zone' && !hits.length) { state.missed = true; continue; }
    if (hits.length !== 1) return stop(hits.length ? 'conflict' : 'gap');
    state.proof.push(hits[0]);
  }
}

function makeBank() {
  const requests = new Set<string>();
  for (const ticket of tickets) play(ticket, state => {
    requests.add(JSON.stringify(state));
    return rule(state);
  });
  return Array.from(requests, (user, i) => ({ id: 'step-' + (i + 1), system: instruction, user }));
}
export const allPrompts = makeBank();
export const alwaysAsk: Decide = () => ({ action: 'ask' });

export function rate(cases: Ticket[], choose: Decide) {
  const details = cases.map(ticket => play(ticket, choose));
  const reached = details.flatMap(r => r.decisions.flatMap(d => d.row ? [d.row] : []));
  const correct = details.filter(r => r.correct);
  return {
    correct: correct.length,
    strict: details.filter(r => r.strict).length,
    deadlines: correct.filter(r => /^\d+$/.test(r.result)).length,
    solved: correct.map(r => r.id).join(''),
    reads: details.reduce((n, r) => n + r.trace.length, 0),
    units: details.reduce((n, r) => n + r.units, 0),
    uses: reached.length, distinct: new Set(reached.map(r => r.id)).size,
    details,
  };
}

export function expense(rows: Row[]) {
  return {
    calls: rows.length, limited: rows.filter(r => r.finish === 'length').length,
    input: rows.reduce((n, r) => n + r.input, 0), output: rows.reduce((n, r) => n + r.output, 0),
    ms: Math.round(rows.reduce((n, r) => n + r.ms, 0)),
  };
}
export type Mode = 'all' | 'first' | 'probe' | 'cut';

export function score(session: Session, mode: Mode, cases: Ticket[]) {
  const intake = mode === 'first' || mode === 'probe';
  const prompts = intake ? intakePrompts : allPrompts;
  validate(session, prompts);
  const bank = new Map(prompts.map((p, i) => [p.user, session.rows[i]]));
  const observations = new Set(cases.map(intakeUser));
  const rows = prompts.filter(p => {
    if (mode === 'all') return true;
    if (mode === 'cut') {
      const state = JSON.parse(p.user) as State;
      return !state.missed && !state.proof.length && observations.has(intakeUser(state));
    }
    return observations.has(p.user);
  });
  const matching = rows.filter(({ user }) => {
    const state = { missed: false, proof: [], ...JSON.parse(user) };
    return bank.get(user)!.text.trim() === rule(state).action;
  }).length;
  const result = rate(cases, (state, index) => {
    if (mode !== 'all' && index > 0) return followDirectory(state);
    const row = bank.get(intake ? intakeUser(state) : JSON.stringify(state));
    if (!row) throw Error('Нет записи для состояния');
    const action = row.finish === 'length' ? 'limit' : row.text.trim() || 'invalid';
    return { action, row };
  });
  return { name: session.name, matching, ...result, ...expense(rows.map(p => bank.get(p.user)!)) };
}
