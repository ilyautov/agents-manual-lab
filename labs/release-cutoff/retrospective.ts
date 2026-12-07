import { retrospectiveCases, retrospectiveExpectations } from './retrospective-data.ts';
import type { CutoffCase } from './data.ts';
import { cutoffNumbers, scorePolicy } from './observed.ts';
import { decideFromAttestations, runCutoff, type CutoffAnswer } from './run.ts';

/** Control gets the correct source but substitutes its publication date for event time. */
export function copyPublicationDate(sample: CutoffCase): CutoffAnswer {
  const decision = decideFromAttestations(sample);
  if (decision.status === 'abstain') return decision;
  const primary = sample.documents.find(({ id }) => id === decision.evidence[0])!;
  return { ...decision, date: primary.publishedAt };
}

export function retrospectiveNumbers() {
  return {
    ...cutoffNumbers(retrospectiveCases, retrospectiveExpectations, 'release-retrospective'),
    publicationCopy: scorePolicy(retrospectiveCases, retrospectiveExpectations, copyPublicationDate),
  };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (!args.length) console.log(JSON.stringify(retrospectiveNumbers(), null, 2));
  else runCutoff(args, retrospectiveCases).catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
}
