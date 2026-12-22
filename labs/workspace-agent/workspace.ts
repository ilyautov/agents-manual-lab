import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync, existsSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync,
  readdirSync, realpathSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { dirname, isAbsolute, join, normalize, relative, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const FILE_BYTES = 48_000;
const RESULT_CHARS = 5_000;
const CONFIG = 'workspace-agent.config.json';
const STATE = '.workspace-agent';
const protectedPart = /^(?:\.git|\.workspace-agent|\.ssh|\.env(?:\..*)?)$/iu;

export function digest(text: string) {
  return createHash('sha256').update(text).digest('hex');
}

export interface Patch {
  path: string;
  old: string;
  replacement: string;
}

export interface PreparedPatch extends Patch {
  before: string;
  after: string;
  operation: string;
}

export interface Command {
  executable: string;
  args: string[];
  verifies: boolean;
  scheduled: boolean;
}

export interface Event {
  id: number;
  type: string;
  data: Record<string, unknown>;
}

export class Workspace {
  readonly root: string;
  readonly stateDir: string;
  readonly db: DatabaseSync;

  constructor(path: string) {
    this.root = realpathSync(path);
    this.stateDir = join(this.root, STATE);
    mkdirSync(this.stateDir, { recursive: true, mode: 0o700 });
    if (realpathSync(this.stateDir) !== this.stateDir || !lstatSync(this.stateDir).isDirectory()) {
      throw new Error('Папка состояния должна находиться в рабочем каталоге');
    }
    this.db = new DatabaseSync(this.statePath('journal.sqlite'));
    this.db.exec(`
      PRAGMA busy_timeout = 3000;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, task TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY, session_id TEXT NOT NULL, type TEXT NOT NULL, data TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS events_by_session ON events(session_id, id);
    `);
  }

  close() {
    this.db.close();
  }

  statePath(name: string) {
    if (!/^[\w.-]+$/u.test(name) || name === '.' || name === '..') throw new Error('Неверное имя файла состояния');
    const path = join(this.stateDir, name);
    try {
      if (!lstatSync(path).isFile()) throw new Error('Файл состояния должен быть обычным файлом');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    return path;
  }

  async exclusive<T>(work: () => T | Promise<T>): Promise<T> {
    const lock = new DatabaseSync(this.statePath('writer.sqlite'));
    try {
      lock.exec('BEGIN IMMEDIATE');
      return await work();
    } finally {
      lock.close();
    }
  }

  task(id: string, task?: string) {
    if (!/^[\w-]{1,100}$/u.test(id)) throw new Error('Неверный идентификатор сессии');
    const row = this.db.prepare('SELECT task FROM sessions WHERE id = ?').get(id);
    if (row) {
      if (task !== undefined && row.task !== task) throw new Error('Сессия уже содержит другую задачу');
      return String(row.task);
    }
    if (!task?.trim() || task.length > 4_000) throw new Error('Нужна задача длиной до 4000 символов или существующая сессия');
    this.db.prepare('INSERT INTO sessions (id, task) VALUES (?, ?)').run(id, task);
    return task;
  }

  events(id: string): Event[] {
    return this.db.prepare('SELECT id, type, data FROM events WHERE session_id = ? ORDER BY id').all(id)
      .map(row => ({ id: Number(row.id), type: String(row.type), data: JSON.parse(String(row.data)) }));
  }

  append(id: string, type: string, data: Record<string, unknown>) {
    this.db.prepare('INSERT INTO events (session_id, type, data) VALUES (?, ?, ?)')
      .run(id, type, JSON.stringify(data));
  }

  private file(name: string, config = false) {
    const parts = name.split(/[\\/]/u);
    if (isAbsolute(name) || parts.some(part => !part || part === '.' || part === '..' || protectedPart.test(part))
      || (!config && name.toLowerCase() === CONFIG)) {
      throw new Error('Путь за пределами доступных файлов проекта');
    }
    const candidate = resolve(this.root, normalize(name));
    if (realpathSync(candidate) !== candidate) throw new Error('Символьные ссылки не поддерживаются');
    const stat = lstatSync(candidate);
    if (!stat.isFile() || stat.size > FILE_BYTES) throw new Error('Нужен обычный текстовый файл до 48000 байт');
    return { candidate, stat };
  }

  read(name: string) {
    const { candidate } = this.file(name);
    const bytes = readFileSync(candidate);
    if (bytes.includes(0)) throw new Error('Файл содержит двоичные данные');
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  }

  search(text: string) {
    const hits: { path: string; line: number; text: string }[] = [];
    let scanned = 0;
    const folders = [this.root];
    while (folders.length && hits.length < 20 && scanned < 300) {
      for (const entry of readdirSync(folders.pop()!, { withFileTypes: true })
        .sort((a, b) => a.name.localeCompare(b.name))) {
        if (++scanned > 300 || hits.length >= 20) break;
        if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === CONFIG) continue;
        const path = join(entry.parentPath, entry.name);
        if (entry.isDirectory()) folders.push(path);
        if (!entry.isFile()) continue;
        const name = relative(this.root, path);
        let lines: string[];
        try { lines = this.read(name).split('\n'); } catch { continue; }
        for (let i = 0; i < lines.length && hits.length < 20; i++) {
          if (lines[i].includes(text)) hits.push({ path: name, line: i + 1, text: lines[i].slice(0, 200) });
        }
      }
    }
    return hits;
  }

  prepare(patch: Patch): PreparedPatch {
    const before = this.read(patch.path);
    const after = change(before, patch);
    return { ...patch, before: digest(before), after: digest(after), operation: randomUUID() };
  }

  write(patch: PreparedPatch): 'written' | 'reconciled' | 'conflict' {
    const file = this.file(patch.path);
    const current = this.read(patch.path);
    const version = digest(current);
    if (version === patch.after) return 'reconciled';
    if (version !== patch.before) return 'conflict';
    const content = change(current, patch);
    if (digest(content) !== patch.after) throw new Error('Сохранённый патч не совпадает с подтверждением');
    const temporary = join(dirname(file.candidate), `.workspace-agent-${randomUUID()}`);
    try {
      const fd = openSync(temporary, 'wx', file.stat.mode & 0o777);
      try {
        writeFileSync(fd, content);
        fsyncSync(fd);
      } finally { closeSync(fd); }
      if (digest(this.read(patch.path)) !== patch.before) return 'conflict';
      renameSync(temporary, file.candidate);
      return 'written';
    } finally {
      rmSync(temporary, { force: true });
    }
  }

  commands(): Record<string, Command> {
    if (!existsSync(join(this.root, CONFIG))) return {};
    const config = JSON.parse(readFileSync(this.file(CONFIG, true).candidate, 'utf8'));
    if (!config?.commands || typeof config.commands !== 'object' || Array.isArray(config.commands)) {
      throw new Error('В конфигурации нужен объект commands');
    }
    const commands: Record<string, Command> = {};
    for (const [name, raw] of Object.entries(config.commands)) {
      const spec = raw as Partial<Command> | null;
      if (!/^[a-z][a-z0-9-]{0,39}$/u.test(name) || !spec || typeof spec.executable !== 'string'
        || !isAbsolute(spec.executable) || !Array.isArray(spec.args) || spec.args.length > 24
        || !spec.args.every(arg => typeof arg === 'string' && arg.length <= 1_000 && !arg.includes('\0'))
        || (spec.verifies !== undefined && typeof spec.verifies !== 'boolean')
        || (spec.scheduled !== undefined && typeof spec.scheduled !== 'boolean')) {
        throw new Error(`Неверная конфигурация зарегистрированной команды: ${name}`);
      }
      commands[name] = { executable: spec.executable, args: spec.args, verifies: spec.verifies === true,
        scheduled: spec.scheduled === true };
    }
    return commands;
  }

  run(command: Command) {
    return new Promise<{ code: number | null; output: string; timedOut: boolean }>((done, fail) => {
      const child = spawn(command.executable, command.args, {
        cwd: this.root, shell: false, stdio: ['ignore', 'pipe', 'pipe'],
        env: { PATH: process.env.PATH ?? '/usr/bin:/bin', LANG: 'C.UTF-8' },
        detached: process.platform !== 'win32',
      });
      let output = '';
      let timedOut = false;
      const collect = (chunk: Buffer) => {
        output = (output + chunk.toString('utf8')).slice(0, RESULT_CHARS);
      };
      child.stdout.on('data', collect);
      child.stderr.on('data', collect);
      const timer = setTimeout(() => {
        timedOut = true;
        try {
          if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL');
          else child.kill('SIGKILL');
        } catch { child.kill('SIGKILL'); }
      }, 10_000);
      child.once('error', error => { clearTimeout(timer); fail(error); });
      child.once('close', code => { clearTimeout(timer); done({ code, output, timedOut }); });
    });
  }
}

function change(text: string, patch: Patch) {
  const index = text.indexOf(patch.old);
  if (!patch.old || index < 0 || text.indexOf(patch.old, index + 1) >= 0) {
    throw new Error('Укажите непустой фрагмент, который встречается в файле ровно один раз');
  }
  if (patch.old === patch.replacement) {
    throw new Error('Новый текст совпадает с исходным. Измените текст замены');
  }
  const after = text.slice(0, index) + patch.replacement + text.slice(index + patch.old.length);
  if (Buffer.byteLength(after) > FILE_BYTES) throw new Error('Патч превышает максимальный размер файла');
  return after;
}
