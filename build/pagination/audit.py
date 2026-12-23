"""Cross-reference HTML editorial blocks with text coordinates in the reader PDF."""
import sys,json,re
from collections import Counter,defaultdict
from html.parser import HTMLParser
from pathlib import Path
import pymupdf as pdf

def norm(s):return ''.join(c for c in s.casefold() if c.isalnum())

class Index(HTMLParser):
    def __init__(self):
        super().__init__(); self.stack=[];self.chapters=[]
    def handle_starttag(self,tag,attrs):
        cls=dict(attrs).get('class','').split()
        if tag=='section' and 'chapter' in cls:self.chapters.append([])
        if tag=='section' and 'colophon' in cls:self.chapters.append([])
        if not self.chapters or tag in ('br','img','hr','meta','input','wbr','link','col'):return
        kind={'h1':'title','h2':'heading','h3':'heading','pre':'code','figure':'figure','table':'table','tr':'row','ol':'list','ul':'list','li':'item','p':'paragraph','figcaption':'caption'}.get(tag)
        if tag=='div':
            if 'formula' in cls:kind='formula'
            if 'flow' in cls or 'ops-timeline' in cls:kind='figure'
            if set(cls)&{'note','warn','lab','check'}:kind='callout'
        if kind:self.stack.append((tag,kind,[]))
    def handle_data(self,data):
        for _,_,parts in self.stack:parts.append(data)
    def handle_endtag(self,tag):
        if self.stack and self.stack[-1][0]==tag:
            _,kind,parts=self.stack.pop();s=norm(''.join(parts))
            if s:self.chapters[-1].append((kind,s))

def audit(path):
    doc=pdf.open(path);index=Index();index.feed(Path(__file__).parents[1].joinpath('book.html').read_text())
    pages={};rows={};report=[];problems=[]
    for n,p in enumerate(doc):
        assert p.get_pixmap(matrix=pdf.Matrix(.15,.15)).samples and p.get_text().strip(),n
        lines=[]
        for block in p.get_text('dict',flags=0)['blocks']:
            for line in block['lines']:
                x,y,r,b=line['bbox'];s=norm(''.join(t['text'] for t in line['spans']))
                if s and 32<x<551 and 12<y<795:lines.append((round(y/3),x,s))
        rows[n]=sorted(lines);pages[n]=''.join(s for _,_,s in rows[n])
    # The reader replaces the HTML colophon with individual service pages.
    index.chapters.pop()
    starts=[c-1 for a,b,c in doc.get_toc() if a==1 and 9<=c<=220]+[220]
    # Correspondences between the editorial copy and the seed manuscript.
    anchors={'откнигикпервомуопыту':'С чего начать', 'входшагаibasegrowth':'Один шаг i',
             'узадачиагентачетырересурса':'Четыре бюджета','шагиотбесконечного':'Цикл и накопление ошибок',
             'влабораториииспользуютсязаданные':'В обоих опытах планировщик',
             'сборкашагделосрок':'Шаг из 18','сверкаопытасрублём':'Что изменил один рубль'}
    assert len(starts)==len(index.chapters)+1
    for ci,blocks in enumerate(index.chapters):
        span=range(starts[ci],starts[ci+1]);pool={i:pages[i] for i in span}
        # Index local anchors once. Column order and line wrapping can differ.
        def locate(s):
            if len(s)<4:return set()
            if len(s)<14:return {n for n,t in pool.items() if s in t}
            anchors=[s[i:i+13] for i in range(0,len(s)-12,6)]+[s[-13:]]
            scores={n:sum(a in t for a in anchors) for n,t in pool.items()}
            return {n for n,v in scores.items() if v and v==max(scores.values())}
        for kind,s in blocks:
            if s.startswith('сверкаопытасрублём'):
                if norm('Что изменил один рубль') not in pages[227]:problems.append(['missing-review',222])
                report.append([kind,ci,s[:32],[227]]);continue
            s=next((norm(t) for key,t in anchors.items() if s.startswith(key)),s)
            a=locate(s[:55]);b=locate(s[-55:]);common=a&b
            if common:found=[min(common)]
            elif a and b:found=[min(a),max(b)]
            else:found=sorted(locate(s))
            if kind=='title':found=[starts[ci]]
            if (not found or len(found)>1) and kind not in ('list','table','paragraph'):
                grams=[s[i:i+7] for i in range(0,len(s)-6,3)]
                scores={n:sum(g in t for g in grams) for n,t in pool.items()}
                if max(scores.values()) and (not found or found[0]>found[-1] or kind=='row'):
                    found=[max(scores,key=scores.get)]
            if not found:
                problems.append(['unmatched',kind,ci,s[:32]]);report.append([kind,ci,s[:32],None]);continue
            if kind=='paragraph' and len(found)==2 and found[1]==found[0]+1:
                # Count lines in both fragments by locating the actual boundary in the paragraph.
                left,right=found
                tail=pages[left][-13:];start=pages[right][:13]
                if tail in s and start in s:
                    before=s[:s.rfind(tail)+len(tail)];after=s[s.find(start):]
                    if before and after and (before in rows[left][-1][2] or after in rows[right][0][2]):
                        problems.append(['orphan',left-5,s[:36]])
            if len(found)>1 and found[0]!=found[-1] and kind not in ('table','paragraph','list'):
                problems.append([kind,ci,s[:32],found])
            report.append([kind,ci,s[:32],found])
    figures={n for k,c,t,where in report if k=='figure' for n in (where or [])}
    for k,c,t,where in report:
        if k=='caption' and not figures.intersection(where or []):problems.append(['caption',c,t])
        if k=='table' and where and len(where)>1 and c not in (28,29,31):problems.append(['table',c,t])
    for level,title,pos in doc.get_toc():
        if level<2 or not 9<=pos<=220:continue
        hits=doc[pos-1].search_for(title)
        if not hits:hits=doc[pos-1].search_for(title[:15])
        if not hits:problems.append(['missing-heading',title,pos]);continue
        y=hits[0].y1
        if y>620 and len({i for i,x,s in rows[pos-1] if 3*i>y-1})<3:problems.append(['heading',pos-6,title])
    for n in range(len(doc)-1):
        if n+1 in starts:continue
        raw=doc[n].get_text(clip=(35,46,555,796),sort=True).strip()
        if raw.endswith(':'):problems.append(['detached-intro',n-5,raw[-30:]])
        if 8<=n<219 and rows[n+1] and re.match(r'^1[.)] ',doc[n+1].get_text(clip=(35,46,555,796),sort=True).strip()):
            problems.append(['list-intro',n-5,raw[-30:]])
    print('All pages rendered:',len(pages),'blocks:',dict(Counter(x[0] for x in report)))
    print('unlocated:',dict(Counter(x[0] for x in report if not x[-1])))
    print('suspects:',len(problems),problems[:7])
    path.with_name('pagination.json').write_text(json.dumps(dict(blocks=report,problems=problems),ensure_ascii=False))
    if problems:raise ValueError('Проверьте переносы в pagination.json')

if __name__=='__main__':audit(Path(sys.argv[1]))
