import { original, patchA, patchB, type Order, type Patch } from './patches.ts';
const batch: Order[] = [
  { id: 'A', cancelled: false },
  { id: 'A', cancelled: false },
  { id: 'B', cancelled: true },
];
export function acceptance(patch: Patch) {
  const { registry, report } = patch(structuredClone(batch));
  return {
    author: report === 1,
    review: registry.length === 1 && registry[0] === 'A' && report === 1,
    registry,
    report,
  };
}
if (import.meta.main)
  console.table([original, patchA, patchB].map((p) => ({ patch: p.name, ...acceptance(p) })));
