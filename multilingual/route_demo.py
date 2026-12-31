"""Probe only the lab's generated Next.js and Nuxt exports."""
import argparse
import json
import mimetypes
import os
from pathlib import Path
import sys
from urllib.parse import unquote, urlsplit

from route_head import CODES, Target, compare, document_id, observe

SITE = "https://example.invalid"


def make_target(site, lang):
    if site == "next":
        paths = {k: f"{SITE}/{k}/" for k in ("en", "fr")}
        return Target(paths["fr"], "Lanterne", "fr", paths, title="Lanterne")
    paths = {k: f"{SITE}/{k}/map" for k in ("en", "fr")}
    paths["x-default"] = paths["en"]
    title = "Map" if lang == "en" else "Carte"
    return Target(paths[lang], title, lang, paths, title=title)


def origin_route(root, problems):
    def serve(route):
        req = route.request
        path = unquote(urlsplit(req.url).path)
        if (not req.url.startswith(SITE + "/") or req.method not in ("GET", "HEAD")
                or "\\" in path or ":" in path or "\0" in path or ".." in path.split("/")):
            problems.append("REQUEST_BLOCKED")
            return route.abort()
        file = (root / path.lstrip("/")).resolve()
        if not file.is_relative_to(root):
            problems.append("PATH_BLOCKED")
            return route.abort()
        if file.is_dir():
            file = (file / "index.html").resolve()
        if not file.is_relative_to(root):
            problems.append("PATH_BLOCKED")
            return route.abort()
        if not file.is_file():
            # This export emits the page segment inside a nested folder.
            if path in ("/en/__next.$d$locale.__PAGE__.txt", "/fr/__next.$d$locale.__PAGE__.txt"):
                file = (file.parent / "__next.$d$locale" / "__PAGE__.txt").resolve()
        if (not file.is_relative_to(root) or not file.is_file() or file.stat().st_size > 8 * 1024**2
                or file.stat().st_nlink != 1):
            problems.append("MISSING_OR_UNSUPPORTED_ASSET")
            return route.abort()
        mime = {".txt": "text/x-component", ".js": "application/javascript",
                ".json": "application/json", ".html": "text/html"}.get(file.suffix)
        mime = mime or mimetypes.guess_type(file.name)[0] or "application/octet-stream"
        return route.fulfill(body=b"" if req.method == "HEAD" else file.read_bytes(), content_type=mime)
    return serve


def visit(browser, site, lang, mode):
    from playwright.sync_api import Error
    target = make_target(site, lang)
    root = (Path("group-next/next/out") if site == "next"
            else Path("group-nuxt", site, ".output/public")).resolve()
    context = browser.new_context(service_workers="block", accept_downloads=False)
    problems, documents = [], []

    def stop_socket(ws):
        problems.append("SOCKET_BLOCKED")
        ws.close()

    try:
        context.route("**/*", origin_route(root, problems))
        context.route_web_socket("**/*", stop_socket)
        page = context.new_page()
        page.on("pageerror", lambda _: problems.append("SCRIPT_ERROR"))
        page.on("request", lambda req: documents.append(1) if req.resource_type == "document" else None)
        page.set_default_timeout(9000)
        start = SITE + ("/en/" if site == "next" else f"/{lang}/lantern")
        stamp = None
        if mode == "early":
            page.add_init_script("""(() => {
              function click() {
                const a = document.querySelector('a#next')
                if (a && typeof a.onclick === 'function') a.click()
                else requestAnimationFrame(click)
              }
              requestAnimationFrame(click)
            })()""")
        page.goto(target.url if mode == "direct" else start)
        if mode != "direct":
            stamp = document_id(page)
            if mode == "settled":
                if site == "next":
                    page.wait_for_function("typeof document.querySelector('#next')?.onclick === 'function'")
                else:
                    page.wait_for_function("!!document.querySelector('#__nuxt')?.__vue_app__")
                page.wait_for_timeout(500)
                page.locator("#next").click()
        page.wait_for_url(target.url)
        page.get_by_role("heading", name=target.heading, exact=True, level=1).wait_for()
        result = observe(page, target, same_document=stamp, offsets=(0, 250, 1200, 3400))
        if len(documents) != 1:
            problems.append("DOCUMENT_CHANGED")
        if not problems:
            return result
    except (Error, OSError):
        problems.append("VISIT_INCOMPLETE")
    finally:
        context.close()
    return {"verdict": "UNVERIFIED", "reason": problems[0], "samples": []}


def suite(browser, race=False):
    rows = []
    for site in (["next"] if race else ["next", "nuxt", "strict"]):
        for lang in (["fr"] if site == "next" else ["en", "fr"]):
            direct = visit(browser, site, lang, "direct")
            for mode in (["early", "settled"] * 3 if race else ["settled"]):
                result = compare(direct, visit(browser, site, lang, mode))
                rows.append(dict(site=site, language=lang, mode=mode, **result))
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--race", action="store_true", help="Alternate three early and three delayed Next.js clicks")
    args = parser.parse_args()
    try:
        from playwright.sync_api import sync_playwright, Error
    except ImportError:
        print(json.dumps(dict(verdict="UNVERIFIED", reason="INSTALL_PLAYWRIGHT")))
        return 3
    try:
        with sync_playwright() as pw:
            with pw.chromium.launch(channel=os.getenv("LAB_BROWSER")) as browser:
                rows = suite(browser, args.race)
                verdict = max((r["verdict"] for r in rows), key=CODES.get)
                print(json.dumps(dict(verdict=verdict, browser=browser.version, runs=rows), indent=2))
                return CODES[verdict]
    except (AttributeError, Error, OSError):
        print(json.dumps(dict(verdict="UNVERIFIED", reason="CHECK_BROWSER_AND_PLAYWRIGHT")))
        return 3


if __name__ == "__main__":
    sys.exit(main())
