"""Paginate vector blocks of the approved reader without changing printed folios."""
from hashlib import sha256
from collections import Counter,defaultdict
import pymupdf as pdf
from check_flow import folder,base,check

assert sha256(base.read_bytes()).hexdigest()=='ac982474ab6dcb7fe527f88bdf4b9adf5109ebb4e2d8715767afb832c3cb101b'
src=pdf.open(base);book=pdf.open(base)
# Each boundary moves only a complete block, sometimes with its introduction.
# Negative direction: table continuation is appended to previous page.
# Positive direction: move the first rows onto the page with the rest.
joins={4:(-1,209),5:(-1,183),21:(-1,114),61:(-1,172),81:(1,669),
       83:(1,701),96:(-1,114),117:(1,648),132:(1,718),187:(1,620),
       189:(-1,139),194:(1,666)}
sections={}
for n,(direction,cut) in joins.items():
    page=src[n+6]
    head=next(r['rect'] for r in page.get_drawings() if r['rect'].x0<60 and abs(r['rect'].y0-54)<1 and r['rect'].width>45 and r['fill'] and r['fill'][0]<.2)
    sections[n]=head.y1
# Entries describe the end of the preceding and the start of the following page.
plan=defaultdict(list)
def add(dest,n,a,b,gap=0):plan[dest].append((n,a,b,gap))
def move(n,cut,end,next_end,gap=3):
    add(n,n,48,cut);add(n+1,n,cut,end);add(n+1,n+1,48,next_end,gap)
for n,(sign,cut) in joins.items():
    end={4:754,5:767,21:781,61:759,81:786,83:772,96:790,117:766,132:778,187:754,189:743,194:766}[n]
    after={4:767,5:792,21:748,61:755,81:790,83:752,96:790,117:762,132:706,187:773,189:785,194:789}[n]
    y=sections[n]
    if sign<0:
        if n in plan:plan[n].pop()
        add(n,n,209 if n==5 else 48,end);add(n,n+1,y,cut)
        add(n+1,n+1,cut,after)
    else:
        add(n,n,48,cut);add(n+1,n,cut,end);add(n+1,n+1,y,after)

# Keep questions 1–6 together, move the two truncated answers and their endings.
add(6,7,48,142); add(7,7,142,743)
move(153,704,790,690,0)
add(165,165,48,760);add(165,166,48,85);add(166,166,85,780)
add(167,167,48,785);add(167,168,48,70);add(168,168,70,744)
add(169,168,744,782);add(169,169,48,765)
move(144,704,742,788)

pending=[]
def show(p,n,clip,dest):
    if not src[n+5].get_text(clip=clip).strip() and clip.width<40:return
    pending.append((p.number,n,clip,dest))

mapping=defaultdict(list)
for n,parts in sorted(plan.items()):
    p=book[n+5]; x=book.get_new_xref();book.update_object(x,'<<>>');book.update_stream(x,b' ');p.set_contents(x)
    p.draw_rect(p.rect,color=None,fill=(.988235,.980392,.956863))
    for box in [(0,0,595,47),(0,47,34,797),(559,47,595,797),(0,797,595,842)]:
        show(p,n,pdf.Rect(box),pdf.Rect(box))
    total=sum(b-a+gap for _,a,b,gap in parts)
    scale=min(1,743/total)
    assert scale>.83,(n,scale)
    y=48
    for origin,a,b,gap in parts:
        y+=gap*scale
        clip=pdf.Rect(34,a,559,b)
        dest=pdf.Rect(0,0,525*scale,clip.height*scale)
        dest+=pdf.Rect((595-dest.width)/2,y,(595-dest.width)/2,y)
        show(p,origin,clip,dest)
        mapping[origin].append((n,clip,dest));y=dest.y1
    assert y<792

pieces=pdf.open()
for _,n,clip,_ in pending:
    pieces.insert_pdf(src,from_page=n+5,to_page=n+5,links=False,annots=False,final=0)
    pieces[-1].clip_to_rect(clip)
for index,(target,_,clip,dest) in enumerate(pending):
    book[target].show_pdf_page(dest,pieces,index,clip=clip,keep_proportion=False)

for n,changes in mapping.items():
    p=book[n+5]
    for link in p.get_links():
        r=link['from'];mid=(r.tl+r.br)/2
        for dest,clip,box in changes:
            if mid in clip:
                assert dest==n
                link['from']=r*clip.torect(box);p.update_link(link);break

for i,(level,title,pos,detail) in enumerate(src.get_toc(False)):
    n=pos-6
    if title=='Почему цикл while ломается':
        book.set_toc_item(i,title='Чего не хватает циклу без явных состояний')
        continue
    if n not in mapping or level==1:continue
    hits=src[pos-1].search_for(title)
    if not hits:continue
    for dest,clip,box in mapping[n]:
        if hits[0].tl in clip:
            top=(hits[0].tl*clip.torect(box)).y
            book.set_toc_item(i,kind=pdf.LINK_GOTO,pno=dest+6,to=pdf.Point(0,max(0,top-24)))
            break

file=folder.parents[1]/'out'/'Agents-reader.pending.pdf'
book.save(file,garbage=4,deflate=True,no_new_id=True)
result=pdf.open(file)
print('Pages:',sorted(plan))
def chars(t):return Counter(''.join(t.split()))
expected=sum((chars(src[n+5].get_text()) for n in plan),Counter())
for n,b in sections.items():expected.subtract(chars(src[n+6].get_text(clip=(34,48,559,b))))
actual=sum((chars(result[n+5].get_text()) for n in plan),Counter())
print('Lost:',(expected-actual).most_common(8),'extra:',(actual-expected).most_common(8))
assert expected==actual
check(file)
from audit import audit
audit(file)
result.close()
print('SHA-256',sha256(file.read_bytes()).hexdigest())
file.replace(file.with_name('Agents-reader.pdf'))
