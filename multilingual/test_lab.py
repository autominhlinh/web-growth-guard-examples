"""Pure checks everywhere. Linux also exercises the real filesystem boundary."""
import contextlib
import io
import json
import os
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

from check import Sample, decision, inspect, main, sitemap_bytes

ORIGIN = 'https://example.invalid'
NS = 'http://www.sitemaps.org/schemas/sitemap/0.9'
INDEX = 'sitemap-index.xml'
ONE, TWO = 'sitemap-0.xml', 'sitemap-1.xml'


def xml(paths, index=False):
    root, item = ('sitemapindex', 'sitemap') if index else ('urlset', 'url')
    locs = ''.join(f'<{item}><loc>{loc}</loc></{item}>' for loc in paths)
    return f'<{root} xmlns="{NS}">{locs}</{root}>'.encode()


def data():
    files = {INDEX: xml([ORIGIN + '/' + part for part in [ONE, TWO]], True)}
    policy = dict(origin=ORIGIN, pages=[], sitemap=INDEX)
    links = {lang: f'{ORIGIN}/{lang}/' for lang in ['en', 'fr']}
    for i, (lang, url) in enumerate(links.items()):
        path = lang + '.html'
        files[[ONE, TWO][i]] = xml([url])
        policy['pages'].append(dict(file=path, url=url, canonical=url, language=lang,
                                    indexable=True, alternates=links))
        tags = ''.join(f'<link rel="alternate" hreflang="{k}" href="{v}">' for k, v in links.items())
        files[path] = (f'<html lang="{lang}"><head><title>Map</title>'
                       f'<link rel="canonical" href="{url}">{tags}</head></html>').encode()
    return policy, files


class Checks(unittest.TestCase):
    def setUp(self):
        self.policy, self.files = data()
        self.base = self.audit(self.files)

    def audit(self, files):
        return inspect(Sample(files), self.policy)

    def test_split_and_repaired(self):
        missing = {**self.files, TWO: xml([ORIGIN + '/elsewhere/'])}
        self.assertEqual(decision(self.base, self.audit(missing))['new'], ['SITEMAP_PAGE_MISSING'])
        self.assertEqual(decision(self.base, self.audit(self.files))['decision'], 'CLEAR')

    def test_one_part_and_flat(self):
        urls = [ORIGIN + '/en/', ORIGIN + '/fr/']
        self.files[ONE] = xml(urls)
        self.files[INDEX] = xml([ORIGIN + '/' + ONE], True)
        self.assertEqual(decision(self.base, self.audit(self.files))['decision'], 'CLEAR')
        self.policy['sitemap'] = ONE
        flat = self.audit(self.files)
        self.assertEqual(decision(flat, flat)['decision'], 'CLEAR')

    def test_never_follow_locations(self):
        for loc in ['https://other.invalid/sitemap-0.xml', ORIGIN + '/sub/sitemap-0.xml',
                    ORIGIN + '/sitemap-0.xml?x=1', ORIGIN + '/%2e%2e/sitemap-0.xml',
                    'file:///sitemap-0.xml', ORIGIN + '/sitemap-0.xml#part']:
            with self.subTest(loc=loc), self.assertRaisesRegex(ValueError, 'numbered'):
                sitemap_bytes(Sample({INDEX: xml([loc], True)}), INDEX, ORIGIN)

    def test_malformed_duplicate_and_oversize_index(self):
        item = ORIGIN + '/' + ONE
        for raw in [b'<!DOCTYPE x><x/>', b'<x>', xml([], True), xml([item, item], True),
                    xml([f'{ORIGIN}/sitemap-{i}.xml' for i in range(17)], True)]:
            with self.subTest(length=len(raw)), self.assertRaises((ValueError, ET.ParseError)):
                self.audit({**self.files, INDEX: raw})

    def test_missing_or_invalid_shard(self):
        for raw in [None, self.files[INDEX], xml([]), b'<bad/>', b'<!DOCTYPE x><x/>',
                    xml(['https://other.invalid/']), xml([f'{ORIGIN}/{i}' for i in range(5001)])]:
            files = self.files.copy()
            del files[ONE]
            if raw is not None:
                files[ONE] = raw
            with self.subTest(missing=raw is None), self.assertRaises(ValueError):
                self.audit(files)

    def test_size(self):
        with self.assertRaises(ValueError):
            Sample({'file': b'x' * (1024**2 + 1)})
        with self.assertRaises(ValueError):
            Sample(dict.fromkeys(range(17), b'x' * 1024**2))

    def test_bad_baseline(self):
        bad = self.audit({**self.files, 'fr.html': b'<html></html>'})
        with self.assertRaisesRegex(ValueError, 'Baseline'):
            decision(bad, self.base)

    def test_canonical_and_noindex(self):
        wrong = self.files['fr.html'].replace(b'/fr/', b'/en/', 1)
        result = decision(self.base, self.audit({**self.files, 'fr.html': wrong}))
        self.assertEqual(result['new'], ['CANONICAL_MISMATCH'])
        hidden = self.files['fr.html'].replace(b'<head>', b'<head><meta name="robots" content="noindex">')
        self.assertEqual(decision(self.base, self.audit({**self.files, 'fr.html': hidden}))['new'], ['NOINDEX'])

    def test_return_link(self):
        lost = self.files['fr.html'].replace(b'hreflang="en"', b'data-lang="en"')
        result = decision(self.base, self.audit({**self.files, 'fr.html': lost}))
        self.assertEqual(result['new'], ['HREFLANG_EXPECTED_MISMATCH', 'HREFLANG_RECIPROCITY'])

    @unittest.skipUnless(os.name == 'posix', 'Snapshot requires POSIX')
    def test_cli_paths(self):
        with tempfile.TemporaryDirectory() as tmp:
            policy = Path(tmp, 'policy.json')
            policy.write_text(json.dumps(self.policy), encoding='utf-8')
            good, candidate = Path(tmp, 'good'), Path(tmp, 'candidate')
            for root in [good, candidate]:
                root.mkdir()
                for path, raw in self.files.items():
                    (root / path).write_bytes(raw)

            def cli(code, text):
                out = io.StringIO()
                with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
                    self.assertEqual(main([policy, good, candidate]), code)
                self.assertIn(text, out.getvalue())

            cli(0, 'CLEAR')
            fr = candidate / 'fr.html'
            fr.write_bytes(fr.read_bytes().replace(b'lang="fr"', b'lang="es"', 1))
            cli(1, 'HTML_LANGUAGE_MISMATCH')
            fr.write_bytes(self.files['fr.html'])
            part = candidate / TWO
            part.write_bytes(xml([ORIGIN + '/other/']))
            cli(2, 'SITEMAP_PAGE_MISSING')
            part.unlink()
            cli(3, 'Cannot verify')
            part.symlink_to(good / TWO)
            cli(3, 'Cannot verify')
            part.unlink()
            part.write_bytes(self.files[TWO])
            cli(0, 'CLEAR')
            self.assertEqual((good / TWO).read_bytes(), self.files[TWO])


if __name__ == '__main__':
    unittest.main()
