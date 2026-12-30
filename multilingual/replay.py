"""Run from the scratch folder after building all six exports."""
import json
from pathlib import Path
import re
import sys

from check import Sample, decision, inspect, needed
from fixtures import SITE, groups


def policy(name):
    pages = []

    def add(path, lang, alternatives, canonical=None):
        pages.append(dict(file=path.strip('/') + '/index.html' if path != '/' else 'index.html',
                          url=SITE + path, language=lang, indexable=True,
                          canonical=SITE + (canonical or path), alternates=alternatives))

    if name in ('astro', 'old'):
        links = {'en': SITE + '/', 'fr': SITE + '/fr/'}
        add('/', 'en', links)
        add('/fr/', 'fr', links)
        add('/guide/map/', 'en', {})
        # Deliberate rewrite. The fallback uses the English document and canonical.
        add('/fr/guide/map/', 'en', {}, '/guide/map/')
    else:
        for page in ([''] if name == 'next' else ['lantern', 'map']):
            end = '/' if name == 'starlight' else ''
            paths = {lang: f'/{lang}/{page}{end}' for lang in ('en', 'fr')}
            for lang, route in paths.items():
                add(route, lang, {key: SITE + path for key, path in paths.items()})
    return dict(origin=SITE, pages=pages, sitemap='sitemap-index.xml'
                if name in ('astro', 'old', 'starlight') else None)


def folder(name):
    out = 'dist' if name in ('astro', 'old', 'starlight') else 'out' if name == 'next' else '.output/public'
    return Path(groups[name][0]) / name / out


def sample(name):
    spec = policy(name)
    files = [p['file'] for p in spec['pages']]
    if spec['sitemap']:
        files += ['sitemap-index.xml', 'sitemap-0.xml']
    # Only the generated demo files in this disposable folder. For other
    # exports use check.py on Linux with its bounded Snapshot reader.
    return {key: (folder(name) / key).read_bytes() for key in files}


def replay():
    rows = []
    for name in ('astro', 'starlight', 'next', 'nuxt', 'strict'):
        spec = policy(name)
        files = sample(name)
        before = inspect(Sample(files), spec)

        def trial(label, data, expected, code=None):
            result = decision(before, inspect(Sample(data), spec))
            needed(result['decision'] == expected and (not code or code in result['new']),
                   f'{name} {label} unexpected result {result}')
            rows.append(dict(site=name, case=label, **result))

        trial('unchanged', files, 'CLEAR')
        if name == 'astro':
            old = sample('old')
            for data in [old, files]:
                needed(b'Reading a map' in data['fr/guide/map/index.html'], 'Missing fallback HTML')
            needle = b'<loc>https://example.invalid/fr/guide/map/</loc>'
            needed(needle not in old['sitemap-0.xml'] and needle in files['sitemap-0.xml'],
                   'The simple membership assertion changed')
            trial('sitemap 3.7.7', old, 'BLOCK', 'SITEMAP_PAGE_MISSING')
            trial('sitemap 3.7.8', files, 'CLEAR')
        if name == 'starlight':
            needed(b'>Map</h1>' in files['fr/map/index.html'], 'Check the fallback source')
            needed(b'>Lanterne</h1>' in files['fr/lantern/index.html'], 'Missing translation')
        if name == 'next':
            needed(b'<title>Lanterne</title>' in files['fr/index.html'], 'Check translated metadata')
        fr = spec['pages'][1]
        key = fr['file']
        original = files[key]
        bad, count = re.subn(rb'(<link\b[^>]*?rel="canonical"[^>]*?href=")[^"]+',
                             lambda m: m[1] + spec['pages'][0]['url'].encode(), original, flags=re.I)
        needed(count == 1 and bad != original, 'Expected one canonical')
        trial('wrong canonical', dict(files, **{key: bad}), 'BLOCK', 'CANONICAL_MISMATCH')
        broken, count = re.subn(rb'<link\b[^>]*\bhreflang="en"[^>]*>', b'', original, flags=re.I)
        needed(count == 1, 'Expected one English return link')
        trial('no return link', dict(files, **{key: broken}), 'BLOCK', 'HREFLANG_RECIPROCITY')
        trial('restored', files, 'CLEAR')
        needed(files == sample(name), 'Original changed')
    return rows


if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--policy':
        print(json.dumps(policy(sys.argv[2]), indent=2))
    else:
        print(json.dumps(replay(), indent=2))
