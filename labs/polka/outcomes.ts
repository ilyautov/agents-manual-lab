/** Часы от начала обращения. Срез позже 96 часов в этом журнале неизвестен. */
export type Issue = {
  id: string;
  queue?: number;
  human?: number;
  solved?: number;
  open?: number;
  repeat?: number;
};
export const log: Issue[] = [
  { id: '01', solved: 2 },
  { id: '02', repeat: 36, human: 37, solved: 38 },
  { id: '03', repeat: 48, human: 49, open: 96 },
  { id: '04', solved: 1 },
  { id: '05' },
  { id: '06', queue: 1, human: 4, solved: 30 },
  { id: '07', solved: 3 },
  { id: '08' },
];
export function snapshot(hour: number, issues = log) {
  if (!Number.isFinite(hour) || hour < 0 || hour > 96) throw Error('Вне окна журнала');
  if (new Set(issues.map((x) => x.id)).size !== issues.length) throw Error('Повтор ID');
  const by = (at?: number) => at !== undefined && at <= hour;
  const ids = (f: (i: Issue) => boolean) => issues.filter(f).map((i) => i.id);
  return {
    hour,
    n: issues.length,
    accepted: ids((x) => by(x.queue)),
    human: ids((x) => by(x.human)),
    alone: ids((x) => !by(x.human)),
    solved: ids((x) => by(x.solved)),
    self: ids((x) => by(x.solved) && !by(x.human)),
    unknown: ids((x) => !by(x.solved) && !by(x.open)),
    open: ids((x) => by(x.open)),
    repeats: hour < 72 ? null : ids((x) => x.repeat !== undefined && x.repeat <= 72),
  };
}
if (import.meta.main) console.dir([snapshot(24), snapshot(96)], { depth: null });
