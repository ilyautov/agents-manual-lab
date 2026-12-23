import tempfile,unittest
from pathlib import Path
import pymupdf as pdf
from source import parse_sections,print_sections,read_css

class PrintedSource(unittest.TestCase):
    def test_actionable_link_and_code(self):
        line="  if (ctx.policy?.eligible && !ctx.refundId && ctx.human !== 'rejected') return 'возврат положен, но не создан';"
        xml='<section><p><a href="https://example.org/lab.zip">Архив</a></p><pre>'+line.replace('&','&amp;')+'</pre></section>'
        with tempfile.TemporaryDirectory() as t:
            file=Path(t)/'test.pdf'
            print_sections(parse_sections(xml),file,read_css())
            with pdf.open(file) as d:
                self.assertIn(line,d[0].get_text())
                self.assertEqual(d[0].get_links()[0]['uri'],'https://example.org/lab.zip')
