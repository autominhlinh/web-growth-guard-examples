# Show a real workflow result

Choose a badge for an existing workflow. Replace OWNER, REPO, WORKFLOW.yml and BRANCH with the values for your repository. Put the Markdown in your README and open the link to verify the latest run. If you fork these examples, update the links before sharing them.

**Exported HTML checks**

```md
[![Exported HTML checks](https://github.com/OWNER/REPO/actions/workflows/WORKFLOW.yml/badge.svg?branch=BRANCH)](https://github.com/OWNER/REPO/actions/workflows/WORKFLOW.yml)
```

**Regression drills** (only if you have a separate workflow that verifies expected failures)

```md
[![Regression drills](https://github.com/OWNER/REPO/actions/workflows/DRILLS.yml/badge.svg?branch=BRANCH)](https://github.com/OWNER/REPO/actions/workflows/DRILLS.yml)
```

**Web Growth Guard** (custom label for a dedicated gate)

```md
[![Web Growth Guard](https://github.com/OWNER/REPO/actions/workflows/GATE.yml/badge.svg?branch=BRANCH)](https://github.com/OWNER/REPO/actions/workflows/GATE.yml)
```

GitHub serves these status images. No separate tracking service or fixed success artwork is used. A green badge only describes that workflow on the chosen branch. It cannot certify rankings or search engine indexing. Avoid linking private repository names from public profiles.

[GitHub status badge documentation](https://docs.github.com/en/actions/how-tos/monitor-workflows/add-a-status-badge)
