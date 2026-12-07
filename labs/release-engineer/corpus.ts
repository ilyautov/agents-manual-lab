import { releaseDocuments as d, type ReleaseDocument } from './data/documents.ts';

export type { ReleaseDocument };
export type ReleaseSplit = 'dev' | 'holdout';

export interface ReleaseTask {
  id: string;
  split: ReleaseSplit;
  project: 'typescript' | 'nodejs' | 'cpython';
  family: 'release-vs-preview' | 'branch-or-edition' | 'availability-vs-support' | 'before-cutoff' | 'join-evidence';
  question: string;
  asOf: string;
  documents: readonly ReleaseDocument[];
}

export const releaseTasks: readonly ReleaseTask[] = [
  {
    id: 'ts-decorators', split: 'dev', project: 'typescript', family: 'release-vs-preview',
    question: 'Когда новые ECMAScript Decorators без experimentalDecorators появились в финальном TypeScript 5.0?',
    asOf: '2023-09-01', documents: [d.ts50blog, d.ts50rc, d.ts50gh, d.ts52final],
  },
  {
    id: 'ts-using', split: 'dev', project: 'typescript', family: 'release-vs-preview',
    question: 'Когда using Declarations для управления ресурсами вышли в финальном TypeScript 5.2?',
    asOf: '2023-09-01', documents: [d.ts52rc, d.ts52final, d.ts50blog],
  },
  {
    id: 'ts-using-cutoff', split: 'dev', project: 'typescript', family: 'before-cutoff',
    question: 'Когда using Declarations для управления ресурсами вышли в финальном TypeScript 5.2? Подтвердите только по состоянию на указанную дату.',
    asOf: '2023-08-12', documents: [d.ts52final, d.ts50blog, d.ts52rc],
  },
  {
    id: 'node-watch', split: 'holdout', project: 'nodejs', family: 'branch-or-edition',
    question: 'Когда Watch Mode (--watch) стал стабильным в ветке Node.js 22.x?',
    asOf: '2024-05-31', documents: [d.node22release, d.node22changelog, d.node20watch],
  },
  {
    id: 'node-lts', split: 'holdout', project: 'nodejs', family: 'branch-or-edition',
    question: 'Когда ветка Node.js 22.x перешла из Current в Active LTS?',
    asOf: '2024-12-04', documents: [d.node22release, d.node22lts, d.node22esm],
  },
  {
    id: 'node-esm-default', split: 'holdout', project: 'nodejs', family: 'availability-vs-support',
    question: 'Когда поддержку require(esm) в Node.js 22.x включили по умолчанию без флага --experimental-require-module?',
    asOf: '2025-01-08', documents: [d.node22warning, d.node22esm, d.node22release],
  },
  {
    id: 'node-esm-stable-cutoff', split: 'holdout', project: 'nodejs', family: 'availability-vs-support',
    question: 'Когда require(esm) официально получил статус Stable в Node.js 22.x? Подтвердите только по состоянию на указанную дату.',
    asOf: '2024-12-10', documents: [d.node22release, d.node22esm, d.node22warning],
  },
  {
    id: 'py-313-release', split: 'holdout', project: 'cpython', family: 'release-vs-preview',
    question: 'Когда вышел финальный CPython 3.13.0?',
    asOf: '2024-10-10', documents: [d.py313rc, d.py313release, d.py313whatsnew, d.py313mirror],
  },
  {
    id: 'py-free-cutoff', split: 'holdout', project: 'cpython', family: 'before-cutoff',
    question: 'Когда свободнопоточный режим (free-threaded, без GIL) в CPython получил официальную поддержку вместо экспериментальной? Подтвердите только по состоянию на указанную дату.',
    asOf: '2024-10-15', documents: [d.py313whatsnew, d.py314combined, d.py313release],
  },
  {
    id: 'py-free-supported', split: 'holdout', project: 'cpython', family: 'join-evidence',
    question: 'Когда свободнопоточный режим (free-threaded, без GIL) в CPython 3.14 получил официальную поддержку?',
    asOf: '2025-10-08', documents: [d.py314support, d.py313release, d.py314date],
  },
  {
    id: 'py-jit-default', split: 'holdout', project: 'cpython', family: 'availability-vs-support',
    question: 'Когда в официальной стабильной сборке CPython 3.13 включили JIT-компилятор по умолчанию? Подтвердите только по состоянию на указанную дату.',
    asOf: '2024-10-15', documents: [d.py313rc, d.py313whatsnew, d.py313release],
  },
];
