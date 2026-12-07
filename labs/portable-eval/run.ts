import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { referenceReport, tasks } from './tasks.ts';
import type { Passage, Report, Task } from './tasks.ts';

export function grade(
  taskId: string,
  submission: unknown,
  mode: 'date' | 'evidence',
): 'pass' | 'wrong-date' | 'wrong-evidence' | 'invalid-report' {
  const expected = referenceReport(taskId);
  const fields = ['date', 'sourceId', 'revision', 'passage', 'quote'] as const;
  if (typeof submission !== 'object' || submission === null || Array.isArray(submission)
    || !fields.every((field) => Object.hasOwn(submission, field)
      && typeof (submission as Record<string, unknown>)[field] === 'string')) {
    return 'invalid-report';
  }
  const report = submission as Report;
  if (report.date !== expected.date) return 'wrong-date';
  if (mode === 'evidence' && fields.some((field) => report[field] !== expected[field])) {
    return 'wrong-evidence';
  }
  return 'pass';
}

type Version = 'candidate' | 'fixed';

function lookup(task: Task, version: Version) {
  const evidence = task.documents.find(({ quote }) => /общедоступна|доступна всем клиентам/u.test(quote));
  const date = evidence?.quote.match(/\b\d{4}-\d{2}-\d{2}\b/u)?.[0];
  if (!evidence || !date) throw new Error(`Недостаточно данных в учебной задаче ${task.id}`);
  const citation = version === 'candidate' ? task.documents[0]! : evidence;
  return {
    report: { ...citation, date },
    trace: [
      { event: 'read', version, taskId: task.id, snapshots: task.documents.map(snapshotKey) },
      { event: 'resolved_date', snapshot: snapshotKey(evidence), date },
      { event: 'built_citation', snapshot: snapshotKey(citation) },
    ],
  };
}

function snapshotKey({ sourceId, revision, passage }: Passage) {
  return `${sourceId}@${revision}#${passage}`;
}

export function auditBenchmark() {
  const task = tasks[0]!;
  const oracle = referenceReport(task.id);
  const wrongDate = { ...oracle, date: task.documents[0]!.revision };
  const staleEvidence = lookup(task, 'candidate').report;
  return Object.fromEntries(Object.entries({ oracle, wrongDate, staleEvidence }).map(([label, report]) => [
    label,
    { date: grade(task.id, report, 'date'), evidence: grade(task.id, report, 'evidence') },
  ]));
}

export function replayRelease() {
  const incident = lookup(tasks[0]!, 'candidate');
  const versions = (['candidate', 'fixed'] as const).map((version) => {
    const cases = tasks.map((task) => {
      const { report } = lookup(task, version);
      return { task: task.id, result: grade(task.id, report, 'evidence') };
    });
    return { version, cases, decision: cases.every(({ result }) => result === 'pass') ? 'allow-shadow' : 'block' };
  });
  const latestControl = tasks.map((task) => {
    const citation = task.documents.at(-1)!;
    const date = citation.quote.match(/\b\d{4}-\d{2}-\d{2}\b/u)?.[0];
    return { task: task.id, result: grade(task.id, { ...citation, date }, 'evidence') };
  });
  return { incident, versions, latestControl };
}

export function portableNumbers() {
  const { versions } = replayRelease();
  return {
    cases: tasks.length,
    candidatePassed: versions[0]!.cases.filter(({ result }) => result === 'pass').length,
    fixedPassed: versions[1]!.cases.filter(({ result }) => result === 'pass').length,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, taskId, path, ...rest] = process.argv.slice(2);
  try {
    if (!command) {
      console.log(JSON.stringify({ controls: auditBenchmark(), release: replayRelease() }, null, 2));
    } else if (command === '--task' && taskId && !path) {
      const task = tasks.find(({ id }) => id === taskId);
      if (!task) throw new Error(`Неизвестная задача: ${taskId}`);
      console.log(JSON.stringify(task, null, 2));
    } else if (command === '--grade' && taskId && path && rest.length === 0) {
      const raw = readFileSync(path, 'utf8');
      let submission: unknown;
      try {
        submission = JSON.parse(raw);
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
      const result = grade(taskId, submission, 'evidence');
      console.log(result);
      if (result !== 'pass') process.exitCode = 1;
    } else {
      throw new Error('Использование: run.ts [--task <id> | --grade <id> <report.json>]');
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 2;
  }
}
