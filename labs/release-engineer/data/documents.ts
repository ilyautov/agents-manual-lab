export interface ReleaseDocument {
  id: string;
  title: string;
  text: string;
  source: 'official' | 'mirror' | 'synthetic';
  revision: string;
  publishedAt: string;
  url: string;
}

export const releaseDocuments = {
  ts50rc: {
    id: 'ts-50-rc', title: 'TypeScript 5.0 RC',
    text: 'Предварительный выпуск TypeScript 5.0 RC вышел 2023-03-01. В нём уже доступны новые ECMAScript Decorators без флага experimentalDecorators. Релиз предназначен для предварительной проверки.',
    source: 'official', revision: '89515ce7e31d0bfaef776ac25929a78015cceb82', publishedAt: '2023-03-01',
    url: 'https://devblogs.microsoft.com/typescript/announcing-typescript-5-0-rc/',
  },
  ts50blog: {
    id: 'ts-50-blog', title: 'Выпуск TypeScript 5.0',
    text: 'Финальный TypeScript 5.0 выпущен 2023-03-16. Среди изменений новые ECMAScript Decorators, которые доступны без experimentalDecorators.',
    source: 'official', revision: '3ec598c947cdcda4349f7f8615d6344c9673235f', publishedAt: '2023-03-16',
    url: 'https://devblogs.microsoft.com/typescript/announcing-typescript-5-0/',
  },
  ts50gh: {
    id: 'ts-50-gh', title: 'Релиз TypeScript 5.0 в GitHub',
    text: 'Стабильный релиз TypeScript 5.0 с тегом v5.0.2 опубликован 2023-03-16. Страница тега ссылается на официальный анонс за списком изменений.',
    source: 'official', revision: '3ec598c947cdcda4349f7f8615d6344c9673235f', publishedAt: '2023-03-16',
    url: 'https://github.com/microsoft/TypeScript/releases/tag/v5.0.2',
  },
  ts52rc: {
    id: 'ts-52-rc', title: 'TypeScript 5.2 RC',
    text: 'Кандидат TypeScript 5.2 RC вышел 2023-08-09. Изменения включают using Declarations для Explicit Resource Management и метаданные декораторов.',
    source: 'official', revision: '6074b9d12b70757fe68ab2b4da059ea363c4df04', publishedAt: '2023-08-09',
    url: 'https://devblogs.microsoft.com/typescript/announcing-typescript-5-2-rc/',
  },
  ts52final: {
    id: 'ts-52', title: 'Выпуск TypeScript 5.2',
    text: 'Финальный TypeScript 5.2 выпущен 2023-08-24. В релиз вошли using Declarations и Explicit Resource Management. В этой версии также появились метаданные декораторов.',
    source: 'official', revision: '9684ba6b0d73c37546ada901e5d0a5324de7fc1d', publishedAt: '2023-08-24',
    url: 'https://devblogs.microsoft.com/typescript/announcing-typescript-5-2/',
  },
  node22release: {
    id: 'node-22-april', title: 'Node.js 22.0.0 (Current)',
    text: 'Версия Node.js 22.0.0 опубликована 2024-04-24 как Current. Watch Mode, флаг --watch, с этого выпуска считается стабильным. Для require(esm) всё ещё нужен флаг --experimental-require-module. Переход ветки 22.x в LTS намечен на октябрь.',
    source: 'official', revision: '12fb157f79da8c094a54bc99370994941c28c235', publishedAt: '2024-04-24',
    url: 'https://nodejs.org/en/blog/release/v22.0.0',
  },
  node22changelog: {
    id: 'node-22-april-log', title: 'Журнал изменений ветки Node.js 22',
    text: 'Под заголовком релиза 22.0.0 (Current) от 2024-04-24 журнал отмечает повышение статуса Watch Mode до stable.',
    source: 'official', revision: '12fb157f79da8c094a54bc99370994941c28c235', publishedAt: '2024-04-24',
    url: 'https://github.com/nodejs/node/blob/12fb157f79da8c094a54bc99370994941c28c235/doc/changelogs/CHANGELOG_V22.md',
  },
  node20watch: {
    id: 'node-20-may', title: 'Node.js 20.13.0 (LTS)',
    text: 'С 2024-05-07 флаг --watch, Watch Mode, считается стабильным в выпуске Node.js 20.13.0 (Iron LTS).',
    source: 'official', revision: '0d0efa47c2f2412cf76238f9900168c9e8427428', publishedAt: '2024-05-07',
    url: 'https://nodejs.org/en/blog/release/v20.13.0',
  },
  node22lts: {
    id: 'node-22-october', title: 'Node.js 22.11.0 (LTS)',
    text: 'Node.js 22.11.0 от 2024-10-29 переводит ветку 22.x в Active LTS под именем Jod.',
    source: 'official', revision: '4e0f2773ff9465148a654dd0a2c1668104c20fec', publishedAt: '2024-10-29',
    url: 'https://nodejs.org/en/blog/release/v22.11.0',
  },
  node22esm: {
    id: 'node-22-december', title: 'Node.js 22.12.0 (LTS)',
    text: 'Node.js 22.12.0 вышел 2024-12-03. В нём require(esm) для синхронных модулей включён по умолчанию в 22.x. Функция всё ещё экспериментальная.',
    source: 'official', revision: 'ccba1a1cc89fa57ef231ec74cf78baaf5e477621', publishedAt: '2024-12-03',
    url: 'https://nodejs.org/en/blog/release/v22.12.0',
  },
  node22warning: {
    id: 'node-22-january', title: 'Node.js 22.13.0 (LTS)',
    text: 'Node.js 22.13.0 опубликован 2025-01-07. Одно изменение в журнале выпуска: предупреждение о require(esm) теперь выводится при --trace-require-module. Статус Stable в тех же заметках объявлен для Permission Model.',
    source: 'official', revision: '48726ac59b20fe3a64eb68e9e15134a65f10e120', publishedAt: '2025-01-07',
    url: 'https://nodejs.org/en/blog/release/v22.13.0',
  },
  py313rc: {
    id: 'py-313-rc', title: 'Python 3.13.0rc1',
    text: 'Первый кандидат Python 3.13.0rc1 выпущен 2024-08-01. В этой редакции страницы финальный релиз планировали на 2024-10-01. Для предварительного выпуска не рекомендовали использование в рабочей среде.',
    source: 'official', revision: 'e4a3e786a5eb54edde84698909ed6ade4704c3ba', publishedAt: '2024-08-01',
    url: 'https://www.python.org/downloads/release/python-3130rc1/',
  },
  py313release: {
    id: 'py-313-october', title: 'Финальный Python 3.13.0',
    text: 'Стабильный Python 3.13.0 выпущен 2024-10-07. В свободнопоточной сборке (free-threaded) работу без GIL можно попробовать в экспериментальном режиме.',
    source: 'official', revision: '60403a5409ff2c3f3b07dd2ca91a7a3e096839c7', publishedAt: '2024-10-07',
    url: 'https://www.python.org/downloads/release/python-3130/',
  },
  py313whatsnew: {
    id: 'py-313-notes', title: 'Изменения в CPython 3.13',
    text: 'Python 3.13 вышел 2024-10-07. Свободнопоточный режим (free-threaded, без GIL) экспериментальный и по умолчанию выключен. Новый экспериментальный JIT-компилятор тоже по умолчанию выключен.',
    source: 'official', revision: '60403a5409ff2c3f3b07dd2ca91a7a3e096839c7', publishedAt: '2024-10-07',
    url: 'https://github.com/python/cpython/blob/60403a5409ff2c3f3b07dd2ca91a7a3e096839c7/Doc/whatsnew/3.13.rst',
  },
  py313mirror: {
    id: 'py-calendar-copy', title: 'Сохранённая копия записи из календаря',
    text: 'Карточка события: «Python 3.13.0. Финальный релиз, 2024-10-01». Запись перенесена из предварительного расписания и не сверена со страницей загрузки.',
    source: 'mirror', revision: 'fixture-calendar-v1', publishedAt: '2024-10-08',
    url: 'urn:release-engineer:fixture:py-calendar-copy:v1',
  },
  py314date: {
    id: 'py-314-announcement', title: 'Стабильный Python 3.14.0',
    text: 'Опубликован стабильный Python 3.14.0. Дата выпуска 2025-10-07.',
    source: 'official', revision: 'ebf955df7a89ed0c7968f79faec1de49f61ed7cb', publishedAt: '2025-10-07',
    url: 'https://www.python.org/downloads/release/python-3140/',
  },
  py314support: {
    id: 'py-314-feature-list', title: 'Ключевые изменения Python 3.14.0',
    text: 'Python 3.14: свободнопоточный Python (free-threaded, без GIL) получил официальную поддержку, см. PEP 779.',
    source: 'official', revision: 'ebf955df7a89ed0c7968f79faec1de49f61ed7cb', publishedAt: '2025-10-07',
    url: 'https://www.python.org/downloads/release/python-3140/',
  },
  py314combined: {
    id: 'py-314-notes', title: 'Изменения в CPython 3.14',
    text: 'Релиз CPython 3.14 состоялся 2025-10-07. В версии 3.14 свободнопоточный режим (free-threaded, без GIL) вышел из экспериментальной стадии и официально поддерживается.',
    source: 'official', revision: 'ebf955df7a89ed0c7968f79faec1de49f61ed7cb', publishedAt: '2025-10-07',
    url: 'https://github.com/python/cpython/blob/ebf955df7a89ed0c7968f79faec1de49f61ed7cb/Doc/whatsnew/3.14.rst',
  },
} as const satisfies Record<string, ReleaseDocument>;
