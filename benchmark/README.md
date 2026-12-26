# Export regression benchmark v1

How often does the checker catch a specific defect, and can a bad repair look successful? This deterministic suite measures those questions against the [offline CLI](../route-policy/agent.md). [Inspect all 84 observations](results.json) or [read the mutations](run.py).

| Test | Observed | Meaning |
| --- | --- | --- |
| Target rule detection | 28 / 28 | The expected rule appeared and the decision required action |
| False alarms on controls | 0 / 16 | No control triggered a warning or block |
| Valid repairs verified | 28 / 28 | The original IDs were resolved under full coverage |
| Invalid repairs accepted | 0 / 12 | All incomplete, unchanged and regressing repairs were rejected |

## Reproduce

Use Linux, Python 3.11+ and the [pinned 0.7.1 wheel](../route-policy/agent.md). Run from the repository root. The CLI validates the wheel. A mismatch or broken fixture fails the command.

```bash
python3 -B benchmark/run.py "$WGG_WHEEL" > /tmp/wgg-results.json
diff -u benchmark/results.json /tmp/wgg-results.json
```

## Method and limits

Each profile starts from the same fictional bilingual directory with a dedicated file layout and page marker. Next.js includes a generated noindex error page. The CLI receives an explicit profile. This isolates metadata checks from framework detection and build variability. The profiles are Next.js, Astro, Laravel and WordPress.

Each profile has four clean controls (unchanged, copy edit, inert comment, explicit indexing), seven independent edits (noindex, Googlebot override, canonical, language, title, description and alternate), seven repaired exports retaining an unrelated copy edit, and three negative repairs (same error, changed error and deleted page). Each edit must match one exact location. A missing page cannot prove resolution. The machine-readable rows retain secondary rule codes. A rule hit can include another related finding.

Detection is the fraction of injected defects producing their predefined rule with BLOCK or REVIEW. The false alarm rate counts clean controls with any finding or non-clear decision. Repairs require matching original IDs and digest, complete coverage and no new, unresolved or unverified findings. Negative repairs require the expected rejection and a non-clear decision.

These are structured simulations of common publishing mistakes. Four repetitions of each scenario share the same source data. They are correlated and cannot estimate field accuracy, search ranking, adoption or model performance. No private website exports or user data enter this benchmark.
