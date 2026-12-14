export type Order = { id: string; cancelled: boolean };
export type Patch = (events: Order[]) => { report: number; registry: string[] };
export const original: Patch = (events) => ({ report: events.length, registry: events.map((e) => e.id) });
export const patchA: Patch = (events) => {
  const active = events.filter((e) => !e.cancelled);
  return { report: new Set(active.map((e) => e.id)).size, registry: active.map((e) => e.id) };
};
export const patchB: Patch = (events) => {
  const registry = [...new Set(events.filter((e) => !e.cancelled).map((e) => e.id))];
  return { report: registry.length, registry };
};
