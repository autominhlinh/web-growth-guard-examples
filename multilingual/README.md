# Did the translation break SEO?

[Try three small decisions in your browser](https://autominhlinh.github.io/web-growth-guard-examples/multilingual/). Check your edits, undo them or copy a request for a coding agent. The pages are fictional. The exercise never reads a project.

For a real build, [see the comparison](RESULTS.md). A working French URL went missing from one Astro sitemap. A different test found duplicate link tags after an early click in Next.js.

## Start with two pages

If one page must be listed, [one small assertion](RESULTS.md#the-small-test) may be enough. To check a pair of translations against the same expectations on every build, use two local export folders and one reviewed policy.

On Linux with Python 3.11 or newer, from the examples repository root, use a fresh virtual environment. Keep generated files in a new directory outside the checkout.

```sh
LAB="$PWD/multilingual"
work=$(mktemp -d) && cd "$work" || exit 1
python3 -m venv .venv
. .venv/bin/activate
python -m pip install web-growth-guard==0.7.1
python "$LAB/test_lab.py" -v
python "$LAB/replay.py" --policy next > reviewed.json
cat reviewed.json
```

The example expects `en/index.html` and `fr/index.html` with a canonical and both language links in each page. Edit the policy for your approved origin, file names, language codes and URLs. Preserve intentional exceptions. A locale prefix does not prove that someone translated the text. Set `sitemap` to the local filename if membership matters. Leaving it null skips that check.

Use a known good export for the first directory and a separate build for the second. Use regular files under dedicated roots you control. Keep the policy and results private.

```sh
python "$LAB/check.py" reviewed.json /path/to/good /path/to/candidate
```

| Exit | Meaning | Next step |
| --- | --- | --- |
| 0 CLEAR | No new findings or current errors in scope | Read any existing warnings. |
| 1 REVIEW | New warning | Check the affected page against the editorial policy. |
| 2 BLOCK | Current error | Repair the source, rebuild and compare again. |
| 3 | Unverified | Check inputs, baseline errors, file types and limits. |

The directory reader uses the Linux file checks in Web Growth Guard 0.7.1. The [example adapter](check.py) adds support for a root `sitemap-index.xml` with 1–16 distinct, same-origin `sitemap-N.xml` parts, where N has one to five digits. The adapter reads files locally. It never follows URLs. No nested indexes, compressed files, subfolders or query strings for parts. It compares page membership using the combined locations, not XML annotations or the entire URL inventory. A flat sitemap still works.

Allow up to 100 declared pages, 1 MiB per file, 16 MiB per export and 5,000 distinct combined URLs. The merged XML must also fit in 1 MiB. The check cannot infer intent, translation quality, index coverage or ranking.

## Rebuild the six exports

Stay in the new scratch directory. The examples use Node 24 and npm. [The generator](fixtures.py) pins direct dependencies. Inspect the generated package manifests before installing. Framework builds execute third-party code. Use an isolated environment without credentials. Keep the resulting lockfiles for comparisons.

```sh
# Each first invocation writes a manifest and exits 2 for inspection.
for name in astro old next nuxt; do
  python "$LAB/fixtures.py" "$name" || [ "$?" = 2 ] || exit 1
done
cat group-*/package.json
```

```sh
for dir in group-a group-old group-next group-nuxt; do
  npm --prefix "$dir" install --ignore-scripts --no-fund --no-audit || exit 1
done
for name in astro old starlight next nuxt strict; do
  python "$LAB/fixtures.py" "$name" || exit 1
done
python "$LAB/replay.py"
```

Expect 22 comparisons, including intentional failures and repairs. A successful replay means each decision matched its expectation. In-memory changes leave the generated sites untouched. Begin again in a fresh directory to rebuild.

For a fully local directory check on Linux, try the older sitemap as the candidate. Expect exit 2 and `SITEMAP_PAGE_MISSING` on `/fr/guide/map/`. Use the newer export on both sides to check the repair.

```sh
python "$LAB/replay.py" --policy astro > astro.json
python "$LAB/check.py" astro.json group-a/astro/dist group-old/old/dist
python "$LAB/check.py" astro.json group-a/astro/dist group-a/astro/dist
```

## Inspect the browser after navigation

**[Compare a direct visit with a client-side click](ROUTE_CHECK.md)** in an existing Playwright test. Catch a second canonical or duplicate language links even when the destination looks right. The comparison helper has its own exit codes. The original replay below keeps its earlier behavior.

Install Playwright in the scratch environment. Use its Chromium build or set `LAB_BROWSER=chrome` for an installed Chrome. The browser test intercepts requests in memory and serves only generated files from this exercise. No server or API key is needed.

```sh
python -m pip install playwright
python -m playwright install chromium
python "$LAB/navigation.py"
python "$LAB/navigation.py" --race
```

The first command that runs the browser checks Nuxt client navigation and delayed Next.js clicks. The optional race probe compares early and delayed clicks in a dozen fresh contexts. **Exit 1 means a mismatch was observed.** Read the JSON before drawing conclusions. A clean run cannot exclude an intermittent issue. See [what we observed](RESULTS.md#after-a-click).

## Got a different result?

[Share a technical finding](https://github.com/autominhlinh/web-growth-guard-examples/issues) with framework and integration versions, the command or browser step, expected and actual tags, and whether a fresh build reproduced it. Use fictional routes. Omit project files, private URLs, logs and credentials.
