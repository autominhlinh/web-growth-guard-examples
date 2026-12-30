# Web Growth Guard examples

Start with a working HTML export. Break one line in a copy and check which regression the [GitHub Action](https://github.com/autominhlinh/web-growth-guard-action) catches. The examples use fictional pages under `example.invalid`.

[![Exported HTML checks](https://github.com/autominhlinh/web-growth-guard-examples/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/autominhlinh/web-growth-guard-examples/actions/workflows/check.yml)
[![Regression drills](https://github.com/autominhlinh/web-growth-guard-examples/actions/workflows/drills.yml/badge.svg?branch=main)](https://github.com/autominhlinh/web-growth-guard-examples/actions/workflows/drills.yml)

## Try a change

**[Did the translation break SEO?](https://autominhlinh.github.io/web-growth-guard-examples/multilingual/)** Review three pages in your browser, then [replay a missing Astro sitemap entry](multilingual/README.md) from a real build.

Start with [the WordPress post](wordpress/snapshot/journal/index.html). In a disposable checkout, run `python3 drill.py wordpress error` once. Open `candidate/journal/index.html` and find the added `noindex`. The original export is unchanged. The script prepares a copy. The [workflow](.github/workflows/drills.yml) runs the checks.

**Verify an AI-assisted fix.** [Run the agent CLI and GitHub workflow](route-policy/agent.md) to locate a metadata regression and check whether the next edit resolves it. Includes export profiles for Next.js, Astro, Laravel and WordPress.

**Review a route migration.** [Use the reusable GitHub workflow](route-policy/README.md) to compare an approved policy with a proposal. [Read the anonymized case study](route-policy/case-study.md) for a bilingual page move and a reproducible fictional example.

**Check a file before pushing.** Open a saved HTML example in the [free VS Code extension](https://marketplace.visualstudio.com/items?itemName=autominhlinh.web-growth-guard) and run **Web Growth Guard: Check current HTML**. The [four-file walkthrough](https://autominhlinh.github.io/web-growth-guard-vscode/guides/wordpress-seo-checks/) covers a missing hreflang return link and a staging robots tag.

**Replay a change and download its workflow**

[Catch noindex in WordPress](https://autominhlinh.github.io/web-growth-guard/noindex-github-actions/) · [Check a Next.js canonical](https://autominhlinh.github.io/web-growth-guard/canonical-github-actions/) · [Test hreflang return links](https://autominhlinh.github.io/web-growth-guard/hreflang-github-actions/)

[Download the three fictional exports and their baselines](https://github.com/autominhlinh/web-growth-guard-examples/archive/d6d345311246dbb25f4c6770d4ebcf970ea9a7f3.zip). Extract the archive and copy one example folder to the root of a test repository. Each guide includes the matching workflow for [Snapshot Gate v1.0.0](https://github.com/marketplace/actions/web-growth-guard-snapshot-gate).

| Example | Candidate | Change in the drill | Expected check |
| --- | --- | --- | --- |
| [WordPress-style post](wordpress/snapshot/journal/index.html) | Export of one article | Add a robots noindex tag | `NOINDEX` |
| [Next.js-style static export](nextjs/snapshot/products/tea/index.html) | Product detail page | Point the canonical at the homepage | `CANONICAL_MISMATCH` |
| [Static bilingual HTML](html/snapshot/pages/vi.html) | Two language pages and a sitemap | Remove the English return link | `HREFLANG_RECIPROCITY` |

These are simulated outputs. No WordPress installation, Next.js build or JavaScript rendering runs here. In your own build, export the final HTML into a dedicated folder first. For WordPress use a sanitized export of a reviewed post. For Next.js copy the relevant routes from your static output, preserving their relative paths. For plain HTML include both translations and your own sitemap.

## Copy the check

Use [Snapshot Gate v1.0.0](https://github.com/autominhlinh/web-growth-guard-action/releases/tag/v1.0.0) with the 0.7.1 audit format. The normal check pins the reviewed release commit. The drills use `@v1.0.0` to exercise the public tag on fictional data. Keep the full SHA in your own checks.

The [normal workflow](.github/workflows/check.yml) tests the three untouched fixtures. Copy one fixture directory and the workflow below to a disposable public repository to try the WordPress example.

```yaml
name: Check exported HTML
on: [push, pull_request]
permissions:
  contents: read
jobs:
  seo:
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262
        with:
          persist-credentials: false
      - uses: autominhlinh/web-growth-guard-action@4c742053ab3b3aa72a6c0d4a0d4575472b03f677 # v1.0.0
        with:
          snapshot: wordpress/snapshot
          baseline: wordpress/baseline.json
```

For another example replace both occurrences of `wordpress` with `nextjs` or `html`. Before checking your own site, review the manifest and create a trusted baseline from a known-good snapshot using the [baseline instructions](https://github.com/autominhlinh/web-growth-guard-action#prepare-a-trusted-baseline). Do not upload private pages, tokens, customer data or private URLs.

## Read the results

The normal job fails for a new warning (REVIEW), a blocking problem (BLOCK) or a rejected input (ERROR). CLEAR allows previously reviewed warnings, including the missing sitemap declaration in the two single-page examples. [Regression drills](.github/workflows/drills.yml) create separate temporary copies on the runner. Each drill must see both the expected blocking code and a REVIEW for a missing description. Only these drills tolerate failing intermediate steps.

[Add a workflow badge](BADGES.md) · [Try the browser tools](https://autominhlinh.github.io/web-growth-guard/#tools) · [Report a technical issue with fictional data](https://github.com/autominhlinh/web-growth-guard-examples/issues/new)

## Agent tools and earlier releases

**[AI Change Guard](https://github.com/autominhlinh/ai-change-guard)** now has a standalone repository. [Try selective recovery in your browser](https://autominhlinh.github.io/ai-change-guard/) or [connect an agent](https://github.com/autominhlinh/ai-change-guard/blob/main/AGENTS-GUIDE.md). Existing examples, tags and 0.6.0 downloads stay here.

**[Recover a coding agent’s edits](change-guard/recovery/README.md)** · Run `node change-guard/recovery/start.mjs` from this checkout with Node.js 22+. Preview selective recovery, [compare two agents on 60 edits](change-guard/recovery/README.md#evaluate-an-agent) or [read the two-page pilot](change-guard/recovery/pilot.md).

[Would you ship this change?](https://autominhlinh.github.io/web-growth-guard-examples/) · Play 12 code reviews, [score an agent locally](challenges/) or [use the review skill](skills/ai-change-guard/).

[AI Change Guard 0.6.0](change-guard/README.md) · Capture a trusted edit, preview recovery in VS Code and use [scoped MCP checkpoints](change-guard/recovery/QUICKSTART.md). [Try the VSIX, standalone Agent Skill or portable CLI](https://github.com/autominhlinh/web-growth-guard-examples/releases/tag/change-guard-v0.6.0).

[Project agent tools](launch-checker/agent-tools/README.md) · Use the local MCP server or CLI to inspect builds, check proposed shares and resume a review across sessions.

[AI Website Launch Checker](launch-checker/README.md) — Inspect a folder or ZIP offline, prepare an AI fix list and verify a rebuilt site.

[Set up Codex, Claude Code or Cursor](integrations/README.md) · [Explore the 84-case benchmark](benchmark/README.md)

## Thử bằng tiếng Việt

Bản Action v1.0.0 dùng báo cáo của CLI 0.7.1. Khi áp dụng cho dự án của mình, giữ nguyên mã commit đầy đủ trong workflow. Mở một trong ba thư mục mẫu, xem tệp `manifest.json` trong `snapshot` và đối chiếu với HTML. Tệp `baseline.json` nằm ngoài thư mục đó và lưu kết quả đã kiểm tra. Trong bản sao thử nghiệm, xóa thẻ mô tả để thấy REVIEW hoặc thêm noindex vào bài WordPress để thấy BLOCK. Khôi phục HTML ban đầu để nhận CLEAR. Không ghi đè báo cáo chuẩn bằng kết quả từ bản đang kiểm tra.

[Chạy công cụ trên trình duyệt](https://autominhlinh.github.io/web-growth-guard/vi/#tools) · [Hướng dẫn CLI](https://github.com/autominhlinh/web-growth-guard/blob/v0.7.1/docs/quickstart-vi.md)

The synthetic bilingual fixture and baseline format come from [Web Growth Guard 0.7.1](https://github.com/autominhlinh/web-growth-guard/tree/v0.7.1/examples/demo). MIT licensed.

[Contribute a regression case](CONTRIBUTING.md) · [MIT license](LICENSE)
