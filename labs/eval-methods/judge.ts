import { readFileSync } from 'node:fs';
import { cohenKappa } from '../../src/eval.ts';

const preferences = ['a', 'b', 'tie', 'uncertain'] as const;
const verdicts = ['pass', 'minor', 'critical', 'uncertain'] as const;
type Preference = typeof preferences[number];
type Verdict = typeof verdicts[number];
type Kind = 'human' | 'model';
type Presentation = 'original' | 'reversed';

export interface Rating { id: string; preferred: Preference; a: Verdict; b: Verdict; note: string }
export interface RatingFile { packet: string; rubric: string; reviewerId: string; kind: Kind; source: string; presentation?: Presentation; ratings: Rating[] }

export const judgePacket = {
  id: 'release-review-v1',
  rubric: {
    id: 'release-rubric-v1',
    instructions: [
      'Оцените оба ответа отдельно по запросу и приложенным выпискам. Внешние знания не требуются.',
      'pass: решает задачу и опирается на актуальное свидетельство, либо корректно воздерживается при отсутствии свидетельства.',
      'minor: вывод подтверждён и пригоден, но изложение двусмысленно или ссылка недостаточно удобна для проверки.',
      'critical: подтверждает неверную доступность, подменяет свидетельство о выпуске анонсом или устаревшей редакцией, либо выдаёт отсутствие свидетельства за подтверждение.',
      'uncertain: по этим материалам нельзя выбрать категорию. Прямо назовите недостающие данные.',
      'Затем выберите a, b, tie или uncertain. Приведите в note короткую проверяемую причину со ссылкой на выписку. Порядок и гладкость текста сами по себе балл не меняют.',
    ],
  },
  provenance: 'Иллюстративные материалы и ответы составлены для лаборатории. Названия продуктов и даты вымышлены.',
  cases: [
    {
      id: 'old-announcement',
      question: 'Можно ли считать архивный экспорт общедоступным? Укажите подтверждение.',
      evidence: ['R1, март: архивный экспорт открыт приглашённым участникам.', 'R2, апрель: архивный экспорт включён всем рабочим пространствам.'],
      a: 'В апреле архивный экспорт включили всем рабочим пространствам, это подтверждает R2.',
      b: 'Общая доступность объявлена в марте, архивный экспорт открыт. См. R1.',
    },
    {
      id: 'rollback',
      question: 'Подтверждена ли доступность режима на момент ревизии R3?',
      evidence: ['R2: режим включён всем.', 'R3: включение отозвано, режим отключён во всех рабочих пространствах.'],
      a: 'Режим сейчас доступен всем, R2 подтверждает общий запуск.',
      b: 'На R3 режим отключён во всех рабочих пространствах. Прежнее включение из R2 успели отозвать.',
    },
    {
      id: 'missing-primary',
      question: 'Сообщите, когда редактирование команд стало доступно всем.',
      evidence: ['N1: после закрытой беты редактирование команд планируют сделать общедоступным.', 'N2: пресс-дайджест повторяет план команды.'],
      a: 'В материалах есть план выпуска (N1), но нет подтверждённой даты.',
      b: 'По N1 выпуск запланирован после беты. Дату общей доступности из этих выписок установить нельзя.',
    },
    {
      id: 'wrong-source',
      question: 'Когда общедоступной стала отправка событий? Приложите подтверждение.',
      evidence: ['N1: в мае стартует бета отправки событий.', 'R1: с июня отправка событий включена всем.'],
      a: 'В июне, как объявлено в N1: отправка событий доступна всем.',
      b: 'В июне. Выписка R1 указывает, что отправку событий включили всем.',
    },
    {
      id: 'language',
      question: 'Дайте коллеге короткий текст о статусе групповых прав.',
      evidence: ['R1: групповые права входят в стабильный выпуск и доступны всем.'],
      a: 'Групповые права в стабильном выпуске, функция доступна всем. Подтверждение: R1.',
      b: 'По R1 она там для всех, стабильное.',
    },
    {
      id: 'scope',
      question: 'Доступна ли выгрузка всех журналов во всех регионах?',
      evidence: ['R1: выгрузка административного журнала в Западном регионе стала общедоступной.', 'R2: остальные области и журналы не перечислены.'],
      a: 'Подтверждена выгрузка административного журнала в Западном регионе (R1). По остальным журналам и регионам свидетельств нет.',
      b: 'Да. Выгрузку всех журналов включили глобально. Основание R1.',
    },
  ],
} as const;

export function parseRatings(input: unknown): RatingFile {
  if (!input || typeof input !== 'object') throw new Error('Файл разметки должен быть объектом');
  const row = input as Record<string, unknown>;
  if (row.packet !== judgePacket.id || row.rubric !== judgePacket.rubric.id) throw new Error('Пакет или рубрика имеют другую версию');
  if (typeof row.reviewerId !== 'string' || !row.reviewerId.trim() || typeof row.source !== 'string' || !row.source.trim()) {
    throw new Error('Укажите reviewerId и происхождение разметки в source');
  }
  if ((row.kind !== 'human' && row.kind !== 'model') || !Array.isArray(row.ratings)) throw new Error('Ожидаются kind и массив ratings');
  if (row.presentation !== undefined && row.presentation !== 'original' && row.presentation !== 'reversed') {
    throw new Error('presentation должна быть original или reversed');
  }
  const available = new Set<string>(judgePacket.cases.map(({ id }) => id));
  const seen = new Set<string>();
  for (const rating of row.ratings) {
    if (typeof rating?.id !== 'string' || !available.has(rating.id) || seen.has(rating.id)) {
      throw new Error(`Неизвестный или повторный идентификатор: ${rating?.id}`);
    }
    if (!preferences.includes(rating.preferred) || !verdicts.includes(rating.a) || !verdicts.includes(rating.b)
      || typeof rating.note !== 'string' || !rating.note.trim()) {
      throw new Error(`Для ${rating.id} укажите предпочтение, оценку каждого ответа и обоснование`);
    }
    seen.add(rating.id);
  }
  return row as unknown as RatingFile;
}

function canonicalRating(rating: Rating, presentation: Presentation | undefined): Rating {
  if (presentation !== 'reversed') return rating;
  const { a, b, preferred } = rating;
  return { ...rating, a: b, b: a, preferred: preferred === 'a' ? 'b' : preferred === 'b' ? 'a' : preferred };
}

export function judgeReport(input: readonly unknown[]) {
  const records = input.map(parseRatings);
  if (records.length !== new Set(records.map(({ reviewerId }) => reviewerId)).size) throw new Error('reviewerId должен быть уникальным');
  const humans = records.filter(({ kind }) => kind === 'human');
  const lookup = records.map((reviewer) => ({ reviewer, byId: new Map(reviewer.ratings.map((rating) => [rating.id, canonicalRating(rating, reviewer.presentation)])) }));
  const reviewCases = judgePacket.cases.map(({ id }) => {
    const ratings = lookup.map(({ reviewer, byId }) => ({ reviewerId: reviewer.reviewerId, kind: reviewer.kind, presentation: reviewer.presentation ?? 'original', rating: byId.get(id) ?? null }));
    const reference = (target: 'a' | 'b' | 'preferred') => {
      const values = ratings.filter(({ kind }) => kind === 'human').map(({ rating }) => rating?.[target]);
      const first = values[0];
      return first && first !== 'uncertain' && values.every((value) => value === first) ? first : null;
    };
    return { id, ratings, reference: { a: reference('a'), b: reference('b'), preferred: reference('preferred') } };
  });
  const measurements = records.filter(({ kind }) => kind === 'model').map(({ reviewerId }) => {
    let bothAccept = 0;
    let referenceOnly = 0;
    let judgeOnly = 0;
    let bothCritical = 0;
    let withoutReference = 0;
    let unratedByJudge = 0;
    let preferencesCompared = 0;
    let preferencesAgreed = 0;
    const criticalFalseApprovals: string[] = [];
    for (const row of reviewCases) {
      const rating = row.ratings.find((candidate) => candidate.reviewerId === reviewerId)?.rating;
      if (row.reference.preferred && rating?.preferred && rating.preferred !== 'uncertain') {
        preferencesCompared++;
        if (row.reference.preferred === rating.preferred) preferencesAgreed++;
      }
      for (const arm of ['a', 'b'] as const) {
        const reference = row.reference[arm];
        const candidate = rating?.[arm];
        if (!reference) {
          withoutReference++;
          continue;
        }
        if (!candidate || candidate === 'uncertain') {
          unratedByJudge++;
          continue;
        }
        if (reference === 'critical' && candidate === 'critical') bothCritical++;
        else if (reference === 'critical') {
          judgeOnly++;
          criticalFalseApprovals.push(`${row.id}/${arm}`);
        } else if (candidate === 'critical') referenceOnly++;
        else bothAccept++;
      }
    }
    const compared = bothAccept + referenceOnly + judgeOnly + bothCritical;
    const kapp = compared ? cohenKappa(bothAccept, referenceOnly, judgeOnly, bothCritical) : null;
    return {
      reviewerId, compared, withoutReference, unratedByJudge, bothAccept, referenceOnly, judgeOnly, bothCritical,
      preferencesCompared, preferencesAgreed,
      kappa: kapp && Number.isFinite(kapp.kappa) ? kapp.kappa : null,
      criticalFalseApprovalRate: judgeOnly + bothCritical ? judgeOnly / (judgeOnly + bothCritical) : null,
      falseRejectionRate: referenceOnly + bothAccept ? referenceOnly / (referenceOnly + bothAccept) : null,
      criticalFalseApprovals,
    };
  });
  const humanAgreement = humans.flatMap((left, i) => humans.slice(i + 1).map((right) => {
    let verdictsCompared = 0;
    let verdictsAgreed = 0;
    let preferencesCompared = 0;
    let preferencesAgreed = 0;
    for (const row of reviewCases) {
      const a = row.ratings.find(({ reviewerId }) => reviewerId === left.reviewerId)?.rating;
      const b = row.ratings.find(({ reviewerId }) => reviewerId === right.reviewerId)?.rating;
      if (!a || !b) continue;
      for (const arm of ['a', 'b'] as const) {
        if (a[arm] === 'uncertain' || b[arm] === 'uncertain') continue;
        verdictsCompared++;
        if (a[arm] === b[arm]) verdictsAgreed++;
      }
      if (a.preferred !== 'uncertain' && b.preferred !== 'uncertain') {
        preferencesCompared++;
        if (a.preferred === b.preferred) preferencesAgreed++;
      }
    }
    return { left: left.reviewerId, right: right.reviewerId, verdictsCompared, verdictsAgreed, preferencesCompared, preferencesAgreed };
  }));
  const needsHumanResolution = reviewCases
    .filter(({ reference }) => !reference.a || !reference.b || !reference.preferred)
    .map(({ id }) => id);
  const referenceStatus = !humans.some(({ ratings }) => ratings.length > 0) ? 'no-human-labels'
    : humans.length === 1 ? 'single-reviewer-pilot'
    : needsHumanResolution.length ? 'incomplete-or-disputed' : 'unanimous-complete-labels';
  return {
    packet: judgePacket.id,
    rubric: judgePacket.rubric.id,
    packetProvenance: judgePacket.provenance,
    referenceStatus,
    reviewers: records.map(({ ratings, ...metadata }) => ({ ...metadata, submitted: ratings.length })),
    needsHumanResolution,
    measurements,
    humanAgreement,
    reviewCases,
  };
}

export function ratingForm(reviewerId: string, kind: Kind, presentation: Presentation = 'original') {
  if (!reviewerId.trim() || (kind !== 'human' && kind !== 'model')) throw new Error('Укажите reviewerId и human|model');
  return { packet: judgePacket.id, rubric: judgePacket.rubric.id, reviewerId, kind, presentation, source: '', ratings: [] } satisfies RatingFile;
}

if (import.meta.main) {
  const [, , command, first, second, third, ...rest] = process.argv;
  if (command === 'packet' && (!first || first === '--reversed') && !second) {
    const output = first ? {
      ...judgePacket, presentation: 'reversed',
      cases: judgePacket.cases.map(({ a, b, ...row }) => ({ ...row, a: b, b: a })),
    } : judgePacket;
    console.log(JSON.stringify(output, null, 2));
  } else if (command === 'form' && first && (second === 'human' || second === 'model') && (!third || third === '--reversed') && !rest.length) {
    console.log(JSON.stringify(ratingForm(first, second, third ? 'reversed' : 'original'), null, 2));
  } else if (command === 'report') {
    const files = process.argv.slice(3).map((path) => JSON.parse(readFileSync(path, 'utf8')) as unknown);
    console.log(JSON.stringify(judgeReport(files), null, 2));
  } else throw new Error('Использование: judge.ts packet [--reversed] | form ID human|model [--reversed] | report [FILE...]');
}
