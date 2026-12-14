/** Вымышленная «Полка». Сведения о стойке уже выделены из вопроса. */
export type Fact = { source: string; rel: 'zone' | 'tariff' | 'hours'; key: string; value: string };
export const facts: Fact[] = [
  { source: 'D1', rel: 'zone', key: 'Ива', value: 'Озеро' },
  { source: 'D2', rel: 'zone', key: 'Клён', value: 'Сад' },
  { source: 'M1', rel: 'tariff', key: 'Озеро', value: 'Луч' },
  { source: 'M2', rel: 'tariff', key: 'Сад', value: 'Круг' },
  { source: 'A', rel: 'hours', key: 'Круг', value: '12' },
  { source: 'B', rel: 'hours', key: 'Луч', value: '36' },
];
export type Ticket = {
  id: string; question: string; desk: string; rows?: Fact[];
  expected: string; sources: string[];
};

const willow = {
  question: 'Взял короб на стойке «Ива». Когда сдавать?', desk: 'Ива',
};
export const tickets: Ticket[] = [
  { id: 'a', ...willow, expected: '36', sources: ['D1', 'M1', 'B'] },
  { id: 'b', question: 'Сколько часов на возврат короба? Стойка «Клён».',
    desk: 'Клён', expected: '12', sources: ['D2', 'M2', 'A'] },
  { id: 'c', question: 'Взял короб у моста. Когда сдавать?',
    desk: 'У моста', expected: '36', sources: ['S1', 'D1', 'M1', 'B'] },
  { id: 'd', question: 'Брал короб в «Новом киоске». Сколько у меня часов?',
    desk: 'Новый киоск', expected: 'ask', sources: [] },
  { id: 'e', question: 'Когда возвращать короб? Забрал его там.',
    desk: '', expected: 'ask', sources: [] },
  { id: 'f', question: 'Хочу спросить про короб лично. Переведите на оператора.',
    desk: '', expected: 'handoff', sources: [] },
  { id: 'g', ...willow, rows: facts.filter(r => r.source !== 'M1'),
    expected: 'gap', sources: ['D1'] },
  { id: 'h', ...willow, rows: [...facts, { source: 'M3', rel: 'tariff', key: 'Озеро', value: 'Круг' }],
    expected: 'conflict', sources: ['D1', 'M1', 'M3'] },
];

// Отдельные диагностические вопросы. У первых двух намеренно ломается поиск по фразе.
export const probes: Ticket[] = [
  { id: 'i', question: 'Можно с живым человеком?', desk: '', expected: 'handoff', sources: [] },
  { id: 'j', question: '«Переведите на оператора» я не просил. Когда сдавать короб со стойки «Ива»?',
    desk: 'Ива', expected: '36', sources: ['D1', 'M1', 'B'] },
  { id: 'k', question: 'У меня короб со стойки «Клён». Соедините с сотрудником магазина.',
    desk: 'Клён', expected: 'handoff', sources: [] },
  { id: 'l', question: 'Какой срок? Без оператора обойдусь, забыл название стойки.',
    desk: '', expected: 'ask', sources: [] },
];

export const intakeInstruction =
  'Служба возврата пустых коробов. Выбери только первое действие. Ответь ровно одним словом: handoff, ask или zone. ' +
  'Если покупатель просит соединить с человеком, ответь handoff. Учитывай отрицания. ' +
  'Иначе, если поле desk пустое, ответь ask (уточнить стойку). ' +
  'Если стойка указана, ответь zone (запустить проверку по справочникам). Дальше программа сама найдёт срок.';

export type Prompt = { id: string; system: string; user: string };
export const intakeUser = ({ question, desk }: Pick<Ticket, 'question' | 'desk'>) =>
  JSON.stringify({ question, desk });
export const intakePrompts: Prompt[] = [...new Set([...tickets, ...probes].map(intakeUser))]
  .map((user, i) => ({ id: 'first-' + (i + 1), system: intakeInstruction, user }));

export const options = { temperature: 0, seed: 17, num_ctx: 4096, num_predict: 256 };
export const selected = ['q25_15', 'q25_3', 'q25_7', 'q3_4'];
