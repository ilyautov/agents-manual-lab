import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { releaseTasks, type ReleaseTask } from './corpus.ts';
import { scoreRelease, type ReleaseAnswer } from './benchmark.ts';
import { decodeStep } from './live.ts';
import { simulatePublication, type PublicationEvent } from '../release-state/publication.ts';

export function releaseFlow(task: ReleaseTask, answer: ReleaseAnswer, schedule: readonly PublicationEvent[]) {
  const check = scoreRelease(task, answer);
  if (!check.pass || answer.status !== 'confirmed') return { check, publication: null };
  const documents = [...answer.evidence].sort().map((id) => {
    const source = task.documents.find((doc) => doc.id === id)!;
    return { id, revision: source.revision };
  });
  const draft = { task: task.id, project: task.project, cutoff: task.asOf, date: answer.date, documents };
  const artifact = createHash('sha256').update(JSON.stringify(draft)).digest('hex');
  return { check, draft, artifact, publication: simulatePublication(schedule, 'fenced', 'after-queue', artifact) };
}

if (import.meta.main) {
  const [taskId = 'node-watch', file, outcome = 'publish'] = process.argv.slice(2);
  const task = releaseTasks.find((candidate) => candidate.id === taskId);
  if (!task || !['publish', 'revoke', 'supersede'].includes(outcome) || (!file && task.id !== 'node-watch')) {
    throw new Error('node labs/release-engineer/flow.ts [задача <answer.json> [publish|revoke|supersede]]');
  }
  const decoded = file ? decodeStep(JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')), pick: 'finish' })) : null;
  if (file && decoded?.kind !== 'finish') throw new Error('Ожидается JSON с полями status, date, evidence');
  const answer: ReleaseAnswer = decoded?.kind === 'finish' ? decoded.answer
    : { status: 'confirmed', date: '2024-04-24', evidence: ['node-22-april'] };
  const schedule: PublicationEvent[] = ['submit', 'restart'];
  if (outcome === 'revoke' || outcome === 'supersede') schedule.push(outcome);
  schedule.push('commit');
  console.log(JSON.stringify(releaseFlow(task, answer, schedule), null, 2));
}
