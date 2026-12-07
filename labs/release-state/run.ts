import { comparePublications } from './publication.ts';
import { memoryCases, runMemoryCases } from './memory.ts';

export function releaseStateNumbers() {
  const comparison = comparePublications();
  const memory = Object.fromEntries(runMemoryCases().map(({ mode, rows: _rows, ...metrics }) => [mode, metrics]));
  return {
    async: {
      schedules: comparison.length,
      snapshotUnauthorized: comparison.filter(({ snapshot }) => snapshot.unauthorized).length,
      fencedUnauthorized: comparison.filter(({ fenced }) => fenced.unauthorized).length,
      snapshotWrongRevision: comparison.filter(({ snapshot }) => snapshot.wrongRevision).length,
      fencedWrongRevision: comparison.filter(({ fenced }) => fenced.wrongRevision).length,
      duplicateEffects: comparison.filter(({ snapshot, fenced }) =>
        snapshot.effects.length > 1 || fenced.effects.length > 1).length,
      restartRecoveries: comparison.filter(({ fenced }) => fenced.recovered).length,
    },
    memory: { cases: memoryCases.length, ...memory },
  };
}

if (import.meta.main) {
  console.log(JSON.stringify({ numbers: releaseStateNumbers(), schedules: comparePublications(),
    memory: runMemoryCases() }, null, 2));
}
