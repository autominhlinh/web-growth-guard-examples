# Review a route migration in GitHub Actions

A proposed policy can explain a new URL even while your current policy blocks it. This workflow compares the two policies, checks the candidate under both, and lets a maintainer export the exact proposal after reviewing the diff. [Read the anonymized case study](case-study.md).

## Try it in your repository

This version runs on GitHub.com and reads **committed** HTML exports and a JSON manifest at the same paths in the base and candidate commits. Use a dedicated folder with at most 100 HTML pages. Start from the [fictional two-language export](../html/snapshot) and [manifest](../html/snapshot/manifest.json). Use synthetic or public data in public repositories. Reports can include route names, file paths, canonical URLs and alternate URLs.

Save the following as `.github/workflows/review-example.yml` on your default branch. Adjust the export path, policy path and PR filters for your repository. Keep the workflow reference pinned to the reviewed commit.

```yaml
name: Review example routes
on:
  pull_request:
    paths:
      - html/snapshot/**
      - .github/workflows/review-example.yml
  workflow_dispatch:
    inputs:
      candidate-sha:
        description: Full commit SHA of the reviewed candidate
        type: string
        required: true
      approval-digest:
        description: Leave empty to inspect or enter the reviewed digest to export
        type: string
        required: false
permissions:
  contents: read
jobs:
  review:
    uses: autominhlinh/web-growth-guard-examples/.github/workflows/route-policy.yml@49d05f498f99b13a825a0d801fddeab46693f81d
    with:
      export-path: html/snapshot
      policy-path: html/snapshot/manifest.json
      candidate-sha: ${{ inputs.candidate-sha || '' }}
      approval-digest: ${{ inputs.approval-digest || '' }}
```

The caller grants read access to repository contents. The workflow reads the base commit and PR head separately, loads the reviewer from its pinned workflow revision, and checks a pinned Web Growth Guard 0.7.1 wheel. It reads the candidate as data. The PR check covers the head commit, so rerun review against the latest base before accepting a migration.

## Review and export

1. Open a PR with a content change, or update the route files, sitemap and proposed manifest together. Inspect the job summary and download `route-policy-review/receipt.json` from the run's artifacts. Review added and removed routes, changed fields, and the full list of findings.
2. Verify the source and destination of each redirect in your application. Check updated canonical URLs, return links and sitemap membership. A static HTML check cannot verify a live redirect.
3. In **Actions → Review example routes → Run workflow**, choose your default branch and enter the full candidate commit SHA. Leave the approval digest empty for a fresh inspection. Check the base, candidate, workflow revision, field changes and proposed findings in that receipt. Use this trusted replay before exporting, especially for PRs that modify the caller workflow.
4. If you approve the change, run the workflow on the default branch again with the same candidate SHA and the 64-character review digest. Only a matching proposal with full coverage and zero findings can produce `approved-policy.json`. The digest binds the repository, both commits, implementation revision, paths, policy hashes and report. It detects changed inputs. The person authorized to dispatch the workflow is responsible for the approval. The digest itself is public evidence.
5. Download the approved file and verify its SHA-256 against `inputs.proposed_sha256` in the same receipt. Use your repository's reviewed migration process to adopt the policy and corresponding export together. For the standalone snapshot Action, regenerate and review its separate audit baseline when the declared scope changes. Test a subsequent edit against the updated baseline.

The artifact expires after seven days. Retain the receipt with your review record. The workflow writes no commits and grants no merge or deployment permission. A blocked PR stays blocked under the old policy. Projects with mandatory status checks need a separate trusted migration procedure. Reviewers should protect caller changes through their existing repository controls.

| Outcome | Meaning |
| --- | --- |
| CLEAR | No new findings under the approved policy |
| REVIEW | A proposed policy or new warning needs review |
| BLOCK | An approved rule failed, coverage changed, or the proposal is invalid |
| REFUSED | The requested export failed its approval or proposal checks |
| EXPORTED | The reviewed policy is available as an artifact |

The caller exposes `decision` and `digest` as workflow outputs. Only CLEAR and EXPORTED complete successfully. Setup errors, unreadable inputs or a bad baseline can fail before a receipt is produced. Set a unique `report-name` when calling the workflow several times in a run.

[Reusable workflow](../.github/workflows/route-policy.yml) · [Example caller](../.github/workflows/review-example.yml) · [GitHub workflow reuse](https://docs.github.com/en/actions/how-tos/reuse-automations/reuse-workflows)
