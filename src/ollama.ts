const ENDPOINT = 'http://127.0.0.1:11434';

function rethrowTimeout(error: unknown) {
  if (error instanceof Error && error.name === 'TimeoutError') {
    throw new Error('истёк срок ожидания Ollama', { cause: error });
  }
}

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
    rethrowTimeout(error);
    throw new Error('локальный сервер Ollama недоступен', { cause: error });
  }
  if (!response.ok) throw new Error(`Ollama HTTP ${response.status}`);
  try {
    return await response.json();
  } catch (error) {
    rethrowTimeout(error);
    throw error;
  }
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
