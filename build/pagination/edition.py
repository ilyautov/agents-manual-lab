"""Shared back matter, reader invariants and standalone reflowable edition."""
import base64,html,json,re,xml.etree.ElementTree as ET
import pymupdf as pdf

TOPICS={
    'A2A: исполнители и делегирование':[19,24], 'Atlas: передача смены':[21,23,24],
    'Backoff и jitter':[6,10], 'Bootstrap-интервал':[13], 'Circuit breaker':[6],
    'CLI: прерывание и продолжение':[17], 'DAG и критический путь':[10],
    'HITL: решение сотрудника':[8], 'MCP: контракты инструментов':[3,14],
    'Pass@k и pass^k':[1,12], 'Replay: восстановление по журналу':[7,17],
    'Workflow: выбор архитектуры':[1,16], 'Бюджеты и резерв':[5,16],
    'Версия объекта и согласие':[8,9,23], 'Гонки и блокировки':[10],
    'Доверие к оценщику':[13], 'Журнал событий':[7,11], 'Запись после сбоя':[6,7,23],
    'Идемпотентность':[3,6,7,10], 'Инструменты и полномочия':[3,9],
    'Источники и дата среза':[18,23], 'Калибровка уверенности':[13],
    'Каскад моделей':[20,22], 'Квитанция и сверка эффекта':[7,21],
    'Код: проверка изменений':[14,17], 'Конечный автомат':[2], 'Контекст и память':[15],
    'Модель угроз':[9], 'Наблюдаемость и трассы':[11,21], 'Неизвестный исход':[6,7],
    'Остановка и передача человеку':[5,8], 'Оценка стоимости задачи':[5,12],
    'Параллельные вызовы':[10], 'Песочница':[9,14], 'Планирование':[4],
    'Повтор и срок защиты ключа':[6,7], 'Проверка результата':[11,12,13],
    'Регрессионные проверки':[13,21], 'Сравнение версий':[13,22],
    'Таймаут':[6], 'Удаление сведений из памяти':[15], 'Цикл агента':[1,2]}

def text(el):return ''.join(el.itertext())

def prepare(sections):
    ids={e.get('id'):e for e in sections}
    chapters={int(m[1]):e for e in sections if (m:=re.match(r'ГЛАВА (\d+)',e.find('h1').get('data-kicker','')))}
    index=ids['subject-index']
    for a,b in [(0,21),(21,len(TOPICS))]:
        table=ET.SubElement(index,'table');head=ET.SubElement(ET.SubElement(table,'thead'),'tr')
        for name in ('Понятие','Главы'):ET.SubElement(head,'th').text=name
        body=ET.SubElement(table,'tbody')
        for term,nums in list(TOPICS.items())[a:b]:
            row=ET.SubElement(body,'tr');ET.SubElement(row,'td').text=term
            cell=ET.SubElement(row,'td')
            for k,num in enumerate(nums):
                link=ET.SubElement(cell,'a',href='#'+chapters[num].get('id'));link.text=str(num)
                if k+1<len(nums):link.tail=',    '
    # Keep native paragraphs in the two layouts, including cross-references.
    for n,key,desc in [(7,'chapter-21-runtime-research','Как исполнитель переживает сбой, подробнее разобрано в приложении Ж.'),
                       (15,'chapter-19-memory-architectures','Сравнение способов хранения памяти см. в приложении Д.'),
                       (17,'chapter-22-agent-runtime-audits','Сопоставить реализацию с другими исполнителями можно в приложении З.')]:
        link=ET.SubElement(ET.SubElement(chapters[n],'p'),'a',href='#'+key);link.text=desc
    return sections

def verify(file,sections,report):
    doc=pdf.open(file);links=[l for page in doc for l in page.get_links()]
    urls={a.get('href') for s in sections for a in s.iter('a') if a.get('href','').startswith('http')}
    actual={l['uri'] for l in links if 'uri' in l}
    if urls!=actual:raise ValueError(f'URL mismatch: {urls^actual}')
    if not any(t.endswith('/v1.8/02-Agents.zip') for t in actual):raise ValueError('Missing archive')
    if any(not 0<=l['page']<len(doc) for l in links if 'page' in l):raise ValueError('Broken destination')
    chapters=[n-1 for level,title,n in doc.get_toc() if level==1][2:]
    expected={s.get('id'):p for s,p in zip(sections,chapters,strict=True)}
    if expected['coupon']+1!=expected['observations'] or expected['observations']+1!=expected['coupon-key']:raise ValueError('Exercise order')
    for i,s in enumerate(sections):
        targets={expected[a.get('href')[1:]] for a in s.iter('a') if a.get('href','').startswith('#') and text(a).strip()}
        pages=range(chapters[i],chapters[i+1] if i+1<len(chapters) else len(doc))
        actual_targets={l['page'] for j in pages for l in doc[j].get_links() if 'page'in l}
        if targets-actual_targets:raise ValueError((s.get('id'),targets-actual_targets))
    codes=[x for x in report['blocks'] if x[1]=='code']
    for item,pre in zip(codes,(pre for s in sections for pre in s.iter('pre')),strict=True):
        # PDF extraction omits blank lines. Preserve every other character,
        # including leading whitespace and newlines immediately after return.
        src='\n'.join(z for z in text(pre).splitlines() if z.strip())
        if src not in doc[item[2]-1].get_text():raise ValueError(f'Code changed on PDF page {item[2]}')
    return dict(urls=len(actual),listings=len(codes),terms=len(TOPICS),links=len(links))

def mobile(root,out,sections,questions,groups):
    book=json.loads((root/'book.json').read_text());esc=html.escape
    title=esc(book['title'].replace('\n',' '));img=base64.b64encode((root/book['coverImage']).read_bytes()).decode()
    css=(root/'build/pagination/mobile.css').read_text()
    parts=[f'<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{title}</title><style>{css}</style><body><header><b>{esc(book["author"])}</b><h1>{title}</h1>{esc(book["subtitle"])}<img src="data:image/png;base64,{img}" alt="Рука над кнопкой"></header><nav id="contents"><h2>Оглавление</h2><a href="#foreword">От автора</a>']
    for i,s in enumerate(sections):
        s.set('id',s.get('id','edition'))
        if i in groups:parts.append('<h3>'+groups[i]+'</h3>')
        num=f'{i-4}. ' if 5<=i<=28 else ''
        parts.append(f'<a href="#{s.get("id")}">{num}{esc(text(s.find("h1")))}</a>')
    parts.append('</nav><section id="foreword"><h1>От автора</h1>')
    for t in (root/'build/pagination/foreword.md').read_text().strip().split('\n\n')[1:]:
        parts.append('<p><em class="question">'+esc(t)+'</em></p>' if t.startswith('Как в изоляции') else '<p>'+esc(t)+'</p>')
    parts.append('<p><strong>'+esc(book['author'])+'</strong></p></section>')
    for s in sections:
        head=s.find('h1');label=head.get('data-kicker','');head.attrib.pop('id',None)
        if match:=re.match(r'ГЛАВА (\d+) ',label):
            for k,start in enumerate((1,6,11,14,20),1):
                if int(match[1])==start:
                    plate=base64.b64encode((root/f'assets/illustrations/first/{k}.jpg').read_bytes()).decode()
                    parts.append(f'<header><h2>{esc(groups[start+4])}</h2><img alt="" src="data:image/jpeg;base64,{plate}"></header>')
        if label:
            kicker=ET.Element('small');kicker.text=label;s.insert(0,kicker)
        if match:=re.match(r'ГЛАВА (\d+)',label):
            question=ET.Element('em',{'class':'question'});question.text=questions[int(match[1])-1];s.insert(2,question)
        for pre in s.iter('pre'):
            value=text(pre);pre.clear();pre.text=value
        body=ET.tostring(s,encoding='unicode',method='html')
        # Tables and diagrams scroll locally, never forcing a wide page.
        body=re.sub(r'(<(?:table|svg)\b.*?</(?:table|svg)>)',r'<div class="scroll">\1</div>',body,flags=re.S)
        parts.extend((body,'<a href="#contents">К оглавлению ↑</a>'))
    parts.append('</body></html>');(out/'Agents-mobile.html').write_text('\n'.join(parts))
