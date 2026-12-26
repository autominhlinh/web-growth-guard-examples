# Review intentional route changes

Use this walkthrough when a pull request adds a route, retires a route, or changes which version of a page should be indexed. The English job summary shows the approved-policy result and a separate assessment of the proposed policy. The bilingual fixture provides distinct routes for testing canonical URLs and language links.

1. Make the intended route change in the site source. Edit the candidate revision's `reviewed-policy.json` to describe the intended output. Include the export file, canonical URL, language, indexing intent and, when relevant, alternate URLs.
2. Open a PR against the pilot branch. The candidate job builds the PR. A separate job checks the output against the policy from the exact base commit. It also reads the candidate policy as a Git blob and evaluates it for review.
3. In the run summary, inspect each added, removed or updated route. Download `route-gate-report` to see field-level changes and candidate findings. The report labels an error-free candidate under its proposal as `MATCHES`. A maintainer still needs to approve the policy change.
4. If the approved-policy check is blocked, review the route change through your repository's policy approval process. This pilot does not configure an override or merge changes. For teams using a mandatory release check, define how trusted reviewers approve and rebaseline coordinated policy changes before enforcing the check.

| Situation | Approved-policy result | Overall result |
| --- | --- | --- |
| A valid content edit with the same policy | CLEAR | CLEAR |
| A new route that matches its proposal | BLOCK for unreviewed HTML | BLOCK |
| A proposal changes policy without violating the current rules | CLEAR | REVIEW |
| A proposal is malformed or replaces the approved origin | Reported separately | BLOCK |
| The candidate violates the proposed policy | Approved result is calculated independently | Never promoted to CLEAR by the proposal |

The check covers exported static HTML and the declared sitemap. Client-side rendering, HTTP response headers and live index status require separate checks. The fixture and the evidence runs use synthetic content.

[Sample release gate](README.md) · [Web Growth Guard](https://github.com/autominhlinh/web-growth-guard)
