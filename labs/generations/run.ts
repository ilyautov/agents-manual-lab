/** Автономный пересчёт и разбор конкретного обращения. Node.js 24. */
import { readFileSync } from 'node:fs';
import { deepStrictEqual, ok, strictEqual } from 'node:assert';
import { archive, readLocked, type Session } from './data.ts';
import { tickets, probes, options, selected } from './inputs.ts';
import { allPrompts, alwaysAsk, expense, rate, rule, score, type Mode } from './replay.ts';

export const intake = readLocked('intake.json', 'f24e717a8946bb810b76419f0ed08169e757eb643f7960c276771a778cb70fce');
deepStrictEqual(intake.map(r => r.name), selected);
export function compare(sessions: Session[], mode: Mode) {
  ok(sessions.length > 0 && new Set(sessions.map(s => s.name)).size === sessions.length);
  return sessions.map(session => {
    const ref = archive.find(r => r.name === session.name);
    ok(ref, 'Неизвестная сборка');
    for (const key of ['model', 'digest', 'templateHash', 'think', 'parameters', 'quant', 'runner'] as const)
      strictEqual(session[key], ref[key], 'Проверьте ' + key);
    return score(session, mode, mode === 'probe' ? probes : tickets);
  });
}
function table(sessions: Session[], mode: Mode) {
  return Object.fromEntries(compare(sessions, mode).map(({ name, details, ...summary }) => [name, summary]));
}

export function generationNumbers() {
  const base = rate(tickets, rule);
  const ask = rate(tickets, alwaysAsk);
  const control = rate(probes, rule);
  const all = table(archive, 'all');
  const cut = table(archive, 'cut');
  const first = table(intake, 'first');
  const probe = table(intake, 'probe');
  const total = expense(intake.flatMap(s => s.rows));
  const firstTotals = Object.fromEntries(intake.map(s => [s.name, expense(s.rows)]));
  const seven = expense(intake.find(r => r.name === 'q25_7')!.rows);
  const thinking = expense(intake.find(r => r.name === 'q3_4')!.rows);
  return {
    tasks: tickets.length, probes: probes.length, count: archive.length, steps: allPrompts.length,
    hoursA: tickets[0].expected, hoursB: tickets[1].expected, readsC: base.details[2].trace.length,
    primary: first.q25_7.calls, total: total.calls, limit: options.num_predict, builds: intake.length,
    recorded: archive.flatMap(s => s.rows).length, seven, thinking,
    trials: archive.length * tickets.length,
    original: Object.values(all).reduce((n, row) => n + row.correct, 0),
    strict: Object.values(all).reduce((n, row) => n + row.strict, 0),
    rejected: thinking.calls - thinking.limited,
    base: { correct: base.correct, deadlines: base.deadlines, reads: base.reads, units: base.units,
      probes: control.correct, ask: ask.correct },
    all, cut, first, probe, firstTotals,
  };
}

function report(sessions: Session[], mode: Mode) {
  const title = { all: 'Модель на каждом шаге', cut: 'Архивный первый выбор, дальше код',
    first: 'Новая инструкция для первого выбора', probe: 'Дополнительные формулировки' };
  console.log('\n' + title[mode]);
  console.table(compare(sessions, mode).map(r => ({
    ключ: r.name, сборка: sessions.find(s => s.name === r.name)!.model,
    ...(mode === 'probe' ? {} : { совпало: r.matching }),
    верно: r.correct, строго: r.strict, дела: r.solved, сроков: r.deadlines, чтений: r.reads, ед: r.units,
    выборов: r.uses, разных: r.distinct, записей: r.calls, вход: r.input, выход: r.output,
    лимит: r.limited, мс: r.ms,
  })));
}

if (import.meta.main) {
  const [flag, name, id] = process.argv.slice(2);
  if (flag === '--file' && name) {
    const sessions = JSON.parse(readFileSync(name, 'utf8')) as Session[];
    if (id === '--all-steps') { report(sessions, 'all'); report(sessions, 'cut'); }
    else { report(sessions, 'first'); report(sessions, 'probe'); }
  } else if (flag && ['all', 'cut', 'first', 'probe'].includes(flag)) {
    const cases = flag === 'probe' ? probes : tickets;
    const ticket = cases.find(t => t.id === id);
    ok(ticket, 'Укажите дело a..h или i..l для probe');
    const sessions = flag === 'all' || flag === 'cut' ? archive : intake;
    const result = compare(sessions.filter(s => s.name === name), flag as Mode)[0];
    const trace = result.details.find(d => d.id === id)!;
    console.log(ticket.question);
    console.table(trace.decisions.map((d, i) => ({
      источник: d.row?.id ?? 'программа', выбор: d.action,
      ключ: trace.trace[i]?.key ?? '', записи: trace.trace[i]?.sources.join(' ') ?? '',
      finish: d.row?.finish ?? '', токены: d.row?.output ?? '', мс: d.row?.ms ?? '',
    })));
    console.log({ original: trace.original, strict: trace.strict });
    console.log('Получено', trace.result, trace.sources, 'Ожидалось', ticket.expected, ticket.sources);
  } else if (!flag) {
    console.log('Без модели');
    console.table([['Спрашивать всегда', alwaysAsk], ['Правило', rule]].map(([title, fn]) => {
      const r = rate(tickets, fn as typeof rule);
      return { вариант: title, верно: r.solved, сроков: r.deadlines, чтений: r.reads, ед: r.units,
        дополнительные: rate(probes, fn as typeof rule).solved };
    }));
    report(archive, 'all'); report(archive, 'cut'); report(intake, 'first'); report(intake, 'probe');
    console.log('мс и токены относятся к записям. Выборов и чтений посчитано по маршрутам.');
  } else throw Error('Пример: npm run agent:generations -- all q35_2 a');
}
