import assert from 'node:assert/strict';
import { test } from 'node:test';
import { projectPreference, projectScope, projectTrace, type Trace } from '../labs/agent-data/ingress.ts';

const scope = { tenantId: 'T-101', subjectId: 'S-101' };
const payload = {
  language: 'ru',
  channel: 'chat',
  name: 'FIXTURE_NAME',
  contact: { email: 'test@example.invalid', phone: 'FIXTURE_PHONE' },
  message: { parts: [{ text: 'FIXTURE_RAW_TEXT' }] },
  tenantId: 'T-102',
  subjectId: 'S-102',
} as const;

test('в память проходит новая запись из разрешённых полей, без сырого ввода', () => {
  const preference = projectPreference(payload);
  assert.deepEqual(preference, { language: 'ru', channel: 'chat' });
  assert.notEqual(preference, payload);
  assert.deepEqual(projectPreference({ language: 'en', channel: 'mail' }), {
    language: 'en', channel: 'mail',
  });
});

test('произвольные значения в разрешённых полях отклоняются без эха', () => {
  const expected = { message: 'Некорректные настройки уведомлений' };
  for (const value of ['test@example.invalid', 'FIXTURE_RAW_TEXT', { text: 'FIXTURE_NESTED' }, 42]) {
    assert.throws(() => projectPreference({ language: value, channel: 'mail' }), expected);
    assert.throws(() => projectPreference({ language: 'ru', channel: value }), expected);
  }
});

test('вход с неполной или неподходящей структурой получает одно сообщение об ошибке', () => {
  const expected = { message: 'Некорректные настройки уведомлений' };
  const accessor = { channel: 'chat' };
  Object.defineProperty(accessor, 'language', { get: () => assert.fail('вызван геттер сырого поля') });
  for (const value of [undefined, null, 'FIXTURE_RAW_TEXT', [payload], { language: 'ru' }, Object.create(payload), accessor]) {
    assert.throws(() => projectPreference(value), expected);
  }
});

test('трасса проецирует проверенную область, событие и результат без исходного тела', () => {
  const trace = projectTrace({ ...payload, ...scope }, 'preference-stored', 'ok');
  assert.deepEqual(trace, { ...scope, event: 'preference-stored', result: 'ok' });
  assert.deepEqual(projectTrace(scope, 'preference-read', 'miss'), {
    ...scope, event: 'preference-read', result: 'miss',
  });
});

test('в трассу нельзя подставить произвольную строку вместо идентификатора или статуса', () => {
  const label = 'test@example.invalid';
  const scopeError = { message: 'Некорректная область данных' };
  const traceError = { message: 'Некорректное событие трассы' };
  assert.throws(() => projectScope({ ...scope, tenantId: label }), scopeError);
  assert.throws(() => projectTrace({ ...scope, subjectId: label }, 'preference-read', 'ok'), scopeError);
  assert.throws(() => projectTrace(scope, label as Trace['event'], 'ok'), traceError);
  assert.throws(() => projectTrace(scope, 'preference-read', label as Trace['result']), traceError);
});
