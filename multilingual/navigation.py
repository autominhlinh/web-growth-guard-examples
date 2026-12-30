"""Exercise the generated Nuxt and Next.js sites using an in-memory browser route."""
import argparse
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlsplit, unquote

from playwright.sync_api import sync_playwright

ORIGIN = 'https://example.invalid'


def run(browser, name, lang, map_segment=False):
    is_next = name in ('early', 'settled')
    root = (Path('group-next/next/out') if is_next else Path('group-nuxt', name, '.output/public')).resolve()
    context = browser.new_context(service_workers='block')
    page = context.new_page()
    unexpected, errors, documents, misses = [], [], [], []
    page.on('pageerror', lambda exc: errors.append(type(exc).__name__))

    def serve(route):
        req = route.request
        path = unquote(urlsplit(req.url).path)
        if not req.url.startswith(ORIGIN + '/') or req.method not in ('GET', 'HEAD'):
            unexpected.append('outside fixture')
            return route.abort()
        target = (root / path.lstrip('/')).resolve()
        if target.is_dir():
            target = (target / 'index.html').resolve()
        if is_next and path in ('/en/__next.$d$locale.__PAGE__.txt', '/fr/__next.$d$locale.__PAGE__.txt') and not target.is_file():
            # Compare an ordinary static 404 with a host mapping the segment
            # to the nested file emitted by this specific export.
            misses.append(path)
            if not map_segment:
                return route.fulfill(status=404, body='Not found', content_type='text/plain')
            target = (target.parent / '__next.$d$locale' / '__PAGE__.txt').resolve()
        if not target.is_relative_to(root) or not target.is_file():
            unexpected.append('unknown fixture path ' + path)
            return route.abort()
        if req.resource_type == 'document':
            documents.append(path)
        mime = {'.txt':'text/x-component', '.js': 'application/javascript', '.json': 'application/json',
                '.html': 'text/html'}.get(target.suffix) or mimetypes.guess_type(target.name)[0]
        return route.fulfill(body=b'' if req.method == 'HEAD' else target.read_bytes(), content_type=mime or 'application/octet-stream')

    context.route('**/*', serve)
    page.set_default_timeout(9000)
    base = f'{ORIGIN}/{lang}/'
    if is_next:
        if name == 'early':
            # One click on the first frame that exposes a handler on our own demo link.
            page.add_init_script("""(() => {
              const step = () => {
                const link = document.querySelector('a#next')
                if (link && typeof link.onclick === 'function') link.click()
                else requestAnimationFrame(step)
              }
              requestAnimationFrame(step)
            })()""")
        page.goto(base)
        if name == 'settled':
            page.wait_for_function("() => typeof document.querySelector('a#next')?.onclick === 'function'")
            page.wait_for_timeout(500)
            page.locator('#next').click()
        page.wait_for_url(ORIGIN + '/fr/')
        page.get_by_role('heading', name='Lanterne', exact=True).wait_for()
        page.wait_for_timeout(3400)
        canonical = page.locator('head link[rel=canonical]').evaluate_all('els => els.map(e => e.href)')
        alternates = page.locator('head link[hreflang]').evaluate_all(
            'els => els.map(e => [e.getAttribute("hreflang"),e.href]).sort()')
        context.close()
        if unexpected or errors or documents != ['/en/']:
            raise RuntimeError((errors, unexpected, documents))
        ok = canonical == [ORIGIN + '/fr/'] and alternates == [
            ['en', ORIGIN + '/en/'], ['fr', ORIGIN + '/fr/']]
        return dict(mode=name, documents=1, mapped=map_segment, segment_requests=misses, steps=[
            dict(matches=ok, canonical=canonical, alternates=alternates)])
    page.goto(base + 'lantern')
    page.wait_for_function('() => !!document.querySelector("#__nuxt")?.__vue_app__')
    values = []
    for index, slug in enumerate(('lantern', 'map', 'lantern')):
        if index:
            page.locator('#next').click()
        page.wait_for_url(base + slug)
        label = {'en': {'lantern': 'Lantern', 'map': 'Map'},
                 'fr': {'lantern': 'Lanterne', 'map': 'Carte'}}[lang][slug]
        page.get_by_role('heading', name=label, exact=True).wait_for()
        page.wait_for_function('(title) => document.title === title', arg=label)
        # Let two frames elapse before sampling the settled state. Never use the link
        # values themselves as the signal that navigation has finished.
        page.evaluate('() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))')
        page.wait_for_timeout(350)
        links = page.locator('head link[rel=canonical],head link[hreflang]').evaluate_all(
            'els => els.map(e => [e.getAttribute("hreflang") || "canonical",e.href]).sort()')
        expected = [['canonical', base + slug], ['en', ORIGIN + '/en/' + slug],
                    ['fr', ORIGIN + '/fr/' + slug], ['x-default', ORIGIN + '/en/' + slug]]
        values.append(dict(page=slug, matches=links == expected, observed=links))
    context.close()
    if errors or unexpected or documents != [f'/{lang}/lantern']:
        raise RuntimeError((errors, unexpected, documents))
    return dict(mode=name, language=lang, documents=len(documents), steps=values)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--race', action='store_true', help='Probe early clicks and delayed controls on Next.js only')
    args = parser.parse_args()
    with sync_playwright() as p:
        with p.chromium.launch(channel=os.getenv('LAB_BROWSER')) as browser:
            if args.race:
                rows = [run(browser, mode, 'en', mapped) for mapped in (True, False)
                        for mode in ('early', 'settled') for _ in range(3)]
            else:
                rows = [run(browser, name, lang) for name in ('nuxt', 'strict') for lang in ('en', 'fr')]
                rows += [run(browser, 'settled', 'en') for _ in range(3)]
            print(json.dumps({'browser': browser.version, 'runs': rows}, indent=2))
            if not all(step['matches'] for row in rows for step in row['steps']):
                raise SystemExit(1)
