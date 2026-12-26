"""Install a project-local adapter without network access or overwriting files."""
import argparse
from pathlib import Path

HERE = Path(__file__).resolve().parent
TARGET = {
    "codex": ".agents/skills/web-growth-guard/SKILL.md",
    "claude": ".claude/skills/web-growth-guard/SKILL.md",
    "cursor": ".cursor/rules/web-growth-guard.mdc",
}


def install(root, client, dry):
    root = root.resolve(strict=True)
    if not root.is_dir():
        raise ValueError("Choose a project directory")
    files = {".wgg-review/" + name: HERE.parent / "route-policy" / name
             for name in ("agent.py", "gate.py")}
    if client == "codex":
        files[".agents/skills/web-growth-guard/agents/openai.yaml"] = HERE / "codex/web-growth-guard/agents/openai.yaml"
    files[TARGET[client]] = HERE / client / ("web-growth-guard.mdc" if client == "cursor" else "web-growth-guard/SKILL.md")
    pending = {}
    for name, source in files.items():
        dest = root / name
        if source.is_symlink() or not source.is_file():
            raise ValueError("Missing or linked input")
        data = source.read_bytes()
        parent = root
        for part in Path(name).parts:
            parent /= part
            if parent.is_symlink() or parent.resolve() != parent:
                raise ValueError("Linked destination refused")
            if parent != dest and parent.exists() and not parent.is_dir():
                raise ValueError("Destination parent is a file")
        if dest.exists():
            if not dest.is_file() or dest.read_bytes() != data:
                raise ValueError("Existing file differs. Review manually before installing " + name)
            print("Unchanged", name)
        else:
            pending[dest] = data
    for path, data in pending.items():
        if not dry:
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("xb") as output:
                output.write(data)
        print("Would add" if dry else "Added", path.relative_to(root))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("client", choices=TARGET)
    cli.add_argument("project", type=Path)
    cli.add_argument("--dry-run", action="store_true")
    args = cli.parse_args()
    try:
        install(args.project, args.client, args.dry_run)
    except (ValueError, OSError) as error:
        cli.error(str(error))
