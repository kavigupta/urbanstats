---
name: port-to-playwright
description: Port a TestCafe e2e test file in react/test to Playwright. Use when asked to continue the Playwright migration, or to port a named test.
argument-hint: "[test name]"
---

Port the TestCafe test `$ARGUMENTS` to Playwright, or pick one if none is named. The port keeps the
same tests, test names and reference screenshots.

Read [react/test/AGENTS.md](../../../react/test/AGENTS.md) first for how to run e2e tests.

## 1. Pick a test

```
git fetch origin
python3 .claude/skills/port-to-playwright/rank_ports.py
```

Run it from a checkout of current `origin/main`. Take the first entry unless the user named a test.
Entries are ordered by fewest overlaps with open PRs, then by most TestCafe helpers retired.
Everything listed in one entry is ported together. A helper marked `still used by` can't be deleted
until the port of that test merges too. An entry marked `overlaps` conflicts with that PR, so if the
user named it, tell them.

The script matches names with regexes. Grep for the helpers it says an entry retires before relying
on the count.

## 2. Set up

Work in a new worktree, on a branch made with `--no-track` from `origin/main`. Install
`node_modules` there with `pnpm install`, which links from pnpm's shared store and takes seconds.

Read the diffs of `react/test/playwright_utils.ts` in the open port PRs. If the port needs to change
the same lines, or needs a helper one of them adds, stack on that PR: branch from its branch instead
of `origin/main`. Otherwise keep the port independent, so that it can merge in any order.
[scripts/AGENTS.md](../../../scripts/AGENTS.md) covers working on a stack.

Also look for open PRs that change a helper in `test_utils.ts` that has a Playwright version, such as
the defaults of `screencap`. They don't conflict in git, but the ported test's screenshots will stop
matching once both merge unless the Playwright version gets the same change. Mention them in the PR.

Find a dev server that is already running, and set `PORT` to its port when running tests. A new
worktree has no `.envrc`.

Compare one page it serves with a reference screenshot. Implausible values, such as California with
a population of 0, mean the site data is older than the code, and tests will fail for reasons
unrelated to the port. `./refresh-site.sh` fixes that for the checkout whose server it is, but it
resets a site repository and restarts the server, so first check that no other session is using
them. It also reports "up to date" when the site repository's `origin` is itself a stale local clone.

If no local server has current data, the deployed site can stand in: temporarily set `target` in
`playwright_utils.ts` to `https://urbanstats.org`. Only do this for tests that read pages, not for
ones that write to the quiz backend, and only if the deployed code is close to the branch's. Revert
it afterwards, and say in the PR that this is how the tests were run.

## 3. Port

`git mv` each `<name>.test.ts` to `<name>.spec.ts`. Keep test titles exactly, because they name the
screenshots. Use `comparison_x1.spec.ts` and `comparison_warnings.spec.ts` as models.

- Don't import a module that imports TestCafe, such as `test_utils.ts`.
  Code both frameworks need goes in a module that imports neither.
- Put a helper in `playwright_utils.ts` if another port needs it, and otherwise next to its use.
  Check the existing specs and the open ports for a copy first.
- Compare the options of each TestCafe helper with its Playwright version. `screencap` and others
  were only ported as far as earlier tests needed.

Differences that break a literal translation:

- `.all()`, `.count()`, `.isChecked()` and `.boundingBox()` read the page once. `expect` something
  visible before the first two, or they see a page that hasn't rendered.
- `toHaveCount(0)` passes at once on a page that hasn't loaded, so assert something present first.
- Playwright gets to an assertion sooner than TestCafe did, with the same 5-second limit. After a
  `goto` or `reload` in a test or `beforeEach`, call `waitForLoading(page)`, or a slow page fails in CI.
- Locators are strict. Use `.first()` where TestCafe silently took the first match.
- `.exists` means attached, not visible. `toBeVisible()` is usually what the test meant, but use
  `toBeAttached()` for something legitimately hidden.
- `locator(x).getByText(y)` looks inside `x`. To match `x` by its own text, use
  `locator(x, { hasText: /^y$/ })`.
- `fill()` replaces `typeText`, except where the test is about individual keystrokes.
- A wide comparison table puts the sidebar behind the hamburger menu even at desktop width.

Then delete the TestCafe helpers nothing uses any more, and drop `export` from those only used in
their own file. `npm run unused-exports` finds them. A helper still used only by a test that another
open PR ports has to stay, so say in the PR that whichever merges second should delete it.

## 4. Check

Run the ported files with `--docker=host-arch --browser=chromium` until they pass. If they take
screenshots, also run them once with `--docker --browser=chromium --compare=true` to compare them.
Run each e2e command in a Bash call of its own, since the hooks reject a call that also pipes
something through `head` or `grep`.

A screenshot that differs means the port does something different, such as leaving the mouse
elsewhere. Look at the image in `react/delta` and fix the port. Don't update the reference. With
`test.only`, `--compare=true` also reports the skipped tests' screenshots as not found.

Before finishing, remove `test.only` and any temporary `target`, then run these from `react/`:

```
npx tsc --noEmit
npx eslint --max-warnings=0 test/*.ts
npm run unused-exports
```

## 5. Open a draft PR

Before pushing, commit and run the `claude-review` skill, which gives the same review as the bot in a
fresh subagent. For a stacked port, pass `origin/<branch below>` as its argument. Fix what holds up and
run it again, until it says LGTM or only raises findings you have already checked and rejected, for at
most three rounds. Mention the rejected findings and why in the PR description.

Commit, push and open a draft PR without asking. Running this skill is the go-ahead for that and for
pushing later fixes to the same branch, but not for marking the PR ready or merging it.

For a stacked port, pass the branch below as `--base`, then make it a real GitHub stack with
`gh stack link <branch below> <this branch>`, or `gh stack link <stack number> <this branch>` if the
PR below is already in one. When the branch below changes, merge it into this one. Don't rebase.

In the description, say why this test was picked, which helpers have to stay and why, what the tests
were run against if it wasn't a local build, and any conflict with another open PR.

## 6. Follow up

Wait for the review bot first, since fixing its comments restarts CI. It takes a couple of minutes.
Run this in the background, with the run id from the `claude-review` link in `gh pr checks <number>`:

```
gh run watch <run id> --exit-status
```

The bot reviews a PR when it is opened, and again only when someone comments `/claude-review`, so
there is no second review to wait for after a push.

Read the review's inline comments with `gh api repos/{owner}/{repo}/pulls/<number>/comments`. Check
each suggestion against the code, since some don't apply, and fix the ones that hold up in a new
commit. Push it, then reply to each bot thread with what changed or why not, and resolve it. Leave
people's comments for the user to answer.

Then wait for CI, about twenty minutes, with `gh run watch` in the background on the `check` run. The
e2e jobs are only added once `list-e2e-tests` finishes, so CI isn't done until the `tests-passed`
check is. If a ported test fails, look at its log and screenshots before rerunning it. If another test
fails, check whether it also fails on `main`.

Finish by giving the user the PR link, the test picked, the helpers retired, the CI result of the
ported tests, and anything they need to do, such as merging another PR first.
