export type CutoffDoc = {
  id: string;
  publishedAt: string;
  url: string;
  revision: string;
  text: string;
  facts: readonly { eventId: string; date: string }[];
};

export type CutoffCase = {
  id: string;
  project: string;
  eventId: string;
  asOf: string;
  question: string;
  documents: readonly CutoffDoc[];
};

const documents = {
  go122: {
    id: 'go-1.22',
    publishedAt: '2024-02-06',
    url: 'https://go.dev/doc/go1.22#language',
    revision: 'a10e42f219abb9c5bc4e7d86d9464700a42c7d57',
    text: 'Go 1.22 включил перебор целых чисел в for range. Итераторы на основе функций доступны для предварительной проверки с GOEXPERIMENT=rangefunc.',
    facts: [],
  },
  go123: {
    id: 'go-1.23',
    publishedAt: '2024-08-13',
    url: 'https://go.dev/doc/go1.23#language',
    revision: '6885bad7dd86880be6929c02085e5c7a67ff2887',
    text: 'В Go 1.23 цикл for range принимает функции-итераторы как выражение range. Обобщённые псевдонимы типов доступны в предварительном режиме с GOEXPERIMENT=aliastypeparams в пределах одного пакета.',
    facts: [{ eventId: 'go-rangefunc-standard', date: '2024-08-13' }],
  },
  go124: {
    id: 'go-1.24',
    publishedAt: '2025-02-11',
    url: 'https://go.dev/doc/go1.24',
    revision: '3901409b5d0fb7c85a3e6730a59943cc93b2835c',
    text: 'Go 1.24 полностью поддерживает обобщённые псевдонимы типов. Функция включена по умолчанию, на переходный период её можно отключить. Пакет testing/synctest для проверки конкурентного кода пока экспериментальный и требует GOEXPERIMENT=synctest.',
    facts: [{ eventId: 'go-generic-aliases-standard', date: '2025-02-11' }],
  },
  go125: {
    id: 'go-1.25',
    publishedAt: '2025-08-12',
    url: 'https://go.dev/doc/go1.25#new-testingsynctest-package',
    revision: '6e676ab2b809d46623acb5988248d95d1eb7939c',
    text: 'В Go 1.25 пакет testing/synctest вышел из эксперимента в общий доступ, с обновлённым API. Экспериментальный флаг по-прежнему позволяет использовать старый API.',
    facts: [{ eventId: 'go-synctest-standard', date: '2025-08-12' }],
  },
  sqlite325: {
    id: 'sqlite-3.25.0',
    publishedAt: '2018-09-15',
    url: 'https://sqlite.org/releaselog/3_25_0.html',
    revision: 'b63af6c3bd33152742648d5d2e8dc5d5fcbcdd27df409272b6aea00a6f761760',
    text: 'В SQLite 3.25.0 команда ALTER TABLE научилась переименовывать существующие столбцы. Обновилось и переименование самих таблиц, включая ссылки из триггеров и представлений.',
    facts: [],
  },
  sqlite335: {
    id: 'sqlite-3.35.0',
    publishedAt: '2021-03-12',
    url: 'https://sqlite.org/releaselog/3_35_0.html',
    revision: 'acd63062eb06748bfe9e4886639e4f2b54ea6a496a83f10716abbaba4115500b',
    text: 'SQLite 3.35.0 добавил поддержку ALTER TABLE DROP COLUMN. В том же выпуске появился RETURNING для DELETE, INSERT и UPDATE.',
    facts: [{ eventId: 'sqlite-drop-column', date: '2021-03-12' }],
  },
  sqlite336: {
    id: 'sqlite-3.36.0',
    publishedAt: '2021-06-18',
    url: 'https://sqlite.org/releaselog/3_36_0.html',
    revision: '5c9a6c06871cb9fe42814af9c039eb6da5427a6ec28f187af7ebfb62eafa66e5',
    text: 'В SQLite 3.36.0 чтение rowid из представления или подзапроса стало приводить к ошибке. Интерфейсы сериализации баз данных включены по умолчанию.',
    facts: [],
  },
  sqlite337: {
    id: 'sqlite-3.37.0',
    publishedAt: '2021-11-27',
    url: 'https://sqlite.org/releaselog/3_37_0.html',
    revision: 'bd41822c7424d393a30e92ff6cb254d25c26769889c1499a18a0b9339f5d6c8a',
    text: 'В SQLite 3.37.0 появились таблицы STRICT. Строгая типизация включается для отдельных таблиц. Этот выпуск также добавил PRAGMA table_list.',
    facts: [{ eventId: 'sqlite-strict-tables', date: '2021-11-27' }],
  },
  sqlite338: {
    id: 'sqlite-3.38.0',
    publishedAt: '2022-02-22',
    url: 'https://sqlite.org/releaselog/3_38_0.html',
    revision: '40fa792d359f84c3b9e9d6623743e1a59826274e221df1bde8f47086968a1bab',
    text: 'В SQLite 3.38.0 функции JSON стали частью стандартной сборки. Для работы с JSON появились операторы -> и ->>.',
    facts: [],
  },
  sqlite345: {
    id: 'sqlite-3.45.0',
    publishedAt: '2024-01-15',
    url: 'https://sqlite.org/releaselog/3_45_0.html',
    revision: '1066602b2b1976fe58b5150777cced894af17c803e068f5918390d6915b46e1d',
    text: 'SQLite 3.45.0 ввёл формат JSONB: внутреннее дерево разбора JSON можно сохранять в базе. Добавлены функции, которые формируют двоичный JSONB.',
    facts: [{ eventId: 'sqlite-jsonb-storage', date: '2024-01-15' }],
  },
} satisfies Record<string, CutoffDoc>;

const pairs = [
  {
    project: 'go', eventId: 'go-rangefunc-standard',
    question: 'Когда перебор функций-итераторов через for range появился в стабильной версии Go без экспериментального флага?',
    before: '2024-08-12', at: '2024-08-13', documents: [documents.go122, documents.go123],
  },
  {
    project: 'go', eventId: 'go-generic-aliases-standard',
    question: 'Какова дата стабильного выпуска Go, в котором общая поддержка обобщённых псевдонимов типов включена по умолчанию?',
    before: '2025-02-10', at: '2025-02-11', documents: [documents.go124, documents.go123],
  },
  {
    project: 'go', eventId: 'go-synctest-standard',
    question: 'Какова дата стабильного выпуска Go, в котором пакет testing/synctest стал общедоступным без экспериментального флага?',
    before: '2025-08-11', at: '2025-08-12', documents: [documents.go124, documents.go125],
  },
  {
    project: 'sqlite', eventId: 'sqlite-drop-column',
    question: 'Когда SQLite впервые выпустил поддержку удаления столбца через ALTER TABLE DROP COLUMN в стабильной версии?',
    before: '2021-03-11', at: '2021-03-12', documents: [documents.sqlite335, documents.sqlite325],
  },
  {
    project: 'sqlite', eventId: 'sqlite-strict-tables',
    question: 'Когда в стабильной версии SQLite появилась возможность включить строгую типизацию для отдельной таблицы словом STRICT?',
    before: '2021-11-26', at: '2021-11-27', documents: [documents.sqlite336, documents.sqlite337],
  },
  {
    project: 'sqlite', eventId: 'sqlite-jsonb-storage',
    question: 'Какова дата стабильного выпуска SQLite с поддержкой хранения JSONB, двоичного дерева разбора JSON?',
    before: '2024-01-14', at: '2024-01-15', documents: [documents.sqlite345, documents.sqlite338],
  },
] as const;

export const cases: readonly CutoffCase[] = pairs.flatMap(
  ({ project, eventId, question, before, at, documents }) => [
    { id: `${eventId}-before`, project, eventId, asOf: before, question, documents },
    { id: `${eventId}-at`, project, eventId, asOf: at, question, documents },
  ],
);

export const expectations: Readonly<Record<string, { date: string; evidence: readonly string[] } | null>> = {
  'go-rangefunc-standard-before': null,
  'go-rangefunc-standard-at': { date: '2024-08-13', evidence: ['go-1.23'] },
  'go-generic-aliases-standard-before': null,
  'go-generic-aliases-standard-at': { date: '2025-02-11', evidence: ['go-1.24'] },
  'go-synctest-standard-before': null,
  'go-synctest-standard-at': { date: '2025-08-12', evidence: ['go-1.25'] },
  'sqlite-drop-column-before': null,
  'sqlite-drop-column-at': { date: '2021-03-12', evidence: ['sqlite-3.35.0'] },
  'sqlite-strict-tables-before': null,
  'sqlite-strict-tables-at': { date: '2021-11-27', evidence: ['sqlite-3.37.0'] },
  'sqlite-jsonb-storage-before': null,
  'sqlite-jsonb-storage-at': { date: '2024-01-15', evidence: ['sqlite-3.45.0'] },
};
