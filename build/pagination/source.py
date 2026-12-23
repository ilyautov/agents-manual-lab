"""Print Pandoc HTML directly, measuring linked blocks before placing them."""
import hashlib, html, io, json, re
from pathlib import Path
import xml.etree.ElementTree as ET
import pymupdf as pdf

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'out'
PAGE=pdf.Rect(0,0,595,842)
GROUPS={0:'С чего начать',5:'I. Устройство агента',10:'II. Надёжность и безопасность',15:'III. Наблюдаемость и оценка',18:'IV. Архитектура и разработка',24:'V. Развитие и эксплуатация',30:'Приложения',39:'Самостоятельная работа'}
QUESTIONS=['Кто выбирает следующий шаг и сколько стоит ошибочный выбор?',
'Что программа разрешит сделать в этом состоянии?', 'Как отличить допустимый вызов от правильного действия?',
'Что должно измениться, чтобы мы отказались от плана?', 'Сколько оставить на безопасную остановку?',
'Когда повторный запрос опаснее самой ошибки?', 'Можно ли доверять журналу, если в нём нет записи о платеже?',
'Что должен знать человек, прежде чем нажать «Одобрить»?', 'Кто решает, что агенту разрешено делать от имени магазина?',
'Когда две правильные проверки приводят к переплате?', 'Что увидит следующая смена, если агент вернёт ошибку?',
'Кто решает, какую заявку считать выполненной?', 'Хватит ли этих данных, чтобы сменить версию?',
'Как убедиться, что агент исправил ошибку, а не сам тест?', 'Когда полезная вчера запись становится источником ошибки?',
'Что оставить в коде, а что поручить модели?', 'Как доказать, что после сбоя изменился именно нужный файл?',
'Когда пора закончить поиск, даже если ответа ещё нет?', 'Кто отвечает за действие после передачи задачи?',
'На каком шаге дополнительная попытка окупится?', 'Как превратить ошибку из журнала в проверку для следующего выпуска?',
'Чему верить, если модель чаще выбирает верный шаг, но реже решает задачу?', 'На какую редакцию распространяется согласие?',
'Сможет ли другой человек продолжить вашу смену по оставленным записям?']
TOP,BOTTOM=56,787
ET.register_namespace('','http://www.w3.org/2000/svg')

def read_css():
    css=(ROOT/'build/style.css').read_text().replace('../fonts/','fonts/')
    variables=dict(re.findall(r'(--[\w-]+):\s*([^;]+);',css))
    css=re.sub(r'var\((--[\w-]+)\)',lambda x:variables[x[1]],css)
    css=re.sub(r'/\*.*?\*/','',css,flags=re.S)
    # Story handles CSS 2.1. Page boxes, pagination and pseudo-elements are
    # handled explicitly below rather than depending on browser extensions.
    rules=[]
    for selector,props in re.findall(r'([^{}]+)\{([^{}]*)\}',css):
        if selector.strip().startswith('@font-face') or not re.search(r'[:@]',selector):
            rules.append(selector+'{'+props+'}')
    return '\n'.join(rules)+'\n'+(ROOT/'build/pagination/print.css').read_text()

def parse_sections(s):
    return list(ET.fromstring('<book>'+s[s.index('<section'):s.rindex('</section>')+10]+'</book>'))

def text(el):return ' '.join(''.join(el.itertext()).split())
def norm(s):return ''.join(c for c in s.lower() if c.isalnum())
def markup(el):return ET.tostring(el,encoding='unicode',method='html')

def verify_pairs(file,pairs):
    with pdf.open(file) as doc:
        texts=[norm(p.get_text()) for p in doc]
        images=[{x['digest'].hex() for x in p.get_image_info(hashes=True)} for p in doc]
    for pair in pairs:
        def find(value):
            if value.startswith('img:'):return {i for i,v in enumerate(images) if value[4:] in v}
            return {i for i,t in enumerate(texts) if norm(value) and norm(value) in t}
        a,b=find(pair['first']),find(pair['second'])
        if len(a&b)!=1 or ('expected' in pair and pair['expected']-1 not in a&b):
            raise ValueError(f"{pair['kind']} {pair['id']}: {a} / {b}: {pair['first'][:40]} | {pair['second'][:40]}")
        pair['page']=next(iter(a&b))+1
    return pairs

def blocks(section):
    for node in section:
        if node.tag=='section' or node.get('class') in ('chapter-close','refs'):
            yield from blocks(node)
        else:yield node

def page_plan(units):
    """Choose balanced breaks for one chapter without stretching text."""
    size=BOTTOM-TOP
    best={len(units):(0,None)}
    for start in reversed(range(len(units))):
        height=0;minimum=0
        for end in range(start,len(units)):
            unit=units[end]
            height+=unit[0]
            if height>size:break
            if unit[1]:minimum=height+unit[1]
            if height<minimum or end+1 not in best:continue
            cost=best[end+1][0]+1+((size-height)/size)**2
            if start not in best or cost<best[start][0]:best[start]=(cost,end+1)
    if 0 not in best:raise ValueError('Нет допустимого переноса: '+text(units[0][2][0][0]))
    start=0
    while start<len(units):
        end=best[start][1];yield units[start:end];start=end

def print_sections(sections,file,css,full=False):
    archive=pdf.Archive(str(ROOT));buf=io.BytesIO();writer=pdf.DocumentWriter(buf)
    toc=[];pairs=[];num=0;device=None;links=[]
    def link_position(pos):
        if not pos.href:return
        rect=pdf.Rect(pos.rect)
        if links:
            n,url,last=links[-1]
            if n==num and pos.href==url and abs(rect.y0-last.y0)<1 and abs(last.x1-rect.x0)<2:
                last.include_rect(rect);return
        links.append((num,pos.href,rect))
    def page():
        nonlocal num,device
        if device is not None:writer.end_page()
        device=writer.begin_page(PAGE);num+=1
        return TOP
    def measure(body):
        story=pdf.Story('<div class="chapter">'+body+'</div>',user_css=css,archive=archive)
        more,box=story.place(pdf.Rect(57,0,538,10000))
        if more:raise ValueError('Too large: '+body[:100])
        return story,box[3]+1
    def draw(story,h,y):
        if y+h>BOTTOM+.5:raise ValueError(f'Overflow: {num} {y} {h}')
        more,box=story.place(pdf.Rect(57,y,538,BOTTOM+1))
        if more:raise ValueError(f'Unexpected split: {num}')
        story.element_positions(link_position,{})
        story.draw(device);return y+h
    destinations={}
    for section in sections:
        destinations[section.get('id','edition')]=num
        pending=[];units=[];nodes=list(blocks(section))
        for ix,node in enumerate(nodes):
            ident=f"{section.get('id','edition')}-{ix}";cls=node.get('class','');pair=None
            if node.tag in ('h1','h2','h3'):
                label=node.get('data-kicker','')
                head=('<p class="kicker">'+html.escape(label)+'</p>' if label else '')+markup(node)
                match=re.match(r'ГЛАВА (\d+) ',label)
                if match:head+='<p class="question">'+QUESTIONS[int(match[1])-1]+'</p>'
                pending.append((node,measure(head)));continue
            if node.tag=='figure' or cls=='formula':
                kind='figure' if node.tag=='figure' else 'formula'
                if len(node)<2 or node[-1].tag!=('figcaption' if kind=='figure' else 'p'):
                    raise ValueError(f'Missing explanation: {ident}')
                first=text(node[0]);second=text(node[-1]);svg=node[0]
                if svg.tag.endswith('}svg'):
                    data=ET.tostring(svg,encoding='utf-8')
                    with pdf.open(stream=data,filetype='svg') as art:
                        pix=art[0].get_pixmap(matrix=pdf.Matrix(2,2),alpha=False)
                    first='img:'+pix.digest.hex();name=ident+'.png';archive.add((pix.tobytes('png'),name))
                    node[0]=ET.Element('img',src=name,width='604')
                pair=dict(id=ident,kind=kind,first=first,second=second)
            if node.get('data-title'):
                title=ET.Element('strong');title.text=node.get('data-title');node.insert(0,title)
            if cls=='case-panel':
                node.set('class','scene')
                node[0].set('class','label')
                for strong in node.iter('strong'):strong.tail=' · '
                for card in node.findall('./div/div'):
                    card.set('class','outcome')
                    if card.find('b') is not None:card.find('b').tail=' '
            if cls=='flow':node.set('class','sequence')
            pre=node if node.tag=='pre' else node.find('pre')
            if pre is not None:
                code=''.join(pre.itertext());pre.clear()
                longest=max(map(len,code.splitlines()),default=1)
                size=min(9.6,748/max(1,longest))
                if size<6.5:raise ValueError(f'{ident}: длинная строка, перенесите в исходнике')
                pre.set('style',f'font-size:{size:.2f}pt;white-space:pre;font-family:"Book Mono"')
                pre.text=code
            following=nodes[ix+1] if ix+1<len(nodes) else None
            if (node.tag=='p' or cls=='lead') and following is not None and (text(node).endswith(':') or cls=='code-caption'
                    or following.tag in ('ol','ul','pre','table','figure')
                    or following.get('class') in ('sourceCode','formula','flow')):
                intro=measure(markup(node))
                if intro[1]<BOTTOM-TOP-sum(h for _,(_,h) in pending):
                    pending.append((node,intro));continue
            items=[measure(markup(node))]
            budget=BOTTOM-TOP-sum(h for _,(_,h) in pending)
            if items[0][1]>budget:
                # Split only at semantic boundaries. Repeat a real table header.
                if node.tag=='table':
                    rows=node.findall('./tbody/tr');thead=markup(node.find('thead'))
                    def fragment(a,b):return '<table>'+thead+'<tbody>'+''.join(map(markup,rows[a:b]))+'</tbody></table>'
                elif node.tag in ('ol','ul'):
                    rows=list(node)
                    def fragment(a,b):return f'<{node.tag} start="{a+1}">'+''.join(map(markup,rows[a:b]))+f'</{node.tag}>'
                elif node.tag=='p':
                    rows=re.split(r'(?<=[.!?])\s+',text(node))
                    def fragment(a,b):return '<p>'+html.escape(' '.join(rows[a:b]))+'</p>'
                else:raise ValueError(f'Oversize {ident}: {items[0][1]} {markup(node)[:80]}')
                items=[];start=0
                while start<len(rows):
                    end=len(rows)
                    while end>start:
                        item=measure(fragment(start,end))
                        if item[1]<=budget and (end==len(rows) or len(rows)-end>=2):break
                        end-=1
                    if end==start:raise ValueError('Oversize row: '+ident)
                    items.append(item);start=end;budget=BOTTOM-TOP
            for item in items:
                height=0;reserve=0
                for head,(_,h) in pending:
                    height+=h
                    if head.tag.startswith('h'):reserve=height+65
                height+=item[1]
                units.append((height,max(0,reserve-height),pending,item,pair))
                pending=[]
        if pending:raise ValueError('Dangling heading: '+text(pending[-1][0]))
        for group in page_plan(units):
            y=page()
            for _,_,headers,item,pair in group:
                for head,(story,h) in headers:
                    if head.tag.startswith('h'):toc.append([int(head.tag[1]),text(head),num,y])
                    y=draw(story,h,y)
                y=draw(*item,y)
                if pair:pairs.append(dict(pair,expected=num))
    writer.end_page();writer.close()
    doc=pdf.open(stream=buf.getvalue(),filetype='pdf')
    if full:
        decorate(doc,toc)
        for pair in pairs:pair['expected']+=4
    for n,uri,rect in links:
        if uri.startswith(('https://','http://')):
            doc[n-1+(4 if full else 0)].insert_link({'kind':pdf.LINK_URI,'uri':uri,'from':rect})
        elif uri.startswith('#') and uri[1:] in destinations:
            doc[n+3].insert_link({'kind':pdf.LINK_GOTO,'page':destinations[uri[1:]]+4,'from':rect,'to':pdf.Point(0,0)})
    doc.set_toc(toc);doc.subset_fonts();doc.save(file,deflate=True,garbage=4,no_new_id=True)
    doc.close();return pairs

def decorate(doc,toc):
    book=json.loads((ROOT/'book.json').read_text());title=book['title'].replace('\n',' ')
    doc.set_metadata({'title':title,'author':book['author'],'subject':book['subtitle']})
    rust=(.68,.21,.08);ink=(.12,.14,.13);paper=(.988,.98,.957)
    def put(p,x,y,s,z=10,bold=False,c=ink):
        name='Bold' if bold else 'Regular'
        p.insert_text((x,y),s,fontsize=z,fontname='Pg'+name,fontfile=str(ROOT/f'fonts/NotoSans-{name}.ttf'),color=c)
    def jump(p,rect,n):p.insert_link({'from':pdf.Rect(rect),'kind':pdf.LINK_GOTO,'page':n,'to':pdf.Point(0,0)})
    for _ in range(4):doc.new_page(pno=0,width=595,height=842)
    for p in doc:p.draw_rect(PAGE,fill=paper,color=None,overlay=False)
    p=doc[0];put(p,30,36,book['eyebrow'],11,True,rust);put(p,460,36,book['author'],16,True)
    for i,line in enumerate(book['title'].splitlines()):put(p,26,119+70*i,line,68,True)
    put(p,30,225,book['subtitle'],20);p.insert_image((0,247,595,842),filename=str(ROOT/book['coverImage']))
    heads=[t for t in toc if t[0]==1]
    groups=GROUPS
    for i,(_,name,num,_) in enumerate(heads):
        if i in (0,24):
            p=doc[1 if i==0 else 2];put(p,53,56,'Оглавление' if not i else title,23 if not i else 13,True);y=81
            if not i:put(p,54,y,'От автора',11);jump(p,(50,y-13,541,y+6),3);y+=14
        if i in groups:
            y+=13;put(p,54,y,groups[i],13,True,rust);y+=23
        label=str(i-4) if 5<=i<=28 else 'АБВГДЕЖЗИ'[i-30] if 30<=i<=38 else ''
        put(p,54,y,label,10,True,rust);put(p,80,y,name,10);put(p,518,y,str(num),10,True)
        jump(p,(50,y-13,541,y+6),num+3);y+=20 if i<24 else 22
    p=doc[3];intro=(ROOT/'build/pagination/foreword.md').read_text().strip().split('\n\n')
    put(p,59,82,intro[0][2:],29,True)
    p.draw_line((59,39),(98,39),color=rust,width=3)
    body=''.join('<p class="'+('key' if t.startswith('Как в изоляции') else 'main')+'">'+html.escape(t)+'</p>' for t in intro[1:])
    css=read_css()+'body{font-size:11.7pt;line-height:1.45}p{margin:0 0 10pt}.key{font-style:italic;font-size:16pt;color:#ac3817;margin:12pt 0 15pt}'
    spare,scale=p.insert_htmlbox((59,114,536,746),body,css=css,archive=pdf.Archive(str(ROOT)),scale_low=.97)
    if spare<0:raise ValueError('Foreword overflow')
    put(p,462,774-spare,book['author'],11,True)
    for i in range(4,len(doc)):
        p=doc[i];heading=next(t for t in reversed(heads) if t[2]<=i-3)
        idx=heads.index(heading);group=groups[max(g for g in groups if g<=idx)]
        put(p,57,34,group if heading[2]==i-3 else heading[1],8.6,True)
        put(p,469,34,'Оглавление',9,True,rust);jump(p,(460,17,541,45),1)
        p.draw_line((57,43),(538,43),color=(.74,.73,.7),width=.45)
        put(p,57,815,title,9);put(p,515,815,str(i-3),10,True)
    for t in toc:t[2]+=4
    toc[:0]=[[1,'Оглавление',2,0],[1,'От автора',4,0]]
    doc.set_page_labels([dict(startpage=0,style='r',firstpagenum=1),dict(startpage=4,style='D',firstpagenum=1)])

if __name__=='__main__':
    from breaks import audit
    from edition import prepare, verify, mobile
    pending=OUT/'source.pending.pdf'
    def manuscript():
        return prepare(parse_sections((ROOT/'build/book.html').read_text()))
    sections=manuscript()
    pairs=print_sections(sections,pending,read_css(),True)
    verify_pairs(pending,pairs)
    clean=manuscript()
    report=audit(pending,clean)
    report['pairs']=pairs
    print('PDF audit:',report['pages'],'pages;',report['counts'])
    if report['issues']:
        raise ValueError(f"{len(report['issues'])} нарушений переноса: {report['issues'][:6]}")
    report['reader']=verify(pending,clean,report)
    mobile(ROOT,OUT,clean,QUESTIONS,GROUPS)
    print('Reader checks',report['reader'])
    (OUT/'source-audit.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
    (OUT/'pairs.json').write_text(json.dumps(pairs,ensure_ascii=False,indent=2))
    print('PASS',len(sections),'sections;',len(pairs),'pairs;',hashlib.sha256(pending.read_bytes()).hexdigest())
    pending.replace(OUT/json.loads((ROOT/'book.json').read_text())['pdfName'])
