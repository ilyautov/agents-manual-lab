import { CORPUS } from '../research-agent/corpus.ts';

export interface Passage {
  sourceId: string;
  revision: string;
  passage: string;
  quote: string;
}

export interface Task {
  id: string;
  instruction: string;
  documents: readonly Passage[];
}

export interface Report extends Passage {
  date: string;
}

const atlasReleaseNotes = CORPUS
  .filter(({ document }) => document === 'atlas-release-notes')
  .flatMap(({ document, revision, passages }) => passages.map(({ anchor, quote }) => ({
    sourceId: document,
    revision,
    passage: anchor,
    quote,
  })));

const cases = [
  {
    task: {
      id: 'atlas-audit-export',
      instruction: 'Установите дату общедоступного выпуска выгрузки журнала доступа в Atlas Cloud API v2.',
      documents: [...atlasReleaseNotes, {
        sourceId: 'atlas-release-notes', revision: '2025-03-10', passage: 'docs',
        quote: 'С 2025-03-10 в документации доступна схема полей журнала доступа.',
      }],
    },
    expected: { date: '2025-03-04', sourceId: 'atlas-release-notes', revision: '2025-03-04', passage: 'ga' },
  },
  {
    task: {
      id: 'atlas-webhook-events',
      instruction: 'Установите дату начала общедоступной подписки на события удаления в Atlas Cloud API v2.',
      documents: [
        { sourceId: 'atlas-webhooks', revision: '2025-04-06', passage: 'beta', quote: 'С 2025-04-01 подписка на события удаления доступна участникам бета-версии.' },
        { sourceId: 'atlas-webhooks', revision: '2025-04-12', passage: 'availability', quote: 'С 2025-04-10 подписка на события удаления доступна всем клиентам Atlas Cloud API v2.' },
        { sourceId: 'atlas-webhooks', revision: '2025-04-15', passage: 'samples', quote: 'С 2025-04-15 в репозитории доступны примеры обработки событий удаления.' },
      ],
    },
    expected: { date: '2025-04-10', sourceId: 'atlas-webhooks', revision: '2025-04-12', passage: 'availability' },
  },
] as const;

const reportInstruction = 'Сохраните в report.json один объект JSON со строковыми полями date, sourceId, revision, passage и quote. '
  + 'Укажите в date дату события в формате ГГГГ-ММ-ДД. Остальные четыре поля скопируйте без изменений из одного фрагмента, подтверждающего дату.';

export const tasks: readonly Task[] = cases.map(({ task }) => ({
  ...task, instruction: `${task.instruction} ${reportInstruction}`,
}));

// Эталон доступен оценщику. Публикуемый артефакт задачи содержит только Task.
export function referenceReport(taskId: string): Report {
  const item = cases.find(({ task }) => task.id === taskId);
  if (!item) throw new Error(`Неизвестная задача: ${taskId}`);
  const passage = item.task.documents.find((document) => document.sourceId === item.expected.sourceId
    && document.revision === item.expected.revision && document.passage === item.expected.passage);
  if (!passage) throw new Error(`Потерян эталонный фрагмент: ${taskId}`);
  return { ...passage, date: item.expected.date };
}
