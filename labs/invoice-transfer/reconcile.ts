type RequestedLine = { id: string; sku: string; quantity: number };
type PriceLine = { id: string; sku: string; unitPrice: number | null };
type InvoiceLine = RequestedLine & { unitPrice: number; amount: number };

export interface Request {
  id: string;
  issuedOn: string;
  lines: RequestedLine[];
}

export interface Specification {
  id: string;
  requestId: string;
  effectiveFrom: string;
  lines: PriceLine[];
}

export interface Approval {
  id: string;
  requestId: string;
  approvedOn: string;
  specificationId: string;
}

export interface Invoice {
  id: string;
  requestId: string;
  issuedOn: string;
  total: number;
  lines: InvoiceLine[];
}

export interface Bundle {
  request: Request;
  approval: Approval;
  specs: Specification[];
  invoice: Invoice;
}

type Issue = {
  code: 'document-id' | 'line-id' | 'date' | 'request' | 'revision' | 'empty' | 'duplicate' | 'sku' | 'quantity' | 'missing-price'
    | 'unit-price' | 'line-amount' | 'invoice-total';
  refs: string[];
  expected?: number;
  actual?: number;
};

const lineId = (doc: string, line: string) => `${doc}#${line}`;
const money = (n: number) => Number.isSafeInteger(n) && n >= 0;
const quantity = (n: number) => Number.isSafeInteger(n) && n > 0;

// Ссылки имеют форму документ#строка. Нумерация строк локальна для документа.
function distinctIds(rows: { id: string }[]) {
  const ids = rows.map(({ id }) => id);
  return ids.every((id) => typeof id === 'string' && id.trim() === id && id !== '' && !id.includes('#'))
    && new Set(ids).size === ids.length;
}

function calendarDay(value: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function reconcile({ request, approval, specs, invoice }: Bundle) {
  const issues: Issue[] = [];
  const documents = [request, approval, ...specs, invoice];
  if (!distinctIds(documents)) issues.push({ code: 'document-id', refs: documents.map((doc) => doc.id) });
  for (const doc of documents) {
    if ('lines' in doc && !distinctIds(doc.lines)) issues.push({ code: 'line-id', refs: [doc.id] });
    const date = 'issuedOn' in doc ? doc.issuedOn : 'approvedOn' in doc ? doc.approvedOn : doc.effectiveFrom;
    if (!calendarDay(date)) issues.push({ code: 'date', refs: [doc.id] });
  }
  // Не строим доказательства по неоднозначным ссылкам или датам.
  if (issues.length) {
    return {
      invoice: invoice.id, decision: 'hold', revision: null, issues, matches: [],
      totals: { stated: invoice.total, invoiceSubtotal: null, expectedSubtotal: null },
    };
  }
  const applicable = specs.filter(({ id }) => id === approval.specificationId);
  const spec = applicable.length === 1 ? applicable[0] : undefined;
  const authority = spec && spec.requestId === request.id && approval.requestId === request.id
    && request.issuedOn <= approval.approvedOn && approval.approvedOn <= invoice.issuedOn
    && spec.effectiveFrom <= invoice.issuedOn;
  if (invoice.requestId !== request.id) {
    issues.push({ code: 'request', refs: [invoice.id, request.id] });
  }
  if (!authority) issues.push({ code: 'revision', refs: [approval.id, approval.specificationId] });
  if (!invoice.lines.length) issues.push({ code: 'empty', refs: [invoice.id] });

  // Разрешён пропуск целого товара, количество выставленного товара делить нельзя.
  // Ветка проверки работает со строками выставленного счёта и не обещает сверку остатка поставки.
  const matches: string[][] = [];
  let expectedSubtotal: number | null = authority ? 0 : null;
  let invoiceSubtotal = 0;
  const seen = new Map<string, string>();
  for (const line of invoice.lines) {
    const ref = lineId(invoice.id, line.id);
    const previous = seen.get(line.sku);
    if (previous !== undefined) issues.push({ code: 'duplicate', refs: [previous, ref] });
    seen.set(line.sku, ref);
    const requested = request.lines.filter(({ sku }) => sku === line.sku);
    const prices = authority ? spec.lines.filter(({ sku }) => sku === line.sku) : [];
    const requestLine = requested.length === 1 ? requested[0] : undefined;
    const priceLine = prices.length === 1 ? prices[0] : undefined;
    const requestRef = requestLine ? lineId(request.id, requestLine.id) : request.id;
    const priceRef = priceLine ? lineId(spec!.id, priceLine.id) : approval.specificationId;
    const before = issues.length;

    if (!requestLine) issues.push({ code: 'sku', refs: [ref, requestRef] });
    if (!quantity(line.quantity) || (requestLine && line.quantity !== requestLine.quantity)) {
      issues.push({ code: 'quantity', refs: [ref, requestRef], expected: requestLine?.quantity, actual: line.quantity });
    }

    const price = priceLine?.unitPrice;
    if (authority && (price == null || !money(price))) {
      issues.push({ code: 'missing-price', refs: [ref, priceRef] });
    }
    if (price != null && money(price) && line.unitPrice !== price) {
      issues.push({ code: 'unit-price', refs: [ref, priceRef], expected: price, actual: line.unitPrice });
    }
    const amount = line.quantity * line.unitPrice;
    if (!money(line.unitPrice) || !money(amount) || !money(line.amount) || line.amount !== amount) {
      issues.push({ code: 'line-amount', refs: [ref], expected: amount, actual: line.amount });
    }
    invoiceSubtotal += line.amount;

    const expectedAmount = price == null || !requestLine ? null : requestLine.quantity * price;
    if (expectedSubtotal !== null) {
      expectedSubtotal = expectedAmount === null || !money(expectedAmount) || !money(expectedSubtotal + expectedAmount)
        ? null : expectedSubtotal + expectedAmount;
    }
    if (authority && previous === undefined && issues.length === before) {
      matches.push([ref, requestRef, priceRef, approval.id]);
    }
  }
  if (!money(invoice.total) || !money(invoiceSubtotal) || invoice.total !== invoiceSubtotal) {
    issues.push({ code: 'invoice-total', refs: [invoice.id], expected: invoiceSubtotal, actual: invoice.total });
  }
  return {
    invoice: invoice.id,
    decision: issues.length ? 'hold' : 'ready-for-review',
    revision: authority ? spec.id : null,
    issues,
    matches,
    totals: { stated: invoice.total, invoiceSubtotal, expectedSubtotal },
  };
}
