import tempfile, subprocess, unittest
from pathlib import Path
import pymupdf as pdf
from source import print_sections, verify_pairs, parse_sections, read_css

def md(source):
    html=subprocess.check_output(['pandoc','-f','markdown+fenced_divs','-t','html5','--wrap=none'],input=source.encode()).decode()
    return parse_sections('<section id="test"><h1>Probe</h1>'+html+'</section>')

class TestFlow(unittest.TestCase):
    def test_real_svg_and_equation(self):
        source='<section id="real"><div class="formula"><div class="f">x = y + 1</div><p>Meaning of y in this formula.</p></div><figure><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 32"><rect width="120" height="24" fill="#ab3514"/></svg><figcaption>Caption for the red bar.</figcaption></figure></section>'
        with tempfile.TemporaryDirectory() as t:
            path=Path(t)/'intact.pdf'
            pairs=print_sections(parse_sections(source),path,read_css())
            self.assertEqual(len(verify_pairs(path,pairs)),2)
            for pair in pairs:
                with self.subTest(kind=pair['kind']),pdf.open(path) as doc:
                    target=Path(t)/(pair['kind']+'.pdf')
                    page=doc[0];rect=page.search_for(pair['second'])[0]
                    page.add_redact_annot(rect);page.apply_redactions()
                    doc.new_page().insert_text((70,90),pair['second']);doc.save(target)
                    with self.assertRaisesRegex(ValueError,pair['id']) as err:verify_pairs(target,pairs)
                    print('Actual pair split rejected:',err.exception)

    def test_reflow(self):
        css=read_css()+'\np {color:#ab1234;}'
        block='::: formula\n::: f\nX = Y\n:::\n\nUnique explanation for Y.\n:::\n'
        with tempfile.TemporaryDirectory() as t:
            file=Path(t)/'control.pdf'
            pages=[]
            for text in ('', 'Control sentence for reflow. '*340):
                info=print_sections(md(text+'\n\n'+block),file,css)
                pages.append(verify_pairs(file,info)[0]['page'])
                with pdf.open(file) as d:
                    self.assertTrue(any(s['color']==0xab1234 for b in d[-1].get_text('dict')['blocks'] for l in b.get('lines',[]) for s in l['spans']))
                    if text:self.assertTrue(any(p.search_for('Control sentence') for p in d))
            self.assertGreater(pages[1],pages[0]);print('Markdown reflow, CSS #ab1234:',pages)

    def test_separated(self):
        for kind in ['formula','figure']:
            with self.subTest(kind=kind),tempfile.TemporaryDirectory() as t:
                path=Path(t)/'split.pdf';doc=pdf.open()
                for i in range(2):
                    p=doc.new_page();p.insert_text((72,130),f'Object {i}');p.insert_text((72,175),f'Description {1-i}')
                doc.save(path)
                pair={'id':'pair-A','kind':kind,'first':'Object 0','second':'Description 0'}
                with self.assertRaisesRegex(ValueError,'pair-A') as e:verify_pairs(path,[pair])
                print('Correctly rejected:',e.exception)
