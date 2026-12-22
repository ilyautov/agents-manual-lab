import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requestOllama } from '../src/ollama.ts';

test('Ollama одинаково сообщает о таймауте до и после заголовков, сохраняя ошибки HTTP и JSON', async t => {
  const deadline = new DOMException('deadline', 'TimeoutError');
  const fail = async () => { throw deadline; };
  const fetch = t.mock.method(globalThis, 'fetch', fail);
  const timeout = { message: 'истёк срок ожидания Ollama', cause: deadline };
  await assert.rejects(requestOllama('/api/tags'), timeout);
  const incomplete = new Response();
  t.mock.method(incomplete, 'json', fail);
  fetch.mock.mockImplementation(async () => incomplete);
  await assert.rejects(requestOllama('/api/tags'), timeout);
  fetch.mock.mockImplementation(async () => new Response('{', { status: 503 }));
  await assert.rejects(requestOllama('/api/tags'), /Ollama HTTP 503/u);
  fetch.mock.mockImplementation(async () => new Response('{'));
  await assert.rejects(requestOllama('/api/tags'), SyntaxError);
});
