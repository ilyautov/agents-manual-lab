const ENDPOINT = 'http://127.0.0.1:11434';

export async function requestOllama(path: string, body?: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(ENDPOINT + path, {
      redirect: 'error',
      signal: AbortSignal.timeout(30_000),
      ...(body === undefined ? {} : {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      }),
    });
  } catch (error) {
    const timeout = error instanceof Error && error.name === 'TimeoutError';
    throw new Error(timeout ? 'истёк срок ожидания Ollama' : 'локальный сервер Ollama недоступен');
  }
  if (!response.ok) throw new Error(`Ollama HTTP ${response.status}`);
  return response.json();
}

export async function inspectOllama(model: string) {
  const [tags, server] = await Promise.all([requestOllama('/api/tags'), requestOllama('/api/version')]) as [
    { models?: Array<{ name: string; digest?: string; size?: number }> }, { version?: string },
  ];
  const local = tags.models?.find((entry) => entry.name === model);
  if (!local?.size || !local.digest || /[:\-]cloud$/iu.test(model)) {
    throw new Error(`Нужна установленная локальная модель: ${model}`);
  }
  return { digest: local.digest, ollama: server.version ?? null };
}
