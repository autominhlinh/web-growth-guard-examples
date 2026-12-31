"""Exercise real browser behavior without the generated framework builds."""
import json
import os
from playwright.sync_api import sync_playwright

from route_head import Target, compare, document_id, observe

SITE = "https://example.invalid"
target = Target(SITE + "/fr/", "Lanterne", "fr", {"fr": SITE + "/fr/"}, title="Lanterne")
html = """<!doctype html><html lang="fr"><head><title>Lanterne</title>
<link rel="CANONICAL" href="/fr/">
<link rel="alternate" hreflang="FR" href="/fr/">
<link rel="stylesheet" hreflang="de" href="data:text/css,body{}">
</head><body><h1>Lanterne</h1></body></html>"""
seen = []


def serve(route):
    url = route.request.url
    if url in (SITE + "/en/", SITE + "/fr/"):
        return route.fulfill(content_type="text/html", body=html)
    seen.append("unexpected")
    return route.abort()


with sync_playwright() as pw:
    with pw.chromium.launch(channel=os.getenv("LAB_BROWSER")) as browser:
        ctx = browser.new_context(service_workers="block")
        ctx.route("**/*", serve)
        page = ctx.new_page()
        page.goto(target.url)
        direct = observe(page, target, offsets=(0, 30))
        assert direct["verdict"] == "CLEAR"
        page.goto(SITE + "/en/")
        before = document_id(page)
        page.evaluate("""() => {
          history.pushState(null, '', '/fr/')
          const link = document.createElement('link')
          link.rel = 'canonical'
          link.href = '/en/?sample=private-marker'
          document.head.append(link)
          document.head.append(document.querySelector('[hreflang="FR"]').cloneNode())
        }""")

        def check():
            return compare(direct, observe(page, target, same_document=before, offsets=(0, 50)))

        broken = check()
        assert broken["scope"] == "CLIENT_ONLY" and broken["verdict"] == "BLOCK"
        assert broken["client"]["samples"][-1]["findings"] == [
            "CANONICAL_DUPLICATE", "CANONICAL_TARGET", "ALTERNATE_DUPLICATE"]
        assert "private-marker" not in json.dumps(broken)
        page.evaluate("""() => {
          document.head.lastElementChild.remove()
          document.head.lastElementChild.remove()
        }""")
        repaired = check()
        assert repaired["verdict"] == "CLEAR"
        page.evaluate("""() => {
          const meta = document.createElement('meta')
          meta.name = 'RoBoTs'
          meta.content = 'noindex, follow'
          document.head.append(meta)
          document.documentElement.lang = 'en'
          document.title = 'Lantern'
        }""")
        editorial = check()
        assert editorial["client"]["samples"][-1]["findings"] == ["LANGUAGE", "INDEXING", "TITLE"]
        page.reload()
        reload_result = check()
        assert reload_result["client"]["reason"] == "DOCUMENT_CHANGED"
        assert not seen
        ctx.close()
        print(json.dumps(dict(browser=browser.version, direct=direct, broken=broken,
                              repaired=repaired, editorial=editorial, reload=reload_result)))
