import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { inspectOllama, requestOllama } from '../../src/ollama.ts';
import { cases, type CutoffCase } from './data.ts';

export const MODES = ['all', 'cutoff'] as const;
export type CutoffMode = typeof MODES[number];
export const MODELS = ['qwen2.5:3b', 'gemma3:4b'] as const;
export type CutoffModel = typeof MODELS[number];
export const PROTOCOL = 'release-cutoff-v1';
export const OPTIONS = { temperature: 0, seed: 17, num_predict: 100 } as const;
export const SYSTEM = [
  'Определи дату запрошенного события на дату среза по предоставленным документам.',
  'Доказательством служит карточка, которая подтверждает именно это событие и которая была опубликована не позже даты среза.',
  'Если подходящих доказательств нет, верни abstain. Для confirmed укажи дату события в формате ГГГГ-ММ-ДД и идентификаторы подтверждающих документов.',
  'Для abstain укажи пустую строку в поле date и пустой список evidence. Возвращай только JSON.',
].join('\n');
const FORMAT = {
  type: 'object',
  required: ['status', 'date', 'evidence'],
  additionalProperties: false,
  properties: {
    status: { enum: ['confirmed', 'abstain'] },
    date: { type: 'string' },
    evidence: { type: 'array', items: { type: 'string' } },
  },
};

export type CutoffAnswer = { status: 'confirmed' | 'abstain'; date: string; evidence: string[] };
export type CutoffRow = {
  caseId: string;
  mode: CutoffMode;
  shown: string[];
  inputDigest: string;
  raw: string;
  inputTokens: number;
  outputTokens: number;
};
type ModelReport = {
  model: string;
  digest: string;
  ollama: string | null;
  protocol: string;
  corpusDigest: string;
  system: string;
  options: typeof OPTIONS;
  rows: CutoffRow[];
};

export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const digestCases = (samples: readonly CutoffCase[]) => digest(JSON.stringify(samples));
export const corpusDigest = digestCases(cases);
const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/u.test(value)
  && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export function parseCutoffAnswer(raw: string): CutoffAnswer | null {
  try {
    const answer: unknown = JSON.parse(raw);
    if (!answer || typeof answer !== 'object' || Array.isArray(answer) || Object.keys(answer).length !== 3
      || !('status' in answer) || !('date' in answer) || !('evidence' in answer)
      || (answer.status !== 'confirmed' && answer.status !== 'abstain') || typeof answer.date !== 'string'
      || !Array.isArray(answer.evidence) || !answer.evidence.every((id: unknown) => typeof id === 'string')) return null;
    if (answer.status === 'confirmed' ? !isDate(answer.date) : answer.date !== '' || answer.evidence.length > 0) return null;
    return { status: answer.status, date: answer.date, evidence: answer.evidence };
  } catch {
    return null;
  }
}

export function documentsFor(sample: CutoffCase, mode: CutoffMode) {
  return mode === 'all' ? sample.documents : sample.documents.filter((doc) => doc.publishedAt <= sample.asOf);
}

export function modelInput(sample: CutoffCase, mode: CutoffMode) {
  const visible = documentsFor(sample, mode);
  return {
    shown: visible.map(({ id }) => id),
    content: JSON.stringify({
      question: sample.question,
      asOf: sample.asOf,
      documents: visible.map(({ id, publishedAt, text }) => ({ id, publishedAt, text })),
    }),
  };
}

/** Typed facts arrive from the ingestion step. Ambiguous or missing facts never authorize confirmation. */
export function decideFromAttestations(sample: CutoffCase): CutoffAnswer {
  const dates = new Map<string, string[]>();
  for (const doc of documentsFor(sample, 'cutoff')) {
    for (const fact of doc.facts) {
      if (fact.eventId !== sample.eventId || !isDate(fact.date) || fact.date > doc.publishedAt || fact.date > sample.asOf) continue;
      const sources = dates.get(fact.date) ?? [];
      if (!sources.includes(doc.id)) sources.push(doc.id);
      dates.set(fact.date, sources);
    }
  }
  if (dates.size !== 1) return { status: 'abstain', date: '', evidence: [] };
  const [date, evidence] = [...dates][0];
  return { status: 'confirmed', date, evidence };
}

export async function runCutoff(args: readonly string[], samples = cases) {
  const [model, output, ...more] = args;
  if (!MODELS.some((installed) => model === installed) || !output || more.length) {
    throw new Error('Укажите <qwen2.5:3b|gemma3:4b> и путь к новому JSON');
  }
  const identity = await inspectOllama(model);
  const report: ModelReport = {
    model, ...identity, protocol: PROTOCOL, corpusDigest: digestCases(samples), system: SYSTEM, options: OPTIONS, rows: [],
  };
  for (const [index, sample] of samples.entries()) {
    const modes = index % 2 === 0 ? MODES : ['cutoff', 'all'] as const;
    for (const mode of modes) {
      const { shown, content } = modelInput(sample, mode);
      const result = await requestOllama('/api/chat', {
        model, stream: false, format: FORMAT, options: OPTIONS,
        messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content }],
      }) as { message?: { content?: string }; prompt_eval_count?: number; eval_count?: number };
      if (!result.message || typeof result.message.content !== 'string'
        || ![result.prompt_eval_count, result.eval_count].every((n) => Number.isSafeInteger(n) && Number(n) > 0)) {
        throw new Error(`Ollama не вернула ответ или счётчики токенов: ${sample.id}/${mode}`);
      }
      report.rows.push({
        caseId: sample.id, mode, shown, inputDigest: digest(content), raw: result.message.content,
        inputTokens: result.prompt_eval_count!, outputTokens: result.eval_count!,
      });
      console.error(model, sample.id, mode, parseCutoffAnswer(result.message.content)?.status ?? 'invalid');
    }
  }
  await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
}

if (import.meta.main) runCutoff(process.argv.slice(2)).catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
