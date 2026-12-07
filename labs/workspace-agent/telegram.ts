import type { FinishedJob, NotificationOutcome } from './scheduler.ts';

interface TelegramOptions {
  token: string;
  chatId: string;
  fetch?: typeof globalThis.fetch;
}

export function createTelegramNotifier(options: TelegramOptions): (job: FinishedJob) => Promise<NotificationOutcome> {
  const { token, chatId, fetch = globalThis.fetch } = options;
  if (!/^\d{1,20}:[A-Za-z0-9_-]{1,128}$/.test(token)) throw new Error('Invalid Telegram bot token');
  if (!/^-?[1-9]\d{0,19}$/.test(chatId)) throw new Error('Use a numeric Telegram chat ID');
  const endpoint = 'https://api.telegram.org/bot' + token + '/sendMessage';

  return async (job) => {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(job.id)) return 'rejected';
    const status = job.status === 'succeeded' ? 'Проверка завершена успешно.' : 'Проверка завершилась с ошибкой.';
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text: status + ' Задание ' + job.id }),
      });
      const payload: unknown = await response.json();
      if (typeof payload === 'object' && payload !== null && 'ok' in payload) {
        if (response.ok && payload.ok === true) return 'sent';
        if ((response.ok || (response.status >= 400 && response.status < 500)) && payload.ok === false) return 'rejected';
      }
    } catch {
      // Transport errors may contain the token-bearing URL. Delivery may already have occurred.
      return 'ambiguous';
    }
    return 'ambiguous';
  };
}
