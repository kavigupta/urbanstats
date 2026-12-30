# Example Commands

- Run tests with local Chrome. `--test` may be a glob value of test files. Use `test.only` within the tests to run only selected tests. On Linux, pass `--headless=false` to see the browser window.

  `npm run test:e2e -- '--test=test/mapper-edit-text-boxes-desktop.spec.ts'`

- Run tests in a CI-equivalent Docker container, and debug the page while a test runs:

  `npm run test:e2e -- '--test=test/mapper-edit-text-boxes-desktop.spec.ts' --docker --browser=chromium --remote-debugging-port=9222`

  Visit `chrome://inspect` in your local browser, and click "Inspect" to connect and interact.
  Playwright closes the browser when the file finishes, so to look at a page after the test has
  acted on it, add `test.setTimeout(0)` and `await page.waitForTimeout(1e9)` to a `test.only` test
  at the point you want to stop.

- Regenerate the reference snapshots, instead of commenting `!updateSnapshots` on a PR:

  `npm run test:e2e -- '--test=test/mapper-edit-text-boxes-desktop.spec.ts' --docker --browser=chromium --write=true`

  `--write` compares as `--compare` does and then overwrites the references that differ, for
  the tests that passed. A test that failed leaves its references alone, since it stopped
  before producing all of them.

  Reference strings — the CSV, XML and GeoJSON a test saves with `saveSnapshot` — live in the
  same tree and regenerate the same way. Nothing checks them without `--compare=true`.

- Look at a local run's diffs in the same viewer the PR comment links to. A run that finds
  changed snapshots prints a link to it, scoped to the tests that run covered:

  `http://localhost:8000/snapshot-diff-viewer.html?tests=mapper-edit-text-boxes-desktop`

  The page reads `changed_snapshots`, `delta` and `reference_test_snapshots` through the dev server,
  which therefore has to be up. Dropping `tests` shows nothing, since there is no way to
  enumerate the tests; with `artifactId` and `hash` instead, it reads a CI artifact as before,
  and `tests` narrows that too.

- Compare the references at two git refs, computing the deltas in the page with the same
  tolerances CI applies. Leave out `head` to compare against the working tree, which includes
  untracked references:

  `http://localhost:8000/snapshot-diff-viewer.html?base=main&head=HEAD`

- Take a run's output as the new references, without rerunning it:

  `npm run update-snapshots -- '--test=test/mapper-edit-text-boxes-desktop.spec.ts'`

  The copy `--write` does, against whatever `changed_snapshots` already holds. It clears the test's
  `changed_snapshots` and `delta` afterwards, so the viewer stops offering diffs you've accepted.

- Pull what CI's run for the current branch produced, rather than rerunning the tests
  locally: `python -m scripts.grab_snapshots`. It updates the references in place and prints
  a `file://` link to the deltas.

- Run the tests off-screen on a Mac, in a container built for the host's architecture:

  `npm run test:e2e -- '--test=test/mapper-edit-text-boxes-desktop.spec.ts' --docker=host-arch --browser=chromium`

  Add `--vnc` to serve the run's Xvfb display over VNC on a free port, behind a password
  generated for the run. On a Mac this opens Screen Sharing on it, and leaves it open for you to
  close; elsewhere the connection details are printed. Unlike
  `chrome://inspect` above, this shows the whole display, so native dialogs and window sizing
  are visible too. `--vnc` does nothing without `--docker`.

# Docker modes

| Value | Meaning |
| --- | --- |
| `none` (default) | Run on the host, against a browser installed there. |
| `ci` (what a bare `--docker` means) | Run in a container built for `linux/amd64`, matching the CI. |
| `host-arch` | Run in the same container, built for the Docker server's architecture instead. |

Either container needs `--browser=chromium`, since it has Chromium rather than Chrome.

`host-arch` avoids emulating `amd64`, but **can't do anything screenshot-related**: `arm64` Chromium
antialiases a handful of pixels differently, well below what anyone would notice but well above
`checkSnapshots`'s near-exact threshold. Use `ci` for `--compare` and for regenerating references.

`--docker-options` passes whitespace-separated options through to `docker run`. GitHub's runners have
four cores, so capping the container's is a way to tell whether a failure is timing-dependent:

`npm run test:e2e -- '--test=test/mapper-ux_x1.spec.ts' --docker=host-arch --browser=chromium --docker-options='--cpus 2'`

Write each option in its `--flag value` form. `zodcli` drops everything after a second `=`, so
`--docker-options=--cpus=2` silently arrives as `--cpus` alone.

# Docker on another machine

`--docker-context=<name>` runs the container through a [Docker context](https://docs.docker.com/engine/manage-contexts/)
with an `ssh://` endpoint, such as one made by
`docker context create desktop --docker host=ssh://user@desktop.local`. It needs `--docker`. On an
ARM Mac, an `amd64` machine runs `--docker=ci` without emulation, and screenshots still match the
references:

`npm run test:e2e -- '--test=test/mapper-ux_x1.spec.ts' --docker --docker-context=desktop --browser=chromium --compare=true`

The dev server stays on your machine. An SSH tunnel serves it on the same `$PORT` over there, and the
run stops if that port is taken. Two runs from one `$PORT` therefore can't overlap, so pass a glob to
run several files. `--vnc` and `--remote-debugging-port` are forwarded back to your machine.

The checkout is copied into an image, so edits made during a run don't reach it. The first copy is
about 500MB, and later ones send only what changed. Snapshots, logs and any `--write` references are
copied back at the end.

Only the directories that [`run-e2e-tests-remote.Dockerfile`](scripts/run-e2e-tests-remote.Dockerfile)
copies are there, so a test that reads from anywhere else in the repository needs it added. There is
no git history either, which is why `snapshot-diff-viewer.spec.ts` can't run this way.

# Memory tests

The `memory_*` tests measure rather than pass, and take a setup of their own. See
[MEMORY.md](MEMORY.md).
