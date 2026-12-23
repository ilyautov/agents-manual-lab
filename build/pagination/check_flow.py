"""Acceptance checks against the actual reader, not the input Markdown."""
import sys, re, collections
from pathlib import Path
import pymupdf as pdf

folder=Path(__file__).resolve().parent
base=folder/'Agents-part-II-flow.pdf'
def check(file):
    old=pdf.open(base);new=pdf.open(file)
    def text(n):return ' '.join(new[n+5].get_text(sort=True).split())
    problems=[]
    for n in (4,5,21,61,81,83,96,117,132,187,189,194):
        header=' '.join(old[n+6].get_text(clip=(40,52,550,73),sort=True).split())
        if header and header in text(n) and header in text(n+1):problems.append(f'{n}: таблица {header[:24]}')
    for n in (153,167,168):
        first=' '.join(old[n+6].get_text(clip=(40,50,550,70),sort=True).split())
        if first and text(n+1).startswith(first):problems.append(f'{n+1}: одинокая строка {first[:24]}')
    assert not problems,problems
    for n in (177,178,179,181,182,193):
        header=' '.join(old[n+6].get_text(clip=(40,52,550,73),sort=True).split())
        assert header and header in text(n) and header in text(n+1),n
    for level,title,pos in new.get_toc():
        if level>1 and title=='Что поставить в магазин':assert pos==160
    assert 'Вопросы к команде' in text(6) and '6. На одном ли наборе' in text(6)
    assert len(new)==len(old)==230
    for i,p in enumerate(new):
        assert old[i].get_label()==p.get_label()
        assert sorted((l.get('page',-1),l.get('uri','')) for l in p.get_links())==sorted((l.get('page',-1),l.get('uri','')) for l in old[i].get_links()),i
    titles={'Почему цикл while ломается':'Чего не хватает циклу без явных состояний'}
    assert [[a,titles.get(t,t)] for a,t,n in old.get_toc()]==[x[:2] for x in new.get_toc()]
    print('PASS',len(new),'pages,',len(new.get_toc()),'bookmarks,',sum(len(p.get_links()) for p in new),'links')
if __name__=='__main__':check(sys.argv[1] if len(sys.argv)>1 else folder/'Agents-reader.pdf')
