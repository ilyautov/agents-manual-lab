import tempfile
import unittest
from pathlib import Path
import pymupdf as pdf
from source import parse_sections
from breaks import audit


class SplitTests(unittest.TestCase):
    def test_actual_page_breaks(self):
        cases = [
            ('heading', '<h2>Topic</h2><p>First second</p>', ['Topic','First','second'], ['Other']),
            ('code', '<pre>First second</pre>', ['First'], ['second']),
            ('callout', '<div class="warn"><p>First</p><p>second</p></div>', ['First'], ['second']),
            ('list-intro', '<p>First.</p><ul><li>second</li></ul>', ['First.'], ['second']),
            ('item', '<ul><li>First second</li></ul>', ['First'], ['second']),
            ('row', '<table><thead><tr><th>Name</th></tr></thead><tbody><tr><td>First second</td></tr></tbody></table>', ['Name','First'], ['second']),
            ('table-header', '<table><thead><tr><th>Name</th></tr></thead><tbody><tr><td>First</td></tr><tr><td>second</td></tr></tbody></table>', ['Name','First'], ['second']),
            ('orphan', '<p>First second third fourth</p>', ['First'], ['second','third','fourth']),
            ('widow', '<p>First second third fourth</p>', ['First','second','third'], ['fourth']),
        ]
        for rule,body,left,right in cases:
            with self.subTest(rule=rule), tempfile.TemporaryDirectory() as t:
                file=Path(t)/'proof.pdf'
                with pdf.open() as doc:
                    for lines in [left,right]:
                        page=doc.new_page()
                        for i,s in enumerate(lines):page.insert_text((65,100+i*18),s)
                    doc.save(file)
                result=audit(file,parse_sections('<section>'+body+'</section>'))
                self.assertIn(rule,[p['rule'] for p in result['issues']])
