import { tasks, type Task, type TaskClass } from './fixtures.ts';

const costs = {
  trajectoryStep: 4,
  attempt: 2,
  verification: 2,
  planning: 1,
  worker: 3,
  synthesis: 1,
};
const budget = 8;

type Answer = { date: string; sources: string[] };
type Step = {
  role: 'trajectory' | 'attempt' | 'verifier' | 'coordinator' | 'worker';
  units: number;
  sources?: string[];
};
type Result = { answer: Answer; correct: boolean; steps: Step[] };

export type ComparisonRow = {
  id: string;
  kind: TaskClass;
  prompt: string;
  single: Result;
  independent: Result & { hasCorrectCandidate: boolean };
  team: Result;
};

function answerFrom(task: Task, sources: string[]): Answer {
  return { date: task.sources[sources[0]].date, sources };
}

export function gradeCandidate(expected: Task['expected'], answer: Answer): boolean {
  return answer.date === expected.date && answer.sources.length === expected.sources.length
    && expected.sources.every(source => answer.sources.includes(source));
}

function finish(task: Task, answer: Answer, steps: Step[]): Result {
  const used = steps.reduce((sum, step) => sum + step.units, 0);
  if (used > budget) throw new Error(`Бюджет превышен для ${task.id}`);
  return { answer, correct: gradeCandidate(task.expected, answer), steps };
}

function singleTrajectory(task: Task): Result {
  const checkpoints = task.observations.trajectory.map(sources => answerFrom(task, sources));
  return finish(task, checkpoints.at(-1)!, checkpoints.map(({ sources }) =>
    ({ role: 'trajectory', units: costs.trajectoryStep, sources })));
}

function verifiedAttempts(task: Task, reverse: boolean): ComparisonRow['independent'] {
  const attempts = task.observations.attempts;
  const candidates = (reverse ? [...attempts].reverse() : attempts).map(source => answerFrom(task, [source]));
  const score = (answer: Answer) => {
    const source = task.sources[answer.sources[0]];
    return Number(source.official) + Number(source.current);
  };
  const selected = candidates.reduce((best, next) => score(next) > score(best) ? next : best);
  const steps: Step[] = candidates.map(({ sources }) =>
    ({ role: 'attempt', units: costs.attempt, sources }));
  steps.push({ role: 'verifier', units: costs.verification });
  return {
    ...finish(task, selected, steps),
    hasCorrectCandidate: candidates.some(answer => gradeCandidate(task.expected, answer)),
  };
}

function coordinatedWorkers(task: Task): Result {
  const [primary, secondary] = task.observations.workers.map(source => answerFrom(task, [source]));
  const answer = primary.date === secondary.date
    ? { date: primary.date, sources: [...new Set([...primary.sources, ...secondary.sources])] }
    : primary;
  return finish(task, answer, [
    { role: 'coordinator', units: costs.planning },
    { role: 'worker', units: costs.worker, sources: primary.sources },
    { role: 'worker', units: costs.worker, sources: secondary.sources },
    { role: 'coordinator', units: costs.synthesis },
  ]);
}

export function compareStrategies(reverse = false): ComparisonRow[] {
  return tasks.map(task => ({
    id: task.id,
    kind: task.kind,
    prompt: task.prompt,
    single: singleTrajectory(task),
    independent: verifiedAttempts(task, reverse),
    team: coordinatedWorkers(task),
  }));
}

export function improvementNumbers() {
  const rows = compareStrategies();
  const outcomesFor = (kind: TaskClass) => {
    const group = rows.filter(row => row.kind === kind);
    return {
      cases: group.length,
      single: group.filter(row => row.single.correct).length,
      independent: group.filter(row => row.independent.correct).length,
      team: group.filter(row => row.team.correct).length,
    };
  };
  const first = rows[0];
  const unitsFor = (steps: Step[], role: Step['role']) => steps
    .filter(step => step.role === role)
    .reduce((sum, step) => sum + step.units, 0);
  return {
    budget,
    generation: {
      single: unitsFor(first.single.steps, 'trajectory'),
      independent: unitsFor(first.independent.steps, 'attempt'),
      team: unitsFor(first.team.steps, 'worker'),
    },
    verifier: unitsFor(first.independent.steps, 'verifier'),
    coordinator: unitsFor(first.team.steps, 'coordinator'),
    cases: rows.length,
    outcomes: {
      archive: outcomesFor('archive'),
      aliases: outcomesFor('aliases'),
      crossCheck: outcomesFor('crossCheck'),
    },
    misses: rows.filter(row => row.independent.hasCorrectCandidate && !row.independent.correct).length,
    coverage: rows.filter(row => row.independent.hasCorrectCandidate).length,
    selected: rows.filter(row => row.independent.correct).length,
    reversedAliases: compareStrategies(true).filter(row => row.kind === 'aliases' && row.independent.correct).length,
  };
}
