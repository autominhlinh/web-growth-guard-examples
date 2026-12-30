"""Compare two exports under one reviewed policy. Never request a URL."""
import json
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET

from web_growth_guard import __version__
from web_growth_guard.core import (
    MAX_FILE, MAX_TOTAL, Snapshot, audit_snapshot, checked_url, compare,
    parse_sitemap, validate_manifest,
)

NS = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
MAX_PARTS = 16
MAX_URLS = 5000


def needed(ok, message):
    if not ok:
        raise ValueError(message)


def sitemap_bytes(source, name, origin):
    """Accept a urlset or one level of numbered Astro files at the site root."""
    raw = source.read(name)
    text = raw.decode('utf-8-sig')
    needed(not re.search(r'<!\s*(DOCTYPE|ENTITY)', text, re.I), 'Unsupported XML declaration')
    root = ET.fromstring(text)
    if root.tag == NS + 'urlset':
        parse_sitemap(raw)
        return raw
    needed(name == 'sitemap-index.xml' and root.tag == NS + 'sitemapindex',
           'Expected a urlset or a root sitemap-index.xml')
    needed(1 <= len(root) <= MAX_PARTS, 'Expected 1 to 16 sitemap parts')
    parts, urls = set(), set()
    for entry in root:
        locs = entry.findall(NS + 'loc')
        needed(entry.tag == NS + 'sitemap' and len(locs) == 1 and len(locs[0]) == 0,
               'Expected one location per sitemap')
        # Match the full string. No URL decoding, URL joining or network resolution.
        url = (locs[0].text or '').strip()
        match = re.fullmatch(re.escape(origin) + r'/(sitemap-[0-9]{1,5}\.xml)', url)
        needed(match and url not in parts, 'Expected distinct same-site numbered sitemaps')
        parts.add(url)
        chunk = parse_sitemap(source.read(match.group(1)))
        needed(chunk, 'Empty sitemap part')
        for link in chunk:
            urls.add(checked_url(link, origin))
        needed(len(urls) <= MAX_URLS, 'Combined sitemap exceeds 5000 URLs')
    flat = ET.Element('urlset', xmlns=NS[1:-1])
    for url in sorted(urls):
        ET.SubElement(ET.SubElement(flat, 'url'), 'loc').text = url
    merged = ET.tostring(flat, encoding='utf-8')
    needed(len(merged) <= MAX_FILE, 'Combined sitemap exceeds 1 MiB')
    return merged


class Sample:
    """Bytes from a trusted fixture or an already bounded Snapshot."""
    def __init__(self, files):
        needed(all(isinstance(v, bytes) and len(v) <= MAX_FILE for v in files.values()),
               'Expected files up to 1 MiB')
        needed(sum(map(len, files.values())) <= MAX_TOTAL, 'Sample exceeds 16 MiB')
        self.cache = dict(files)

    def read(self, path):
        needed(path in self.cache, 'Missing declared input')
        return self.cache[path]


def inspect(source, policy):
    needed(__version__ == '0.7.1', 'This example targets web-growth-guard 0.7.1')
    manifest = validate_manifest(policy)
    files = {page['file']: source.read(page['file']) for page in manifest['pages']}
    key = manifest['sitemap']
    if key:
        files[key] = sitemap_bytes(source, key, manifest['origin'])
    return audit_snapshot(Sample(files), manifest)


def decision(before, after):
    needed(before['pages_expected'] == before['pages_verified'] and
           not any(item['severity'] == 'error' for item in before['findings']),
           'Baseline has errors. Review it first.')
    result = compare(before, after)
    return {
        'decision': result['decision'],
        'pages': after['pages_verified'],
        'blocking': sorted({item['code'] for item in result['current_errors']}),
        'affected': sorted({item['url'] for item in result['current_errors'] + result['added']}),
        'new': sorted({item['code'] for item in result['added']}),
        'warnings': sorted({item['code'] for item in after['findings']
                            if item['severity'] == 'warning'}),
        'sitemap': 'membership' if after['sitemap_sha256'] else 'unchecked',
    }


def main(argv):
    if len(argv) != 3:
        print('Usage: python check.py REVIEWED.json GOOD_DIR NEW_DIR', file=sys.stderr)
        return 3
    try:
        with Path(argv[0]).open('rb') as f:
            data = f.read(MAX_FILE + 1)
        needed(len(data) <= MAX_FILE, 'Oversized policy')
        policy = json.loads(data.decode('utf-8-sig'))
        result = decision(*(inspect(Snapshot(root), policy) for root in argv[1:]))
    except (ValueError, OSError, TypeError, RecursionError, ET.ParseError):
        print('Cannot verify. Check the Linux paths, clean baseline, policy and XML limits.',
              file=sys.stderr)
        return 3
    print(json.dumps(result, sort_keys=True))
    return {'CLEAR': 0, 'REVIEW': 1, 'BLOCK': 2}[result['decision']]


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
