import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { inspectOllama, requestOllama } from '../../src/ollama.ts';

const GRADES = ['pass', 'minor', 'critical', 'uncertain'];
const format = {
  type: 'object', required: ['preferred', 'a', 'b', 'note'], additionalProperties: false,
  properties: {
    preferred: { enum: ['a', 'b', 'tie', 'uncertain'] },
    a: { enum: GRADES }, b: { enum: GRADES }, note: { type: 'string' },
  },
};

async function main() {
  const [model, output] = process.argv.slice(2);
  if (!model || !output || process.argv.length !== 4 || model.startsWith('--') || output.startsWith('--')) {
    throw new Error('node labs/eval-methods/judge-ollama.ts <модель> <новый JSON>. ' +
      'Только исходный порядок. Для перестановки используйте judge.ts packet --reversed и соответствующую форму.');
  }
  const identity = await inspectOllama(model);
  const packetPath = fileURLToPath(new URL('./judge.ts', import.meta.url));
  const packet = JSON.parse(execFileSync(process.execPath, [packetPath, 'packet'], { encoding: 'utf8' })) as {
    id: string; rubric: { id: string; instructions: string[] }; cases: { id: string }[];
  };
  const ratings = [];
  for (const item of packet.cases) {
    const result = await requestOllama('/api/chat', {
      model, stream: false, format, options: { temperature: 0, seed: 17, num_predict: 180 },
      messages: [{ role: 'system', content: packet.rubric.instructions.join('\n') },
        { role: 'user', content: JSON.stringify(item) }],
    }) as { message?: { content?: string } };
    const answer = JSON.parse(result.message?.content ?? '') as Record<string, unknown>;
    if (![answer.a, answer.b].every((grade) => typeof grade === 'string' && GRADES.includes(grade))
        || !format.properties.preferred.enum.some((choice) => choice === answer.preferred)
        || typeof answer.note !== 'string' || !answer.note.trim()) {
      throw new Error(`Модель вернула неверную разметку для ${item.id}`);
    }
    ratings.push({ ...answer, id: item.id });
  }
  await writeFile(output, JSON.stringify({
    packet: packet.id, rubric: packet.rubric.id, reviewerId: model, kind: 'model',
    source: `${model} · SHA-256 ${identity.digest} · локальная Ollama ${identity.ollama} · seed=17 · temperature=0`,
    ratings,
  }, null, 2) + '\n', { flag: 'wx' });
}
main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
