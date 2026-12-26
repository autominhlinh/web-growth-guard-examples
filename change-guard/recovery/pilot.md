# Recovering a canonical link without losing editorial changes

A maintainer ran a controlled recovery exercise on saved HTML from two language versions of a maintained website. The exercise used local copies only. It involved no visitor data, live traffic, database access or deployment.

## Method

On each copy, we added a small editorial marker before starting a session. We then deliberately changed the canonical link relationship and sealed that edit. After sealing, we added a second marker near the end of the document. The expected output was the exact pre-edit HTML with only the later marker added.

We repeated the export after making a competing edit to the same link. We required the tool to stop before creating an output directory.

| Observation | Result |
| --- | --- |
| Canonical restored and both markers retained, exact text comparison | 2 of 2 |
| Source worktrees unchanged by successful export | 2 of 2 |
| Same-line conflicts stopped the entire export | 2 of 2 |
| Original snapshot files unchanged by checksum | 3 of 3 |

The independent layers matter. A whole-file reset would also lose the later marker. The three-way preview retained it. A conflicting link required a human decision.

These results describe controlled mutations of saved pages from a maintainer-operated site. They provide no evidence about third-party adoption, search performance, or recovery from unsaved editor buffers. The site, routes, source and actual reports remain private.

[Try the offline example](README.md)
