// В область подставляют идентификаторы из проверенного контекста доступа.
// По связанным данным эти идентификаторы могут указывать на человека.
export type Scope = { tenantId: string; subjectId: string };

export type Preference = { language: 'ru' | 'en'; channel: 'mail' | 'chat' };

export type Trace = Scope & {
  event: 'preference-stored' | 'preference-read';
  result: 'ok' | 'miss';
};

function ownValue(record: unknown, key: string): unknown {
  if (typeof record !== 'object' || record === null || Array.isArray(record)) return undefined;
  return Object.getOwnPropertyDescriptor(record, key)?.value;
}

export function projectScope(value: unknown): Scope {
  const tenantId = ownValue(value, 'tenantId');
  const subjectId = ownValue(value, 'subjectId');
  if (typeof tenantId !== 'string' || !/^T-[0-9]{3}$/.test(tenantId) ||
      typeof subjectId !== 'string' || !/^S-[0-9]{3}$/.test(subjectId)) {
    throw new Error('Некорректная область данных');
  }
  return { tenantId, subjectId };
}

export function projectPreference(payload: unknown): Preference {
  const language = ownValue(payload, 'language');
  const channel = ownValue(payload, 'channel');
  if ((language !== 'ru' && language !== 'en') || (channel !== 'mail' && channel !== 'chat')) {
    throw new Error('Некорректные настройки уведомлений');
  }
  return { language, channel };
}

export function projectTrace(scope: Scope, event: Trace['event'], result: Trace['result']): Trace {
  if ((event !== 'preference-stored' && event !== 'preference-read') || (result !== 'ok' && result !== 'miss')) {
    throw new Error('Некорректное событие трассы');
  }
  const { tenantId, subjectId } = projectScope(scope);
  return { tenantId, subjectId, event, result };
}
