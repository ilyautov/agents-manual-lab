"""Validate actual printed rows against the ordered semantic units from Pandoc."""
from bisect import bisect_right
from collections import Counter
import hashlib, json, sys
from pathlib import Path
import pymupdf as pdf
from source import blocks, text, norm, parse_sections


def audit(file, sections):
    starts=[]; lines=[]; parts=[]; offset=0; issues=[]; evidence=[]
    def fail(rule,page,ident):
        issues.append(dict(rule=rule,page=page,block=ident))
    with pdf.open(file) as doc:
        count=len(doc)
        for page,p in enumerate(doc,1):
            if not p.get_text().strip():fail('blank',page,'page')
            for b in p.get_text('dict',flags=0)['blocks']:
                for line in b['lines']:
                    y=line['spans'][0]['origin'][1]
                    value=norm(''.join(s['text'] for s in line['spans']))
                    if value and 46<y<p.rect.height-47:
                        starts.append(offset);lines.append((page,y));parts.append(value);offset+=len(value)
        toc=doc.get_toc()
    stream=''.join(parts);cursor=0;counts=Counter()
    # In the full edition, skip the cover, contents and foreword using the first
    # chapter's actual bookmark. Synthetic regression cases need no front matter.
    first=sections[0].find('h1')
    if first is not None:
        first_page=next((n for level,t,n in toc if level==1 and norm(t)==norm(text(first))),1)
        cursor=next((s for s,(p,_) in zip(starts,lines) if p>=first_page),0)

    def record(kind,ident,i,j):
        counts[kind]+=1
        evidence.append([ident,kind,lines[i][0],lines[j][0]])
    def locate(el,kind,ident):
        nonlocal cursor
        token=norm(text(el));pos=stream.find(token,cursor) if token else -1
        if pos<0:
            raise ValueError(f'{ident}: missing {kind} after offset {cursor}: {token[:50]}')
        cursor=pos+len(token)
        i=bisect_right(starts,pos)-1;j=bisect_right(starts,cursor-1)-1
        record(kind,ident,i,j)
        p,q=lines[i][0],lines[j][0]
        if p!=q:
            if kind=='paragraph':
                for page in range(p,q+1):
                    if len({round(y) for n,y in lines[i:j+1] if n==page})<2:
                        fail('orphan' if page==p else 'widow',page,ident)
            else:fail(kind,p,ident)
        return i,j

    def visit(el,ident):
        tag=el.tag;cls=el.get('class','')
        leaf={'h1':'title','h2':'heading','h3':'heading','p':'paragraph','li':'item',
              'pre':'code','tr':'row','figcaption':'caption','strong':'label'}
        if tag in leaf:return locate(el,leaf[tag],ident)
        if tag.endswith('}svg'):return None  # image hash checked by verify_pairs
        kind={'ul':'list','ol':'list','figure':'figure','table':'table'}.get(tag)
        if cls in ('lab','note','check','warn'):kind='callout'
        if cls in ('flow','ops-timeline'):kind='diagram'
        if cls=='formula':kind='formula'
        children=[]
        for k,child in enumerate(el):
            span=visit(child,f'{ident}.{k}')
            if span:children.append(span)
        if not children:
            return locate(el,'content',ident) if norm(text(el)) else None
        i,j=children[0][0],children[-1][1];a,b=lines[i][0],lines[j][0]
        if kind:record(kind,ident,i,j)
        if tag=='table':
            hdr=el.find('thead');rows=el.findall('./tbody/tr')
            if a!=b:
                counts['continued-tables']+=1
                if len(rows)<3:fail('short-table',a,ident)
                for n in range(a+1,b+1):
                    page_text=''.join(t for (p,_),t in zip(lines,parts) if p==n)
                    if hdr is None or not page_text.startswith(norm(text(hdr))):fail('table-header',n,ident)
                    else:counts['repeated-headers']+=1
            if len(children)>1 and lines[children[1][0]][0]!=a:fail('empty-header',a,ident)
        elif kind and kind!='list' and a!=b:fail(kind,a,ident)
        return i,j

    for section in sections:
        prev=None;last=None
        for k,el in enumerate(blocks(section)):
            ident=f"{section.get('id','edition')}:{k}"
            span=visit(el,ident)
            if not span:continue
            i,j=span;page=lines[i][0]
            if el.tag in ('h1','h2','h3'):
                ys=[]
                for p,y in lines[j+1:]:
                    if p!=page:break
                    if not ys or y>ys[-1]+4:ys.append(y)
                    if len(ys)==3:break
                if len(ys)<3:fail('heading',page,ident)
            if prev is not None and prev.tag=='p':
                rule=None
                if el.tag in ('ol','ul'):rule='list-intro'
                elif prev.get('class')=='code-caption' or text(prev).endswith(':'):rule='intro'
                elif el.tag in ('table','figure','pre') or el.get('class') in ('sourceCode','formula','flow'):rule='block-intro'
                if rule:
                    counts[rule]+=1
                    if lines[last][0]!=page:fail(rule,page,ident)
            prev,last=el,j
    return dict(pages=count,sha256=hashlib.sha256(file.read_bytes()).hexdigest(),counts=dict(counts),issues=issues,blocks=evidence)

if __name__=='__main__':
    file=Path(sys.argv[1]);report=audit(file,parse_sections(Path('build/book.html').read_text()))
    print(report['counts']);print(len(report['issues']),report['issues'][:8]);file.with_suffix('.audit.json').write_text(json.dumps(report,ensure_ascii=False))
    sys.exit(bool(report['issues']))
