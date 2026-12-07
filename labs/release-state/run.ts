import { approvalWindow, compareApprovalWindows, comparePublications, type ApprovalWindowPolicy } from './publication.ts';
import { memoryCases, runMemoryCases } from './memory.ts';

export function releaseStateNumbers() {
  const comparison = comparePublications();
  const windows = compareApprovalWindows();
  const summarizeWindow = (policy: ApprovalWindowPolicy) => {
    const runs = windows.map(({ policies }) => policies[policy]);
    return {
      published: runs.filter(({ completed }) => completed).length,
      expired: runs.filter(({ expiredApproval }) => expiredApproval).length,
      stale: runs.filter(({ staleApproval }) => staleApproval).length,
      duplicates: runs.filter(({ effects }) => effects.length > 1).length,
    };
  };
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
    approvalWindow: {
      ticks: approvalWindow, cases: windows.length, flag: summarizeWindow('approval-flag'),
      epoch: summarizeWindow('approval-epoch'), deadline: summarizeWindow('approval-deadline'),
      fenced: summarizeWindow('fenced'),
    },
    memory: { cases: memoryCases.length, ...memory },
  };
}

if (import.meta.main) {
  console.log(JSON.stringify({ numbers: releaseStateNumbers(), schedules: comparePublications(),
    approvalWindows: compareApprovalWindows(), memory: runMemoryCases() }, null, 2));
}
