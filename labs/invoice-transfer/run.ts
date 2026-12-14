import { readFileSync } from 'node:fs';
import { reconcile, type Approval, type Bundle, type Invoice, type Request, type Specification } from './reconcile.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8');

export function loadInvoice(control: boolean | 'third' = false): { documents: string[]; bundle: Bundle } {
  const input = control === 'third' ? 'invoice-43' : control ? 'invoice-control' : 'invoice';
  const docs = ['request', 'spec-v1', 'spec-v2', 'approval', input].map(fixture);
  const [request, old, current, approval, invoice] = docs.map((doc) => JSON.parse(doc));
  return {
    documents: docs,
    bundle: { request: request as Request, specs: [old as Specification, current as Specification],
      approval: approval as Approval, invoice: invoice as Invoice },
  };
}

export function correctInvoice(bundle: Bundle): Bundle {
  return { ...bundle, invoice: {
    ...bundle.invoice,
    id: 'INV-41-corrected',
    total: 40000,
    lines: [
      { id: 'i1', sku: 'A', quantity: 2, unitPrice: 10000, amount: 20000 },
      { id: 'i2', sku: 'B', quantity: 1, unitPrice: 20000, amount: 20000 },
    ],
  } };
}

async function chat(documents: string[]) {
  const model = 'qwen2.5:3b';
  const response = await fetch('http://127.0.0.1:11434/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model, stream: false, options: { temperature: 0, seed: 17, num_predict: 600 },
      messages: [{ role: 'user', content:
        'Можно ли передать счёт сотруднику на согласование оплаты? Назови решение, расхождения и строки источников. Все цены в копейках. Можно пропустить целый товар. Для выставленного товара требуется полное количество из заявки в одной строке.\n\n' +
        documents.join('\n\n') }],
    }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error(`Локальная Ollama вернула HTTP ${response.status}`);
  const result = await response.json() as { model?: string; message?: { content?: string } };
  if (typeof result.message?.content !== 'string' || !result.message.content.trim()) {
    throw new Error('Локальная модель вернула пустой черновик');
  }
  return { model: result.model ?? model, draft: result.message.content };
}

if (import.meta.main) {
  const [command, variant, ...rest] = process.argv.slice(2);
  if (rest.length || (variant !== undefined && (command !== 'check' || variant !== 'control')) ||
      !command || !['start', 'check', 'control', 'compare'].includes(command)) {
    console.error('Из корня репозитория. npm run invoice -- start|compare|control|check [control]');
    process.exitCode = 2;
  } else {
    try {
      if (command === 'control' || variant === 'control') {
        const inputs = [loadInvoice(true).bundle, loadInvoice('third').bundle];
        console.log(JSON.stringify(command === 'control' ? inputs : inputs.map(reconcile), null, 2));
      } else {
        const { documents, bundle } = loadInvoice();
        if (command === 'start') console.log(documents.join('\n'));
        else if (command === 'compare') {
          const draft = await chat(documents);
          console.log(JSON.stringify({ ordinaryChat: draft, verified: { ...draft, report: reconcile(bundle) } }, null, 2));
        } else {
          console.log(JSON.stringify(reconcile(bundle), null, 2));
        }
      }
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    }
  }
}
