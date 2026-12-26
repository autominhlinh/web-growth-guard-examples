# Moving a bilingual page without silently changing its indexing rules

A page moved in two languages. The new pages loaded, the old addresses redirected, and the sitemap pointed to the new locations. The release check still failed. That failure exposed a useful question for the reviewer. Did the team intend to retire both old URLs?

## What the application returned

We tested a local copy of a site we maintain, using synthetic records in an isolated in-memory database. We changed the route definitions and exercised the application's HTTP kernel, templates and sitemap generator. We limited the review to one page in two languages.

| Observation | Before the change | After the change |
| --- | --- | --- |
| Requests to the two original addresses | 200 | 301 to the corresponding language |
| Requests to the two new addresses | 404 | 200 |
| Canonical and language links | Original addresses | New addresses with reciprocal links and a default alternate |
| Selected sitemap entries | Both original addresses | Both new addresses |

We checked the redirects separately from the exported HTML. A correct canonical tag on a destination page tells a reviewer little about what a visitor gets at the old address.

## What the reviewer saw

The original policy passed on the baseline. Against the changed export it reported two missing pages and two unreviewed HTML files. The proposal showed exactly two removals and two additions. Its own audit matched both new pages.

We reviewed the redirects, sitemap and policy diff together, recorded a local approval bound to the evidence, and tested that a simulated change to the reviewed digest invalidated it. After adopting the policy and export as a new baseline, a fresh render with a small English copy edit passed. Applying the previous policy to the same follow-up still blocked it.

| Local check | Result |
| --- | --- |
| Original export and original policy | CLEAR |
| Migrated export and original policy | BLOCK |
| Migrated export and proposed policy | MATCHES, 2 of 2 pages |
| Follow-up edit after rebaseline | CLEAR |
| Same follow-up with original policy | BLOCK |

This was a maintainer-run local exercise. It measured application routing and static metadata within the selected scope. It provides no evidence about CDN behavior, live indexing, traffic, or adoption by another team.

## Reproduce the review with fictional data

The [reusable workflow](README.md) packages the review and export steps. We tested it on a separate, fictional directory by adding a single archive page that should stay out of search. The public runs contain the fictional example only.

- [The PR check blocked the added page](https://github.com/autominhlinh/web-growth-guard-examples/actions/runs/51887912646) while the proposed policy covered all three pages. The separate [snapshot check](https://github.com/autominhlinh/web-growth-guard-examples/actions/runs/51887912606) also failed because its saved baseline still covered two pages.
- [A manual replay with an incorrect digest](https://github.com/autominhlinh/web-growth-guard-examples/actions/runs/51887954563) refused the export.
- [The matching replay](https://github.com/autominhlinh/web-growth-guard-examples/actions/runs/51887958287) exported the reviewed policy. We verified the downloaded file's checksum and used it locally. An editorial change passed across all three pages. Removing the archive's required noindex directive triggered `REQUIRED_NOINDEX_MISSING`.

The practical review question is whether each removal has an intended destination and each addition has a deliberate indexing rule. The workflow keeps that decision visible, even when all the new HTML looks correct.
