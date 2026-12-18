"""Create disposable broken copies of the synthetic HTML for the regression drills."""
import argparse
import shutil
from pathlib import Path

FILES = {"wordpress": "journal/index.html", "nextjs": "products/tea/index.html", "html": "pages/vi.html"}
parser = argparse.ArgumentParser()
parser.add_argument("site", choices=FILES)
parser.add_argument("case", choices=["error", "warning"])
args = parser.parse_args()
destination = Path("candidate" if args.case == "error" else "warning")
shutil.copytree(Path(args.site) / "snapshot", destination)
page = destination / FILES[args.site]
original = page.read_text(encoding="utf-8")
if args.case == "warning":
    changed = original.replace('name="description"', 'name="other"')
elif args.site == "wordpress":
    changed = original.replace("</head>", '<meta name="robots" content="noindex"></head>')
elif args.site == "nextjs":
    changed = original.replace('rel="canonical" href="https://example.invalid/products/tea/"',
                               'rel="canonical" href="https://example.invalid/"')
else:
    changed = "\n".join(line for line in original.splitlines() if 'hreflang="en"' not in line)
if original == changed:
    raise SystemExit("Fixture did not change")
page.write_text(changed, encoding="utf-8")
