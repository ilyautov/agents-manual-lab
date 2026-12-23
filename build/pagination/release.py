"""Create the illustrated edition and a separate coverless submission PDF."""
from pathlib import Path
import hashlib,json
import pymupdf as pdf

ROOT=Path(__file__).resolve().parents[2]
ART=ROOT/'assets/illustrations/first'
OUT=ROOT/'out'
book=json.loads((ROOT/'book.json').read_text())
source=OUT/book['pdfName']
audit=json.loads((OUT/'source-audit.json').read_text())
assert audit['sha256']==hashlib.sha256(source.read_bytes()).hexdigest() and not audit['issues']
original=pdf.open(source);doc=pdf.open(source)
groups=[('I','Устройство агента','Кто выбирает следующий шаг?',1,5),
        ('II','Надёжность и безопасность','Когда агенту пора остановиться?',6,10),
        ('III','Наблюдаемость и оценка','По каким следам можно восстановить ход работы?',11,13),
        ('IV','Архитектура и разработка','Какую часть работы вы оставите обычной программе?',14,19),
        ('V','Развитие и эксплуатация','Как узнать, стала ли новая версия лучше?',20,24)]
chapters=[(name,n-1) for level,name,n in doc.get_toc() if level==1][7:31]
starts=[chapters[i-1][1] for _,_,_,i,j in groups]
def shift(n):return n+sum(t<=n for t in starts)
fonts={'G':ART/'Golos-820.ttf',**{k:ROOT/f'fonts/NotoSans-{style}.ttf' for k,style in [('R','Regular'),('B','Bold'),('I','Italic')]}}
metrics={k:pdf.Font(fontfile=str(v)) for k,v in fonts.items()}
ink=(.094,.087,.071);rust=(.76,.20,.055);paper=(.988,.98,.957);dim=(.37,.355,.325)
def text(x,y,t,z,k='R',color=ink,right=False):
    w=metrics[k].text_length(t,fontsize=z)
    if right:x-=w
    assert 0<x and x+w<595,(x,t)
    page.insert_text((x,y),t,fontfile=str(fonts[k]),fontname='Rel'+k,fontsize=z,color=color)
def jump(rect,n):page.insert_link({'kind':pdf.LINK_GOTO,'page':n,'to':pdf.Point(0,0),'from':pdf.Rect(rect)})
page=doc[0];ref=doc.get_new_xref();doc.update_object(ref,'<<>>');doc.update_stream(ref,b' ');page.set_contents(ref)
page.draw_rect(page.rect,color=None,fill=paper)
text(28,40,'LLM на практике',16,'G');text(565,40,book['author'],16,'G',right=True)
page.draw_line((29,53),(565,53),color=ink)
for i,t in enumerate(book['title'].splitlines()):text(24,124+70*i,t,76,'G')
text(30,228,book['subtitle'],19,'B');page.draw_rect((511,143,565,197),color=None,fill=(1,.28,.065));text(527,181,'II',30,'G')
page.insert_image((0,247,595,842),filename=str(ROOT/book['coverImage']))
for n in reversed(starts):doc.new_page(pno=n,width=595,height=842)
labels=original.get_page_labels()
for k,(roman,title,question,first,last) in enumerate(groups):
    n=starts[k]+k;page=doc[n];page.draw_rect(page.rect,color=None,fill=paper)
    labels.extend([dict(startpage=n,prefix='Часть '+roman,firstpagenum=1),dict(startpage=n+1,style='D',firstpagenum=int(original[starts[k]].get_label()))])
    text(49,48,'ЧАСТЬ  '+roman,12,'G',rust);text(546,48,f'ГЛАВЫ  {first}–{last}',10,'B',dim,True)
    page.draw_line((49,63),(546,63),color=ink);text(47,122,title,min(39,494/metrics['G'].text_length(title,fontsize=1)),'G')
    text(49,158,question,15,'I',rust);page.insert_image((0,186,595,582.6667),filename=str(ART/f'{k+1}.jpg'))
    dy=min(33,149/(last-first))
    for j in range(first,last+1):
        name,target=chapters[j-1];y=701+dy*(j-(first+last)/2)
        text(49,y,f'{j:02d}',11,'B',rust);text(85,y,name,11.5);text(546,y,original[target].get_label(),11,'B',right=True)
        jump((46,y-15,550,y+6),shift(target))
    page.draw_line((49,798),(546,798),color=(.76,.73,.69),width=.8)
    text(49,818,'Инженерия AI-агентов',9,'B',dim);text(546,818,'Оглавление',9,'B',rust,True);jump((466,800,556,828),1)
    page=doc[1 if k<4 else 2];hit=page.search_for(title)[0];jump((49,hit.y0,540,hit.y1),n)
labels.sort(key=lambda d:d['startpage']);doc.set_page_labels(labels)
toc=[];in_part=False
for level,name,n in original.get_toc():
    if level==1:
        in_part=(name,n-1) in chapters
        if n-1 in starts:
            k=starts.index(n-1);toc.append([1,'Часть '+groups[k][0]+'. '+groups[k][1],n+k])
    toc.append([level+int(in_part),name,shift(n-1)+1])
doc.set_toc(toc,collapse=1)
doc.subset_fonts();doc.save(OUT/'Agents-first.pdf',garbage=3,deflate=True,no_new_id=True)
full=pdf.open(OUT/'Agents-first.pdf')
for i,p in enumerate(original):
    q=full[shift(i)]
    if i:assert q.get_text()==p.get_text() and q.get_label()==p.get_label(),i
    for l in p.get_links():
        assert any(t['from']==l['from'] and (t.get('page')==shift(l['page']) if 'page' in l else t.get('uri')==l['uri']) for t in q.get_links()),i
cover=full[0].get_pixmap(matrix=pdf.Matrix(2481/595,3508/842),colorspace=pdf.csRGB,alpha=False)
cover.set_dpi(300,300);cover.save(OUT/'Agents-cover.jpg',jpg_quality=92)
doc=pdf.open(OUT/'Agents-first.pdf');doc.delete_page(0)
doc.set_toc([[a,b,n-1] for a,b,n in toc],collapse=1)
doc.set_page_labels([{**l,'startpage':max(0,l['startpage']-1)} for l in labels]);doc.save(OUT/'Agents-Litres.pdf',garbage=3,deflate=True,no_new_id=True)
lit=pdf.open(OUT/'Agents-Litres.pdf')
assert len(lit)==len(full)-1 and full.get_toc()==[[a,b,c+1] for a,b,c in lit.get_toc()]
def targets(p,offset):return [(l['from'],l['page']+offset if 'page' in l else l['uri']) for l in p.get_links()]
for i,q in enumerate(lit):
    p=full[i+1]
    assert q.get_text()==p.get_text() and targets(q,1)==targets(p,0),i
    assert all(0<=l['page']<len(lit) for l in q.get_links() if 'page' in l)
    assert q.get_pixmap(matrix=pdf.Matrix(.32,.32)).digest==p.get_pixmap(matrix=pdf.Matrix(.32,.32)).digest,i
    if i>=3:assert q.get_label()==p.get_label()
print('PDF:',len(full),len(lit),'JPEG:',cover.width,cover.height,'bookmarks:',len(lit.get_toc()),'links:',sum(len(q.get_links()) for q in lit))
