"""Check a destination in an existing synchronous Playwright test.

The caller controls navigation and supplies the intended metadata. Only
counts, fixed labels and timings enter the report. No files or network I/O.
"""
from collections import Counter
from dataclasses import dataclass
import re
import time
from urllib.parse import urlsplit


@dataclass(frozen=True)
class Target:
    url: str
    heading: str
    language: str
    alternates: dict
    canonical: str | None = None
    indexable: bool = True
    title: str | None = None


CODES = {"CLEAR": 0, "REVIEW": 1, "BLOCK": 2, "UNVERIFIED": 3}


def _url(value):
    if not isinstance(value, str) or any(c.isspace() or c in "\\#" for c in value):
        return False
    try:
        u = urlsplit(value)
        _ = u.port
        return bool(u.scheme in ("http", "https") and u.hostname and u.username is None)
    except ValueError:
        return False


def _locale(value):
    return isinstance(value, str) and re.fullmatch(r"[a-zA-Z]{1,8}(?:-[a-zA-Z0-9]{1,8})*", value)


def validate(target):
    if not isinstance(target, Target) or not _url(target.url) or not _locale(target.language):
        raise ValueError("Check the destination and language")
    if not isinstance(target.heading, str) or not target.heading.strip():
        raise ValueError("A visible destination heading is required")
    if target.title is not None and (not isinstance(target.title, str) or not target.title.strip()):
        raise ValueError("Expected a nonempty title")
    if target.canonical is not None and not _url(target.canonical):
        raise ValueError("Expected an absolute canonical")
    if type(target.indexable) is not bool or not isinstance(target.alternates, dict):
        raise ValueError("Check the indexing or language policy")
    if not all(_locale(k) and _url(v) for k, v in target.alternates.items()):
        raise ValueError("Invalid alternate")
    if len({key.lower() for key in target.alternates}) != len(target.alternates):
        raise ValueError("Repeated language in policy")


# Take one consistent observation. Resolve relative hrefs in the browser.
# Keep every occurrence. Converting to a set would lose duplicate links.
_READ = r"""({heading, title}) => {
  const links = Array.from(document.head.querySelectorAll('link[rel]'))
  const rel = (el, name) => el.rel.toLowerCase().split(/\s+/).includes(name)
  const url = el => el.getAttribute('href')?.trim() ? el.href : ''
  const alt = links.filter(el => rel(el, 'alternate') && el.hasAttribute('hreflang'))
  const robots = Array.from(document.head.querySelectorAll('meta[name]'))
    .filter(el => el.name.toLowerCase() === 'robots')
    .flatMap(el => el.content.toLowerCase().split(/[,\s]+/))
  const headings = Array.from(document.querySelectorAll('h1'))
  return {
    stamp: performance.timeOrigin,
    url: location.href,
    ready: headings.some(el => el.innerText.trim() === heading &&
      el.getClientRects().length && getComputedStyle(el).visibility === 'visible'),
    lang: document.documentElement.lang,
    title: title === null || document.title === title,
    canonical: links.filter(el => rel(el, 'canonical')).map(url),
    alternates: alt.map(el => [el.hreflang.toLowerCase(), url(el)]),
    indexable: !robots.includes('noindex') && !robots.includes('none')
  }
}"""


def document_id(page):
    """Call before the click. A fresh document must not pass a client test."""
    return page.evaluate("performance.timeOrigin")


def _missing(reason):
    return {"verdict": "UNVERIFIED", "reason": reason, "samples": []}


def _findings(target, state):
    findings = []
    canonical = state["canonical"]
    if not canonical:
        findings.append("CANONICAL_MISSING")
    if len(canonical) > 1:
        findings.append("CANONICAL_DUPLICATE")
    if canonical and any(url != (target.canonical or target.url) for url in canonical):
        findings.append("CANONICAL_TARGET")
    pairs = state["alternates"]
    expected = {key.lower(): value for key, value in target.alternates.items()}
    counts = Counter(key for key, _ in pairs)
    if any(count > 1 for count in counts.values()):
        findings.append("ALTERNATE_DUPLICATE")
    if expected.keys() - counts.keys():
        findings.append("ALTERNATE_MISSING")
    if counts.keys() - expected.keys():
        findings.append("ALTERNATE_UNEXPECTED")
    if any(k in expected and expected[k] != v for k, v in pairs):
        findings.append("ALTERNATE_TARGET")
    if target.language.lower() != state["lang"].lower():
        findings.append("LANGUAGE")
    if target.indexable != state["indexable"]:
        findings.append("INDEXING")
    if not state["title"]:
        findings.append("TITLE")
    return findings


def observe(page, target, *, same_document=None, offsets=(0, 250, 1000)):
    """Call after the route and its visible h1 are ready. Do not wait for SEO tags."""
    validate(target)
    if (not isinstance(offsets, (tuple, list)) or not 2 <= len(offsets) <= 10
            or any(type(x) is not int or not 0 <= x <= 10000 for x in offsets)
            or offsets[0] != 0 or list(offsets) != sorted(set(offsets))):
        raise ValueError("Use 2 to 10 increasing offsets in milliseconds, starting at zero")
    start = time.monotonic()
    samples = []
    stamp = same_document
    for offset in offsets:
        remaining = offset - (time.monotonic() - start) * 1000
        if remaining > 0:
            page.wait_for_timeout(remaining)
        state = page.evaluate(_READ, {"heading": target.heading, "title": target.title})
        if stamp is None:
            stamp = state["stamp"]
        if stamp != state["stamp"]:
            return _missing("DOCUMENT_CHANGED")
        if state["url"] != target.url or not state["ready"]:
            return _missing("DESTINATION_NOT_READY")
        samples.append({
            "elapsed_ms": round((time.monotonic() - start) * 1000),
            "canonical_count": len(state["canonical"]),
            "alternate_count": len(state["alternates"]),
            "findings": _findings(target, state),
        })
    if samples[-1]["findings"]:
        verdict = "BLOCK"
    elif any(s["findings"] for s in samples):
        verdict = "REVIEW"
    else:
        verdict = "CLEAR"
    return {"verdict": verdict, "samples": samples, "client": same_document is not None}


def compare(direct, client):
    """Separate an existing problem on direct load from a navigation difference."""
    if ((direct.get("verdict") != "UNVERIFIED" and direct.get("client") is not False)
            or (client.get("verdict") != "UNVERIFIED" and client.get("client") is not True)):
        raise ValueError("Capture a fresh direct load and pass same_document for the client")
    a, b = direct["verdict"], client["verdict"]
    if a not in CODES or b not in CODES:
        raise ValueError("Unknown verdict")
    decision = max((a, b), key=CODES.get)
    if decision == "UNVERIFIED":
        scope = "INCOMPLETE"
    elif a != "CLEAR":
        scope = "DIRECT_ALSO" if b != "CLEAR" else "DIRECT_ONLY"
    elif b != "CLEAR":
        scope = "CLIENT_ONLY"
    else:
        scope = "NEITHER"
    return {"verdict": decision, "scope": scope, "direct": direct, "client": client}
