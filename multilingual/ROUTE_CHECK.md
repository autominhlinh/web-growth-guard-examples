# Does the French page still point to English after a click?

Opening the French URL directly gave us one canonical. Sometimes, clicking the language switcher left two. Both pages looked right. An assertion that only checked whether the French link existed would have passed both times.

[See the first investigation](RESULTS.md#after-a-click) · [Run the browser example](#run-the-browser-example) · [Use your existing test](#use-your-existing-test)

## Start with the smallest check

If one canonical is all you need, check the count as well as the address. Run these lines after the destination URL and heading have changed.

```python
links = page.locator('head link[rel~="canonical" i]')
assert links.count() == 1
assert links.first.evaluate("link => link.href") == expected_url
```

For a page with several translations, [route_head.py](route_head.py) compares two visits with the same expectations and samples each visit more than once. It checks the canonical, the full list of language alternates including duplicates, HTML language, generic robots meta and an optional exact title. It distinguishes a wrong value that clears up during observation from one that remains at the last sample.

## Run the browser example

Use Python 3.11+ and synchronous Playwright Python 1.51 or newer in a disposable environment. From the examples checkout run the deterministic checks first. They need only Python's standard library.

```sh
LAB="$PWD/multilingual"
python3 "$LAB/test_route_head.py" -v
```

[Follow the build instructions](README.md#rebuild-the-six-exports) in an empty scratch directory. Only the `next`, `nuxt` and `strict` builds are needed here. Install Playwright in that environment. Set `LAB_BROWSER=chrome` to use installed Chrome instead of downloading Chromium.

```sh
python -m pip install "playwright>=1.51"
python -m playwright install chromium
python "$LAB/browser_trial.py"
python "$LAB/route_demo.py"
python "$LAB/route_demo.py" --race
```

For a quick smoke test without any framework builds, run only `browser_trial.py` after installing Playwright and a browser. It creates a synthetic duplicate, removes it, checks a language and indexing change, then verifies that a reload invalidates the comparison.

The demo uses fresh contexts, serves files from the generated fixtures and blocks outside requests. It expects those specific trusted builds. Do not point it at an untrusted export. For your own app, use the helper inside your own browser test.

The default route demo compares five destinations. The race probe reuses a fresh direct-load observation as a reference for three early clicks and three delayed controls. Each click runs in a separate context. The early trigger watches for the first animation frame with a click handler. The control waits 500 ms after the handler appears. The demo maps the missing flat segment to the nested page segment produced by the Next.js export.

| Exit | Result | What to do |
| --- | --- | --- |
| 0 | CLEAR | Every sampled state matched the policy. |
| 1 | REVIEW | An earlier sample was wrong and the last one matched. Look at the timing. |
| 2 | BLOCK | A mismatch remained at the last sample. Inspect the reported tags. |
| 3 | UNVERIFIED | A route, document or browser check was incomplete. Resolve that first. |

`CLIENT_ONLY` means the direct check passed and the client visit had a finding. `DIRECT_ONLY` is the reverse. `DIRECT_ALSO` means both had findings, which may differ. `NEITHER` means both passed. `INCOMPLETE` means the visits cannot be compared. The process returns the highest code across the run. Read every row before acting.

## Use your existing test

Copy the helper alongside your synchronous Playwright test, retaining the [MIT license](../LICENSE). In this example the test supplies two fresh pages from isolated contexts. Change the URLs, heading, title and selector to match your fixture. Keep the route and the expected canonical separate when a fallback intentionally points somewhere else.

```python
from route_head import Target, compare, document_id, observe

def check_switch(direct_page, click_page):
    origin = "https://example.invalid"
    target = Target(
        url=origin + "/fr/",
        heading="Lanterne",
        language="fr",
        alternates={"en": origin + "/en/", "fr": origin + "/fr/"},
        title="Lanterne",
    )

    def ready(page):
        page.wait_for_url(target.url)
        page.get_by_role("heading", name=target.heading, level=1, exact=True).wait_for()

    direct_page.goto(target.url)
    ready(direct_page)
    direct = observe(direct_page, target)

    click_page.goto(origin + "/en/")
    before = document_id(click_page)
    click_page.locator("#next").click()
    ready(click_page)
    client = observe(click_page, target, same_document=before)
    result = compare(direct, client)
    assert result["verdict"] == "CLEAR", result
```

Wait for visible content independently of the tags under test. Waiting for a correct canonical before measuring it can hide the failure. Use absolute URL strings as the browser serializes them, including trailing slashes. The helper resolves relative link addresses using the document base. Language keys are case-insensitive. Declare every expected language, including `x-default` when present. Use `alternates={}` to require no language links.

The helper samples at 0, 250 and 1,000 ms by default. Pass `offsets=(0, 250, 1200, 3400)` to match the demo. Output includes actual elapsed times, counts and fixed finding codes. URLs, headings and HTML stay out of the returned report. Your own test runner, exceptions, traces and screenshots may still contain private information. Keep them local.

## What happened in one run

On Windows, Chrome 159.0.8154.113 and Playwright Python 1.51.0, the five ordinary comparisons passed. These included a Next.js 16.5.3 language switch using next-intl 4.17.5 and four Nuxt 4.7.1 transitions using @nuxtjs/i18n 10.8.0 with ordinary and strict SEO settings.

In a separate six-click probe, two of the three early clicks produced `CLIENT_ONLY` with `BLOCK`. The delayed controls all passed. At the last observation of each affected visit the direct page had one canonical and two language links. The client page had two canonicals and four language links. Both reported `CANONICAL_DUPLICATE`, `CANONICAL_TARGET` and `ALTERNATE_DUPLICATE`.

This timing-sensitive finding resembles [Next.js #101842](https://github.com/vercel/next.js/issues/101842). It is a small maintainer experiment, not an estimate of how often visitors encounter the problem. Treat the race probe as a diagnostic. Use deterministic cases in CI.

## Limits

A full navigation changes the document time origin and invalidates the client comparison. This is a check for same-document navigation. It samples visible headings and head tags, not every frame, HTTP headers, bot-specific directives, search engine behavior or translation quality. It does not crawl alternate URLs to check reciprocal links. For that, [check the exported pages together](README.md#start-with-two-pages). The helper is an example and does not change the installed Web Growth Guard package.
