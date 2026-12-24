# Running the e2e tests

Run from `react/`:

```
direnv exec . npm run test:e2e -- '--test=test/checkbox_bug.spec.ts' --docker=host-arch --browser=chromium > /tmp/e2e.log 2>&1
```

That's the whole thing. In particular:

- **On a Mac, always pass `--docker=host-arch --browser=chromium`, as above.** Without it
  the tests drive a browser on the host, which opens a window and takes focus; the user
  can tab away and the run carries on, but they shouldn't have to. The exception is
  screenshot work — `--compare=true` and regenerating references — which needs `--docker`
  (`ci`) instead, since `arm64` Chromium renders a few pixels differently from the
  references. On Linux the tests are already headless, so no Docker flag is needed.
- **Assume a dev server is already running, and don't start one.** The test runner
  doesn't start or manage it. If nothing is serving the site, ask rather than
  starting your own — `npm run watch` needs the path to the site repository, which
  you have no way to guess.
- **Tests failing on main often mean a stale site repository.** Run `./refresh-site.sh`
  before investigating. It resets the site repository this checkout's watcher serves to
  `origin/main`, discarding any local commits, and waits for the rebuild.
- `--test` is required. It may be a glob (`'test/mapper-*.test.ts'`); quote it so the
  shell doesn't expand it first. To narrow further, use `test.only` inside the test file.
  A hook rejects runs over files without `.only` unless the command contains
  `ALLOW_WHOLE_E2E_FILE=1`, which is for a first run of a file or when the user asks for it.
- Don't run the whole suite. The runner works through the matched files one at a
  time, whereas CI gives each file its own job — leave it to CI.
- **A run that finds changed snapshots prints a link to the snapshot diff viewer**, covering only the
  tests it ran. The page needs the dev server up, since that is what serves the local
  `changed_snapshots`, `delta` and `reference_test_snapshots`. To accept what the run produced without
  rerunning it: `npm run update-snapshots -- '--test=test/mapper-ux_x1.test.ts'`.
- **To see how references changed between git refs**, with no test run, open the viewer with
  `?base=<ref>&head=<ref>`, or just `?base=<ref>` for the working tree. It computes the deltas
  itself, with CI's tolerances.
- **Redirect to a file, as above, rather than piping through `head`, `tail`, or `grep`.**
  Runs take minutes and produce a lot of log, and a run you truncate is a run you have to
  do again. With the whole thing on disk, narrowing down costs nothing:

  ```
  grep -n failed /tmp/e2e.log
  ```

  A `PreToolUse` hook in [`.claude/settings.json`](../../.claude/settings.json) rejects
  the piped form.

## Playwright and TestCafe

The suite is moving from TestCafe to Playwright. `test/<name>.spec.ts` files are Playwright
tests and `test/<name>.test.ts` files are TestCafe tests. Write new tests in Playwright. The
runner, `--test`, snapshots and CI treat both the same way. `--live` is TestCafe only.

## The snapshot diff viewer test

`snapshot-diff-viewer.spec.ts` also starts a server of its own: a second dev server on a free port,
with its own output path and a local run it builds in a temporary directory, so it leaves the
running dev server and your `changed_snapshots` alone.

## The embed Worker tests

These are the exception to the rule above: they need a second server, the embed Worker, and they
start it themselves.

- `embed_worker.spec.ts` reuses a Worker already listening on 8787 and otherwise starts one, taking
  it down with the runner. Starting your own first with `npm run og-preview` saves the wait.
- `embed_worker_resources.spec.ts` starts a Worker of its own on 8797, so that nothing else's
  requests land in what it measures. It can run alongside anything using the shared one.
- The card screenshots are the Worker's PNG itself, drawn from the vector tiles snapshotted in
  `test/assets/og-tiles` rather than from openfreemap, so openfreemap's next planet build cannot
  move them. A test that needs tiles the snapshot does not have records them with
  `RECORD_OG_TILES=1` — commit what that writes. `embed-worker-live-tiles` is what still renders
  against openfreemap, and it takes no screenshot.

See [`../cf-og-worker/README.md`](../cf-og-worker/README.md).

## Ports

Tests target `http://localhost:$PORT`, defaulting to 8000. A checkout that runs
alongside another one sets `PORT` and `TESTCAFE_PORT` in `.envrc`, and `direnv`
only applies those to interactive shells — so a non-interactive shell will silently
test against the wrong site (or fail to connect) unless you go through
`direnv exec .`. `URBANSTATS_TEST_TARGET` overrides the URL entirely.

## The quiz tests

The quiz tests start their own backend (`urbanstats-persistent-data`) on `$PORT + 46579`, so
54579 for the default 8000, with its database in `urbanstats-persistent-data/test-$PORT.sqlite3`,
and stop it when the run ends. The site works out the same backend port from the port it is
served on, so runs on different site ports get separate backends and databases and can run at
the same time. `PORT` can be at most 18956, since the backend port can't pass 65535. Don't start
a backend yourself: a run reuses whatever is already listening on its backend port, and one
started any other way is reading a different database.

## Other flags

`--live` watches the test file and re-runs it, and `--compare=true` runs the screenshot
comparison. See [README.md](README.md) for the Docker modes in full, worked examples of
regenerating references, and the caveats on each.

## The memory tests

The `memory_*` tests need `--docker=ci` and a production bundle, and the ceiling they assert fails
locally whatever the code does — read [MEMORY.md](MEMORY.md) before touching one.
`npm run test:memory-ab -- --site=<site-folder> --test=<test> --base=<ref> --head=<ref>` measures
two refs and prints the delta.
