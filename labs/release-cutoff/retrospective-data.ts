import type { CutoffCase, CutoffDoc } from './data.ts';

const sqlite336: CutoffDoc = {
  id: 'sqlite-3.36.0',
  publishedAt: '2021-06-18',
  url: 'https://sqlite.org/releaselog/3_36_0.html',
  revision: '5c9a6c06871cb9fe42814af9c039eb6da5427a6ec28f187af7ebfb62eafa66e5',
  text: 'В SQLite 3.36.0 чтение rowid из представления или подзапроса стало приводить к ошибке. Интерфейсы сериализации баз данных включены по умолчанию.',
  facts: [],
};

const sqlite338: CutoffDoc = {
  id: 'sqlite-3.38.0',
  publishedAt: '2022-02-22',
  url: 'https://sqlite.org/releaselog/3_38_0.html',
  revision: '40fa792d359f84c3b9e9d6623743e1a59826274e221df1bde8f47086968a1bab',
  text: 'В SQLite 3.38.0 функции JSON стали частью стандартной сборки. Для работы с JSON появились операторы -> и ->>.',
  facts: [],
};

const sqlite3371: CutoffDoc = {
  id: 'sqlite-3.37.1-notes',
  publishedAt: '2021-12-30',
  url: 'https://sqlite.org/releaselog/3_37_1.html',
  revision: '378629bf2ea546f73eee84063c5358439a12f7300e433f18c9e1bddd948dea62',
  text: 'Заметка о SQLite 3.37.1 перечисляет прежние изменения отдельно. Таблицы STRICT относятся к SQLite 3.37.0 от 2021-11-27. Эта возможность включает строгую типизацию для выбранных таблиц.',
  facts: [{ eventId: 'sqlite-history-strict', date: '2021-11-27' }],
};

const sqlite3391: CutoffDoc = {
  id: 'sqlite-3.39.1-notes',
  publishedAt: '2022-07-13',
  url: 'https://sqlite.org/releaselog/3_39_1.html',
  revision: '7c16541a0efb3985578181171c9f2bb3fdc4bad6a2ec85c6e31ab96f3eff201f',
  text: 'В заметке к SQLite 3.39.1 поддержка RIGHT JOIN и FULL OUTER JOIN входит в список изменений прежнего выпуска 3.39.0 от 2022-06-25. Само обновление 3.39.1 исправляет один из результатов запросов с RIGHT JOIN.',
  facts: [{ eventId: 'sqlite-history-right-full-join', date: '2022-06-25' }],
};

const sqlite3451: CutoffDoc = {
  id: 'sqlite-3.45.1-notes',
  publishedAt: '2024-01-30',
  url: 'https://sqlite.org/releaselog/3_45_1.html',
  revision: 'e876e51a0ed5c5b3126f52e532044363a014bc594cfefa87ffb5b82257cc467a',
  text: 'В SQLite 3.45.1 список прежних изменений относит хранение JSONB к 3.45.0 от 2024-01-15. Этот выпуск позволил сохранять двоичное дерево разбора JSON в базе.',
  facts: [{ eventId: 'sqlite-history-jsonb', date: '2024-01-15' }],
};

const pairs = [
  {
    eventId: 'sqlite-history-strict',
    question: 'Когда вышла стабильная версия SQLite, впервые позволившая включить строгую типизацию для отдельной таблицы с помощью STRICT?',
    before: '2021-12-29', at: '2021-12-30', documents: [sqlite3371, sqlite336],
  },
  {
    eventId: 'sqlite-history-right-full-join',
    question: 'Когда вышла стабильная версия SQLite, впервые добавившая поддержку RIGHT JOIN и FULL OUTER JOIN?',
    before: '2022-07-12', at: '2022-07-13', documents: [sqlite338, sqlite3391],
  },
  {
    eventId: 'sqlite-history-jsonb',
    question: 'Когда вышла стабильная версия SQLite, впервые позволившая хранить JSONB, двоичное дерево разбора JSON?',
    before: '2024-01-29', at: '2024-01-30', documents: [sqlite3451, sqlite338],
  },
] as const;

export const retrospectiveCases: readonly CutoffCase[] = pairs.flatMap(({ eventId, question, before, at, documents }) => [
  { id: `${eventId}-before-source`, project: 'sqlite', eventId, asOf: before, question, documents },
  { id: `${eventId}-at-source`, project: 'sqlite', eventId, asOf: at, question, documents },
]);

export const retrospectiveExpectations: Readonly<Record<string, { date: string; evidence: readonly string[] } | null>> = {
  'sqlite-history-strict-before-source': null,
  'sqlite-history-strict-at-source': { date: '2021-11-27', evidence: [sqlite3371.id] },
  'sqlite-history-right-full-join-before-source': null,
  'sqlite-history-right-full-join-at-source': { date: '2022-06-25', evidence: [sqlite3391.id] },
  'sqlite-history-jsonb-before-source': null,
  'sqlite-history-jsonb-at-source': { date: '2024-01-15', evidence: [sqlite3451.id] },
};
