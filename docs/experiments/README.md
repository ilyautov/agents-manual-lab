# Наблюдения к редакции про инженера релиза

Сохранённые результаты локальных моделей и инструкции по пересчёту.

| Файл | Данные | Команда проверки |
|---|---|---|
| `release-search-pilot.json` | первый интерфейс поиска Qwen, траектории с повторами чтения | сводка `npm run numbers` |
| `release-holdout-qwen.json`, `release-holdout-gemma.json` | два варианта поиска на одном корпусе, ответы, сиды, версии и расход | `node labs/release-engineer/observed.ts` |
| `release-feedback.json` | парные варианты ответа об ошибке редакции | сводка `npm run numbers` |
| `release-authority.json` | предложения публикации при разных инструкциях, эффект в имитации | сводка `npm run numbers` |
| `release-judge-qwen.json`, `release-judge-gemma.json` | оценки открытого пакета с вымышленными релизами | `node labs/eval-methods/judge.ts report docs/experiments/release-judge-qwen.json docs/experiments/release-judge-gemma.json` |
| `release-cutoff-qwen.json`, `release-cutoff-gemma.json` | парная проверка видимости свидетельств на датах релиза Go и SQLite | `node labs/release-cutoff/observed.ts` |
| `release-retrospective-qwen.json`, `release-retrospective-gemma.json` | поздние заметки SQLite с отличающимися датами события и публикации | `node labs/release-cutoff/retrospective.ts` |
| `release-incident-gemma.json` | выбор действий локальной Gemma в симуляции таймаута после выкладки | `node labs/release-incident/observed.ts` |
| `mt-bench-qwen.json`, `mt-bench-gemma.json` | наблюдения судей на одном срезе опубликованных человеческих оценок | `node labs/eval-methods/mt-bench.ts report docs/experiments/mt-bench-qwen.json` |

В первом интерфейсе поиск выбирал поле `action` из `read` и `finish`, при чтении отдельно задавал ID. Список показывал и уже прочитанные документы. Повторное чтение возвращало отказ. Во втором интерфейсе исполнитель сразу получает допустимые ID только непрочитанных документов и вариант завершения, если уже прочитал источник. Пилот использовал те же задачи и лимит. Одновременно обновились язык и формулировки системной инструкции, а также формат действия. Пилот и новые прогоны сопоставляют конфигурации целиком. Внутри нового прогона меняется только доступность метаданных индекса. Для слепой оценки переноса потребуется ещё один набор.

Живые прогоны измеряют выбор действия и ответ моделей. Публикация, порядок событий и внешний реестр моделируются. В тестовом пакете релизов нет человеческой калибровки. Публичные голоса MT-Bench относятся к другой задаче и другой рубрике.

Команда `node labs/eval-methods/selective-judge.ts` повторно использует сохранённые перестановки MT-Bench для сравнения покрытия, ошибок и нагрузки операторов при согласовании судей.
