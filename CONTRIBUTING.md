# Add a reproducible regression

Choose a small export that passes before the change. In a fresh disposable checkout run `python3 drill.py wordpress error`. Compare the original article with the new file in `candidate/journal/index.html`. Use a second fresh copy to try another drill.

Describe which HTML line changed and which finding you expect. Keep the baseline from the clean export. Check the [unchanged snapshots](.github/workflows/check.yml) and the [regression drills](.github/workflows/drills.yml). Do not commit generated candidate or warning directories.

Use invented URLs under `example.invalid` and fictional content. Leave real exports, analytics, private links and workflow logs out of [issue reports](https://github.com/autominhlinh/web-growth-guard-examples/issues/new). Report problems with current recovery tools in [AI Change Guard](https://github.com/autominhlinh/ai-change-guard/issues) instead.
