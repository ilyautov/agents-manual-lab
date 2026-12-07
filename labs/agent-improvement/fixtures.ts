export type TaskClass = 'archive' | 'aliases' | 'crossCheck';

type Source = {
  date: string;
  official: boolean;
  current: boolean;
};

export type Task = {
  id: string;
  kind: TaskClass;
  prompt: string;
  sources: Record<string, Source>;
  expected: { date: string; sources: string[] };
  observations: {
    trajectory: [string[], string[]];
    attempts: [string, string, string];
    workers: [string, string];
  };
};

const accessGa = '2025-03-04';
const accessBeta = '2025-02-12';
const accessAnnouncement = '2025-02-03';
const webhookGa = '2025-04-08';
const webhookBeta = '2025-03-26';
const webhookAnnouncement = '2025-03-20';

const archive = (date: string): Source => ({ date, official: true, current: false });
const official = (date: string): Source => ({ date, official: true, current: true });
const community = (date: string): Source => ({ date, official: false, current: true });

export const tasks: readonly Task[] = [
  {
    id: 'access-archive',
    kind: 'archive',
    prompt: 'Найдите дату GA выгрузки журнала доступа по архивным заметкам релиза.',
    sources: {
      'release-archive': archive(accessGa),
      'current-beta-guide': official(accessBeta),
      'announcement': official(accessAnnouncement),
    },
    expected: { date: accessGa, sources: ['release-archive'] },
    observations: {
      trajectory: [['current-beta-guide'], ['release-archive']],
      attempts: ['current-beta-guide', 'release-archive', 'announcement'],
      workers: ['release-archive', 'current-beta-guide'],
    },
  },
  {
    id: 'webhook-archive',
    kind: 'archive',
    prompt: 'В какой день повтор вебхуков стал общедоступным согласно архиву релизов?',
    sources: {
      'release-archive': archive(webhookGa),
      'current-beta-guide': official(webhookBeta),
      'announcement': official(webhookAnnouncement),
      'community-summary': community(webhookBeta),
    },
    expected: { date: webhookGa, sources: ['release-archive'] },
    observations: {
      trajectory: [['announcement'], ['release-archive']],
      attempts: ['current-beta-guide', 'announcement', 'community-summary'],
      workers: ['current-beta-guide', 'announcement'],
    },
  },
  {
    id: 'access-alias',
    kind: 'aliases',
    prompt: 'Какова дата GA функции, которую в обращениях называют «выгрузкой аудита»?',
    sources: {
      'access-export-entry': official(accessGa),
      'access-export-beta': official(accessBeta),
      'old-audit-menu': community(accessAnnouncement),
    },
    expected: { date: accessGa, sources: ['access-export-entry'] },
    observations: {
      trajectory: [['old-audit-menu'], ['access-export-beta']],
      attempts: ['old-audit-menu', 'access-export-entry', 'access-export-beta'],
      workers: ['access-export-entry', 'old-audit-menu'],
    },
  },
  {
    id: 'webhook-alias',
    kind: 'aliases',
    prompt: 'Когда вышла в GA функция, известная команде поддержки как «переотправка событий»?',
    sources: {
      'webhook-replay-entry': official(webhookGa),
      'webhook-replay-beta': official(webhookBeta),
      'old-events-menu': community(webhookAnnouncement),
    },
    expected: { date: webhookGa, sources: ['webhook-replay-entry'] },
    observations: {
      trajectory: [['old-events-menu'], ['webhook-replay-beta']],
      attempts: ['old-events-menu', 'webhook-replay-entry', 'webhook-replay-beta'],
      workers: ['webhook-replay-beta', 'old-events-menu'],
    },
  },
  {
    id: 'access-cross-check',
    kind: 'crossCheck',
    prompt: 'Укажите дату GA выгрузки журнала доступа со ссылками на заметки и реестр доступности.',
    sources: {
      'release-notes': official(accessGa),
      'availability-registry': official(accessGa),
      'current-beta-guide': official(accessBeta),
    },
    expected: { date: accessGa, sources: ['release-notes', 'availability-registry'] },
    observations: {
      trajectory: [['release-notes'], ['release-notes', 'availability-registry']],
      attempts: ['release-notes', 'availability-registry', 'current-beta-guide'],
      workers: ['release-notes', 'availability-registry'],
    },
  },
  {
    id: 'webhook-cross-check',
    kind: 'crossCheck',
    prompt: 'Подтвердите дату GA повтора вебхуков заметками о релизе и реестром доступности.',
    sources: {
      'release-notes': official(webhookGa),
      'availability-registry': official(webhookGa),
      'current-beta-guide': official(webhookBeta),
    },
    expected: { date: webhookGa, sources: ['release-notes', 'availability-registry'] },
    observations: {
      trajectory: [['current-beta-guide'], ['release-notes']],
      attempts: ['availability-registry', 'release-notes', 'current-beta-guide'],
      workers: ['release-notes', 'availability-registry'],
    },
  },
];
