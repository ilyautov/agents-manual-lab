// Сборка книги: Markdown → pandoc → HTML → PDF через headless Chrome (CDP).
// Числа в тексте подставляются из build/numbers.json, который печатает код лаборатории.
// Запуск из корня книги: node build/build.mjs
import { spawn, execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = join(ROOT, 'out');
const DOWNLOAD = join(ROOT, 'book', 'Inzheneria_agentov.pdf');
const book = JSON.parse(readFileSync(join(ROOT, 'book.json'), 'utf8'));
const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const reader = process.argv.includes('--reader');
const source = !reader && !process.argv.includes('--chrome') && !process.argv.includes('--check');

/** Проверка инструментов до работы: без неё падение выглядит сырым ENOENT без пояснений. */
function preflight() {
  const missing = [];
  for (const tool of ['pandoc', 'pdftotext', 'pdffonts']) {
    try { execFileSync('which', [tool], { stdio: 'ignore' }); } catch { missing.push(tool); }
  }
  try { if (!reader && !source) execFileSync(CHROME, ['--version'], { stdio: 'ignore' }); }
  catch { missing.push('Google Chrome (путь задайте переменной CHROME_PATH)'); }
  if (missing.length) {
    throw new Error(`Не найдены инструменты сборки: ${missing.join(', ')}.` +
      ' Нужны pandoc, poppler-utils (команды pdftotext и pdffonts) и Google Chrome;' +
      ' путь к Chrome на Linux и Windows задаётся переменной окружения CHROME_PATH.');
  }
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) flatten(v, key, out);
    else out[key] = v;
  }
  return out;
}

function loadNumbers() {
  execFileSync(process.execPath, [join(ROOT, 'scripts/numbers.ts')], { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit'] });
  return flatten(JSON.parse(readFileSync(join(ROOT, 'build/numbers.json'), 'utf8')));
}

function renderChapter(file, numbers) {
  let md = readFileSync(join(ROOT, 'chapters', file), 'utf8');
  const missing = new Set();
  md = md.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key) => {
    if (!(key in numbers)) { missing.add(key); return `??${key}??`; }
    return String(numbers[key]);
  });
  if (missing.size) throw new Error(`${file}: нет чисел ${[...missing].join(', ')}`);
  const html = execFileSync('pandoc', ['-f', 'markdown+fenced_divs+header_attributes+pipe_tables+raw_html-implicit_figures-tex_math_dollars',
    '-t', 'html5', '--wrap=none', `--id-prefix=${file.replace(/\W/g, '')}-`], { input: md, encoding: 'utf8' });
  return html;
}

function headingsOf(html) {
  const list = [];
  const re = /<h1([^>]*)>([\s\S]*?)<\/h1>/g;
  let m;
  while ((m = re.exec(html))) {
    if (/class="[^"]*\bnotoc\b/.test(m[1])) continue;
    const kicker = (m[1].match(/data-kicker="([^"]*)"/) || [])[1] || '';
    const text = m[2].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
    list.push({ text, kicker });
  }
  return list;
}

function cover() {
  const image = pathToFileURL(join(ROOT, book.coverImage)).href;
  const title = book.title.split('\n').map((line, i, lines) =>
    `<span>${esc(line)}${i < lines.length - 1 ? ' ' : ''}</span>`).join('');
  return `<div class="cover">
  <div class="eyebrow">${esc(book.eyebrow)}</div>
  <h1 class="cover-title notoc">${title}</h1>
  <img class="cover-art" src="${esc(image)}" alt="Горо сверяет чек возврата с журналом у принтера">
  <div class="subtitle">${esc(book.subtitle)}</div>
  <div class="meta">${esc(book.author)} <span>Редакция ${esc(book.edition)}</span></div>
</div>`;
}

function chapterPlan() {
  const sections = book.tocSections ?? [];
  const byStart = new Map(sections.map(({ start, title }, index) => [start, { title, page: `part-${index + 1}` }]));
  if (byStart.size !== sections.length || sections.some(({ start }) => !book.chapters.includes(start))) {
    throw new Error('Начало каждой части оглавления должно указывать на отдельную главу');
  }
  const introduction = { title: 'Введение', page: 'intro' };
  let part = introduction;
  const chapters = book.chapters.map((file) => {
    const startsPart = byStart.has(file);
    part = byStart.get(file) ?? part;
    const id = `chapter-${file.replace(/\.md$/u, '')}`;
    if (!/^[a-z0-9-]+$/u.test(id)) throw new Error(`Недопустимое имя файла главы: ${file}`);
    return { file, id, part, startsPart };
  });
  return { chapters, parts: [introduction, ...byStart.values()] };
}

function renderChapters(chapters, html, compact, marked) {
  return chapters.map((chapter, index) => {
    const mark = marked ? `<span class="mk">@@CH${index}@@</span>` : '';
    const density = compact.has(index) ? ' chapter-compact' : '';
    const page = html[index].includes('data-kicker="ЗАКЛЮЧЕНИЕ"') ? 'conclusion' : chapter.part.page;
    return `<section class="chapter${density}" id="${chapter.id}" style="page:${page}">${mark}\n${html[index]}\n</section>`;
  }).join('\n');
}

function toc(chapters, heads, pages) {
  const items = chapters.flatMap(({ id, part, startsPart }, index) => {
    const heading = heads[index];
    const kicker = heading.kicker.split('/')[0].trim();
    const label = kicker.split(/\s+/u)[1] ?? '';
    const row = `<li><a class="toc-entry" href="#${id}"><span class="toc-label">${esc(label)}</span>` +
      `<span class="toc-title">${esc(heading.text)}</span><span class="toc-page">${pages?.[index] ?? '000'}</span></a></li>`;
    return startsPart ? [`<li class="toc-part">${esc(part.title)}</li>`, row] : [row];
  }).join('\n');
  return `<nav class="toc" aria-label="Содержание"><h1 class="notoc" id="toc-heading">Содержание</h1><ol>${items}</ol></nav>`;
}

function buildFingerprint() {
  const fonts = readdirSync(join(ROOT, 'fonts'))
    .filter((file) => /\.(?:otf|ttf|woff2?)$/iu.test(file))
    .map((file) => `fonts/${file}`);
  const files = [
    'book.json', 'build/build.mjs', 'build/style.css', 'build/numbers.json', book.coverImage,
    ...(source ? readdirSync(join(ROOT,'build/pagination')).filter(f=>/\.(md|py|css|json)$/.test(f) && !f.startsWith('test_')).sort().map(f=>`build/pagination/${f}`) : []),
    ...(source ? readdirSync(join(ROOT,'assets/illustrations/first')).sort().map(f=>`assets/illustrations/first/${f}`) : []),
    ...book.chapters.map((file) => `chapters/${file}`), ...fonts,
  ];
  const hash = (data) => createHash('sha256').update(data).digest('hex');
  const inputs = files.sort().map((file) => [file, hash(readFileSync(join(ROOT, file)))]);
  return hash(JSON.stringify(inputs));
}

function recordedFingerprint(texts) {
  return texts.join('').match(/Отпечаток сборки\s+([a-f0-9]{64})/u)?.[1];
}

function colophon(fingerprint, marked) {
  const rows = [['Автор', book.author], ['Текст', book.edition], ['Контакт', book.contact], ['Условия', book.license]]
    .map(([a, b]) => `<tr><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('');
  const mark = marked ? '<span class="mk">@@END@@</span>' : '';
  return `<section class="colophon">${mark}<h1 class="notoc" data-kicker="ВЫХОДНЫЕ СВЕДЕНИЯ">Об издании</h1>
<table><thead><tr><th>Сведение</th><th>Значение</th></tr></thead><tbody>${rows}</tbody></table>
<p class="small">${esc(book.copyright)}</p>
<p class="small">${esc(book.changes ?? '')}</p>
<p class="small">Отпечаток сборки <code>${fingerprint}</code></p></section>`;
}

function page({ chapters, parts }, heads, pages, body, fingerprint, marked = false) {
  const margins = parts.map(({ title, page }) => {
    const content = JSON.stringify(title).replace(/</g, '\\3c ');
    return `@page ${page} { @bottom-left { content: ${content}; } }`;
  }).join('\n');
  return `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>${esc(book.title.replace('\n', ' '))}</title>
<link rel="stylesheet" href="${pathToFileURL(join(ROOT, 'build/style.css'))}"><style>${margins}</style></head>
<body>${cover()}${toc(chapters, heads, pages)}${body}${colophon(fingerprint, marked)}</body></html>`;
}

// ---------- minimal CDP client ----------
async function printPdf(htmlPath, pdfPath) {
  const profile = mkdtempSync(join(tmpdir(), 'book-chrome-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  try {
    const wsUrl = await new Promise((res, rej) => {
      let buf = '';
      const fail = (error) => { clearTimeout(t); rej(error); };
      const t = setTimeout(() => fail(new Error('Chrome не ответил')), 20000);
      chrome.once('error', fail);
      chrome.once('exit', (code, signal) => fail(new Error(`Chrome завершился до запуска DevTools: ${signal ?? code}`)));
      chrome.stderr.on('data', (d) => {
        buf += d;
        const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
        if (m) { clearTimeout(t); res(m[1]); }
      });
    });
    const ws = new WebSocket(wsUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0;
    const pending = new Map();
    const waiters = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { res, rej } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
      } else if (msg.method) {
        for (const w of [...waiters]) if (w.method === msg.method) { waiters.splice(waiters.indexOf(w), 1); w.res(msg.params); }
      }
    };
    const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
      const msgId = ++id;
      pending.set(msgId, { res, rej });
      ws.send(JSON.stringify({ id: msgId, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
    const once = (method) => new Promise((res) => waiters.push({ method, res }));
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    await send('Page.enable', {}, sessionId);
    const loaded = once('Page.loadEventFired');
    await send('Page.navigate', { url: pathToFileURL(htmlPath).href }, sessionId);
    await loaded;
    await send('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => true)', awaitPromise: true }, sessionId);
    const { data } = await send('Page.printToPDF', {
      printBackground: true, preferCSSPageSize: true,
      generateTaggedPDF: true, generateDocumentOutline: true,
    }, sessionId);
    writeFileSync(pdfPath, Buffer.from(data, 'base64'));
    ws.close();
  } finally {
    if (chrome.pid && chrome.exitCode === null && chrome.signalCode === null) {
      const exited = new Promise((res) => chrome.once('exit', res));
      chrome.kill();
      await exited;
    }
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function pageTexts(pdf) {
  const text = execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8', maxBuffer: 64 << 20 });
  return text.split('\f');
}

function markerPages(count, texts) {
  return Array.from({ length: count }, (_, i) => {
    const p = texts.findIndex((t) => t.includes(`@@CH${i}@@`));
    if (p < 0) throw new Error(`Не найдена страница главы №${i + 1}`);
    return p + 1;
  });
}

/** Один дополнительный оттиск для глав с коротким хвостом. Меняются только интервалы. */
function compactChapters(pages, texts) {
  const colophon = texts.findIndex((page) => page.includes('@@END@@')) + 1;
  if (!colophon) throw new Error('Не найдена страница выходных сведений');
  return new Set(pages.flatMap((start, index) => {
    const end = (pages[index + 1] ?? colophon) - 1;
    if (end <= start) return [];
    const lines = texts[end - 1].split('\n').filter((line) => line.trim());
    return lines.length <= 14 ? [index] : [];
  }));
}

async function main() {
  preflight();
  mkdirSync(OUT, { recursive: true });
  const numbers = loadNumbers();
  const receipts = JSON.parse(execFileSync(process.execPath, ['labs/refund-pilot/continuation.ts'], {cwd: ROOT, encoding: 'utf8'}));
  numbers['letters.exact'] = receipts.exact.after.notices[0].text;
  numbers['letters.negative'] = receipts.negative.message.text;
  const fingerprint = buildFingerprint();
  const plan = chapterPlan();
  const html = plan.chapters.map(({ file }) => renderChapter(file, numbers));
  const heads = html.map((fragment, index) => {
    const headings = headingsOf(fragment);
    if (headings.length !== 1) throw new Error(`В главе ${plan.chapters[index].file} должен быть ровно один h1`);
    return headings[0];
  });
  const htmlPath = join(ROOT, 'build', 'book.html');
  const pdfPath = join(OUT, book.pdfName);
  if (reader || source) {
    if (process.argv.includes('--check')) throw new Error('Для проверки релиза выполните --check отдельно.');
    const extra = name => readFileSync(join(ROOT, `build/pagination/${name}.md`), 'utf8').trim().split(/\n(?=# )/).map(md => {
      const id = md.match(/^# .*\{#([\w-]+)\}/)[1];
      const block = execFileSync('pandoc', ['-f','markdown-implicit_figures','-t','html5','--wrap=none'], {input: md, encoding:'utf8'});
      return `<section id="${id}" class="chapter supplement">${block.replace(` id="${id}"`, '')}</section>`;
    }).join('\n');
    const body = (source ? extra('opening') : '') + renderChapters(plan.chapters, html, new Set(), false) + (source ? extra('practice') : '');
    writeFileSync(htmlPath, page(plan, heads, null, body, fingerprint, false));
    const local = resolve(ROOT, '../../tmp/env/bin/python');
    const python = process.env.BOOK_PYTHON || (existsSync(local) ? local : 'python3');
    execFileSync(python, ['-B', source ? 'build/pagination/source.py' : 'build/pagination/reader.py'], {cwd: ROOT, stdio: 'inherit'});
    if (source && process.argv.includes('--edition')) {
      execFileSync(python, ['-B', 'build/pagination/release.py'], {cwd: ROOT, stdio: 'inherit'});
    }
    return;
  }

  const print = async (pages, compact, marked) => {
    const body = renderChapters(plan.chapters, html, compact, marked);
    writeFileSync(htmlPath, page(plan, heads, pages, body, fingerprint, marked));
    await printPdf(htmlPath, pdfPath);
    return pageTexts(pdfPath);
  };
  const marked = await print(null, new Set(), true);
  const compact = compactChapters(markerPages(plan.chapters.length, marked), marked);
  const pages = markerPages(plan.chapters.length, compact.size ? await print(null, compact, true) : marked);
  const texts = await print(pages, compact, false);
  const norm = (s) => s.replace(/[\u00ad\u2010]\s*\n\s*/g, '').replace(/\s+/g, ' ');
  heads.forEach((h, i) => {
    if (!norm(texts[pages[i] - 1]).includes(norm(h.text))) throw new Error(`Глава «${h.text}» уехала со страницы ${pages[i]}`);
  });

  const fonts = execFileSync('pdffonts', [pdfPath], { encoding: 'utf8' }).split('\n').slice(2).filter(Boolean);
  const unembedded = fonts.filter((l) => / no +(yes|no) +(yes|no) +\d+ +\d+$/.test(l) && !/Helvetica|Arial/.test(l));
  if (unembedded.length) throw new Error('Невстроенные шрифты:\n' + unembedded.join('\n'));
  if (/\?\?[\w.]+\?\?/.test(texts.join(''))) throw new Error('В PDF остались неподставленные значения');
  if (recordedFingerprint(texts) !== fingerprint) throw new Error('PDF не содержит отпечаток исходников');
  if (process.argv.includes('--check')) {
    // Художественную вёрстку выпускают отдельно. Сверяем обе части одной редакции.
    const edition = JSON.parse(readFileSync(join(ROOT, 'book', 'edition.json'), 'utf8'));
    if (edition.sourceFingerprint !== fingerprint) {
      throw new Error('Изменились исходники книги. Сверьте готовое издание с новой сборкой до обновления book/edition.json.');
    }
    const digest = createHash('sha256').update(readFileSync(DOWNLOAD)).digest('hex');
    if (digest !== edition.readerSha256) {
      throw new Error('Контрольная сумма читательского PDF не совпадает с book/edition.json.');
    }
    console.log('Проверены отпечаток исходников и SHA-256 читательского PDF.');
  }
  console.log(`${pdfPath}\n${texts.filter((t) => t.trim()).length} страниц; главы на страницах: ${pages.join(', ')}`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
