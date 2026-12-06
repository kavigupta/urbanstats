"""
Ranks the TestCafe tests left to port by how many shared TestCafe helpers porting each one retires.

Test files that call the same test-declaring function have to be ported together, so they are ranked
as one. Tests that already have a .spec.ts in an open PR or a local worktree count as ported, so a
helper that only they still use counts as retired. Whichever port merges last can delete it.
"""

import json
import re
import subprocess
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

RECENT = timedelta(days=30)
DECLARATION = re.compile(
    r"^(?:export )?(?:async )?(?:function|const|let|class|interface|type) (\w+)", re.M
)
DECLARES_TESTS = re.compile(r"^\s+test(?:\.\w+)?\(", re.M)
USES_TESTCAFE = re.compile(r"\b(?:TestController|\w*Selector|ClientFunction)\b")


def run(*command):
    return subprocess.run(command, check=True, stdout=subprocess.PIPE, text=True).stdout


root = Path(run("git", "rev-parse", "--show-toplevel").strip())
sources = {
    path.name[: -len(".ts")]: path.read_text()
    for path in (root / "react/test").glob("*.ts")
    if not path.name.endswith(".spec.ts")
}
imports = {
    name: set(re.findall(r"from '\./([^']+)'", source))
    for name, source in sources.items()
}

# (module, name) -> source, for everything a test file can import
declarations = {}
for helper_module, helper_source in sources.items():
    if not helper_module.endswith(".test"):
        starts = list(DECLARATION.finditer(helper_source))
        ends = [start.start() for start in starts[1:]] + [len(helper_source)]
        for start, end in zip(starts, ends):
            declarations[helper_module, start[1]] = helper_source[start.start() : end]


def references(module, text):
    words = set(re.findall(r"\w+", text))
    return {
        key
        for key in declarations
        if key[1] in words and key[0] in imports[module] | {module}
    }


def helpers_used(test):
    pending = list(references(test, sources[test]))
    used = set()
    while pending:
        key = pending.pop()
        if key not in used:
            used.add(key)
            pending.extend(references(key[0], declarations[key]))
    return used


pr_files = {}
recent_prs = set()
for pr in json.loads(
    run("gh", "pr", "list", "--limit", "200", "--json", "number,updatedAt")
):
    updated = datetime.fromisoformat(pr["updatedAt"].replace("Z", "+00:00"))
    if datetime.now(timezone.utc) - updated < RECENT:
        recent_prs.add(pr["number"])
    # `gh pr list --json files` stops at 100 files
    pr_files[pr["number"]] = run(
        "gh",
        "api",
        "--paginate",
        f"repos/{{owner}}/{{repo}}/pulls/{pr['number']}/files",
        "--jq",
        ".[] | .filename, (.previous_filename // empty)",
    ).splitlines()

ported_in = defaultdict(set)
for number, files in pr_files.items():
    for file in files:
        if file.startswith("react/test/") and file.endswith(".spec.ts"):
            ported_in[Path(file).name.replace(".spec.ts", ".test")].add(f"#{number}")
for line in run("git", "worktree", "list", "--porcelain").splitlines():
    if line.startswith("worktree "):
        worktree = line[len("worktree ") :]
        for spec in Path(worktree, "react/test").glob("*.spec.ts"):
            ported_in[spec.name.replace(".spec.ts", ".test")].add(worktree)

used_by = {}
used_by_in_progress = {}
for name in sorted(sources):
    if name in ported_in:
        print(f"In progress: {name} ({', '.join(sorted(ported_in[name]))})")
        used_by_in_progress[name] = helpers_used(name)
    elif name.endswith(".test"):
        used_by[name] = helpers_used(name)

# Each group is its test files and the test-declaring functions they call
groups = []
for name, helpers in used_by.items():
    group = {name}, {key for key in helpers if DECLARES_TESTS.search(declarations[key])}
    for other in [other for other in groups if other[1] & group[1]]:
        groups.remove(other)
        group = group[0] | other[0], group[1] | other[1]
    groups.append(group)

ranked = []
for names, templates in groups:
    retired = set().union(*(used_by[name] for name in names)) - set().union(
        *(helpers for name, helpers in used_by.items() if name not in names)
    )
    retired = sorted(
        key
        for key in retired - templates
        # A helper that doesn't use TestCafe would be kept for the port
        if declarations[key].startswith("export ")
        and USES_TESTCAFE.search(declarations[key])
    )
    modules = sorted(names | {key[0] for key in templates})
    paths = {f"react/test/{module}.ts" for module in modules}
    overlaps = [
        f"#{number}"
        for number, files in pr_files.items()
        if number in recent_prs and paths & set(files)
    ]
    ranked.append((len(overlaps), -len(retired), modules, retired, overlaps))

for _, _, modules, retired, overlaps in sorted(ranked):
    print(f"\n{', '.join(modules)}")
    print(f"  retires {len(retired)}")
    for helper in retired:
        users = [name for name, used in used_by_in_progress.items() if helper in used]
        suffix = f" (still used by {', '.join(users)})" if users else ""
        print(f"    {helper[1]}{suffix}")
    if overlaps:
        print(f"  overlaps {', '.join(overlaps)}")
