import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

type PendingNotification = 'disabled' | 'pending';
export type NotificationOutcome = 'sent' | 'rejected' | 'ambiguous';
type NotificationStatus = PendingNotification | 'sending' | NotificationOutcome;
export type RunOutcome = 'succeeded' | 'failed';

interface JobIdentity {
  readonly id: string;
  readonly task: string;
  readonly dueAt: string;
}

interface ScheduledJob extends JobIdentity {
  readonly status: 'scheduled';
  readonly notification: PendingNotification;
}

export interface RunningJob extends JobIdentity {
  readonly status: 'running';
  readonly runId: string;
  readonly notification: PendingNotification;
}

export interface FinishedJob extends JobIdentity {
  readonly status: RunOutcome;
  readonly runId: string;
  readonly notification: NotificationStatus;
}

export type Job = ScheduledJob | RunningJob | FinishedJob;

interface ScheduleOptions {
  task: string;
  dueAt: string;
  notify?: boolean;
}

interface TickOptions {
  now?: Date;
  canRun?(job: ScheduledJob | RunningJob): boolean;
  run(job: RunningJob): Promise<RunOutcome>;
  resume(job: RunningJob): Promise<RunOutcome>;
  notify?(job: FinishedJob): Promise<NotificationOutcome>;
}

interface TickResult {
  busy: boolean;
  changed: Job[];
}

const explicitTimestamp = /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

function normalizeDueAt(dueAt: string): string {
  if (!explicitTimestamp.test(dueAt)) {
    throw new Error('Use an ISO timestamp with an explicit time zone for dueAt');
  }
  const datePart = dueAt.slice(0, 10);
  const day = new Date(datePart);
  const timestamp = new Date(dueAt);
  if (!Number.isFinite(day.getTime()) || !day.toISOString().startsWith(datePart) || !Number.isFinite(timestamp.getTime())) {
    throw new Error('Invalid dueAt timestamp');
  }
  return timestamp.toISOString();
}

function listJobs(database: DatabaseSync): Job[] {
  return database.prepare('SELECT id, task, dueAt, status, runId, notification FROM jobs ORDER BY dueAt, id')
    .all()
    .map(({ id, task, dueAt, status, runId, notification }) => {
      const job = { id, task, dueAt, status, notification };
      return (runId === null ? job : { ...job, runId }) as Job;
    });
}

export class Scheduler {
  readonly stateDir: string;

  constructor(stateDir: string) {
    this.stateDir = resolve(stateDir);
  }

  async #openJobs(): Promise<DatabaseSync> {
    await mkdir(this.stateDir, { recursive: true, mode: 0o700 });
    const database = new DatabaseSync(join(this.stateDir, 'jobs.sqlite'));
    try {
      database.exec(`
        PRAGMA busy_timeout = 5000;
        PRAGMA synchronous = FULL;
        CREATE TABLE IF NOT EXISTS jobs (
          id TEXT PRIMARY KEY,
          task TEXT NOT NULL,
          dueAt TEXT NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('scheduled', 'running', 'succeeded', 'failed')),
          runId TEXT UNIQUE,
          notification TEXT NOT NULL CHECK (
            notification IN ('disabled', 'pending', 'sending', 'sent', 'rejected', 'ambiguous')
          ),
          CHECK ((status = 'scheduled') = (runId IS NULL)),
          CHECK (status NOT IN ('scheduled', 'running') OR notification IN ('disabled', 'pending'))
        ) STRICT;
      `);
    } catch (error) {
      database.close();
      throw error;
    }
    return database;
  }

  async schedule(options: ScheduleOptions): Promise<Job> {
    if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(options.task)) {
      throw new Error('Use a task name, such as verify');
    }
    const job: ScheduledJob = {
      id: randomUUID(),
      task: options.task,
      dueAt: normalizeDueAt(options.dueAt),
      status: 'scheduled',
      notification: options.notify ? 'pending' : 'disabled',
    };
    const database = await this.#openJobs();
    try {
      database.prepare(`
        INSERT INTO jobs (id, task, dueAt, status, notification) VALUES (?, ?, ?, ?, ?)
      `).run(job.id, job.task, job.dueAt, job.status, job.notification);
      return job;
    } finally {
      database.close();
    }
  }

  async list(): Promise<Job[]> {
    const database = await this.#openJobs();
    try {
      return listJobs(database);
    } finally {
      database.close();
    }
  }

  async tick(options: TickOptions): Promise<TickResult> {
    const now = (options.now ?? new Date()).getTime();
    if (!Number.isFinite(now)) throw new Error('Invalid tick time');

    await mkdir(this.stateDir, { recursive: true, mode: 0o700 });
    // Keep this transaction on a separate file so claims and delivery attempts commit before callbacks.
    // SQLite releases the transaction lock when the worker process exits.
    const lock = new DatabaseSync(join(this.stateDir, 'worker-lock.sqlite'));
    try {
      try {
        lock.exec('BEGIN IMMEDIATE');
      } catch (error) {
        if ((error as { errcode?: number }).errcode === 5) return { busy: true, changed: [] };
        throw error;
      }

      const database = await this.#openJobs();
      try {
        const changed: Job[] = [];
        const interrupted: string[] = [];
        for (const row of listJobs(database)) {
          let job = row;
          if ((job.status === 'scheduled' || job.status === 'running') && options.canRun?.(job) === false) continue;
          if (job.status === 'scheduled') {
            if (Date.parse(job.dueAt) > now) continue;
            const running: RunningJob = { ...job, status: 'running', runId: randomUUID() };
            database.prepare('UPDATE jobs SET status = ?, runId = ? WHERE id = ?')
              .run(running.status, running.runId, running.id);
            job = running;
          }
          if (job.status === 'running') {
            const callback = row.status === 'running' ? options.resume : options.run;
            const finished = await this.#finish(database, job, callback);
            if (!finished) {
              interrupted.push(job.id);
              continue;
            }
            job = finished;
          }

          if (job.notification === 'sending') {
            job = this.#setNotification(database, job, 'ambiguous');
          } else if (job.notification === 'pending' && options.notify) {
            const sending = this.#setNotification(database, job, 'sending');
            let outcome: NotificationOutcome;
            try {
              outcome = await options.notify(sending);
            } catch {
              outcome = 'ambiguous';
            }
            job = this.#setNotification(database, job, outcome);
          }
          if (row !== job) changed.push(job);
        }
        if (interrupted.length > 0) {
          throw new Error('Scheduled runs awaiting recovery: ' + interrupted.join(', '));
        }
        return { busy: false, changed };
      } finally {
        database.close();
      }
    } finally {
      lock.close();
    }
  }

  async #finish(database: DatabaseSync, job: RunningJob, run: TickOptions['run']): Promise<FinishedJob | undefined> {
    let status: RunOutcome;
    try {
      status = await run({ ...job });
    } catch {
      // Leave the claim untouched so the next tick can resume this run.
      return undefined;
    }
    if (status !== 'succeeded' && status !== 'failed') return undefined;
    database.prepare('UPDATE jobs SET status = ? WHERE id = ?').run(status, job.id);
    return { ...job, status };
  }

  #setNotification(database: DatabaseSync, job: FinishedJob, notification: 'sending' | NotificationOutcome): FinishedJob {
    database.prepare('UPDATE jobs SET notification = ? WHERE id = ?').run(notification, job.id);
    return { ...job, notification };
  }
}
