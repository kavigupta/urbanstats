---
name: claude-review
description: Review the current branch the way the /claude-review GitHub bot reviews a PR, without posting anything. Use before opening a PR or pushing fixes, and repeat until it says LGTM.
argument-hint: "[base ref]"
context: fork
agent: general-purpose
allowed-tools: Read, Grep, Glob, Bash(git fetch:*), Bash(git diff:*), Bash(git log:*), Bash(git show:*)
---

Review a change to this repository and report the findings. Don't post anything to GitHub, don't
edit files, and don't run tests.

Read CLAUDE.md for project conventions and .github/code-review-guidelines.md for what to flag and how
to write the review. Then run `git fetch origin` and get the diff with `git diff <base>...HEAD`, where
`<base>` is `$ARGUMENTS`, or `origin/main` if that is empty.

Only committed changes are reviewed. Read the surrounding code in the checkout where the diff alone
isn't enough.

Reply with only the review. Put the summary first if there is one, then each finding as a heading
`path:start_line-line` (or `path:line` for one line) followed by its comment. If there are no
findings, reply with exactly `LGTM`.
