# Memory tests

The `memory_*` tests assert a ceiling on the heap a page still holds after some navigation.
`memoryUsage` prints the CDP target table it added up and then a `total bytes:` line, so every run
leaves its measurement in the log whether or not the assertion passed. The table's own `bytes:`
lines are per target.

Read that number rather than pass/fail. A local run sits well above CI's — 77MB against CI's
64.5MB for the same commit of the TestCafe `memory_mapper_leak` — because CI proxies the
deployed data and a local site folder is its own `--mode dev` build, so the ceiling fails locally
either way. Only the delta between two builds measured the same way means anything.

Two things have to match CI or the delta disappears:

- **`--docker=ci`.** A 12.7MB regression measured 77.3MB on both sides under `--docker=host-arch`
  and 77.1MB against 89.9MB under `ci`. Whatever `arm64` does differently, it hides the leak.
- **A production bundle.** The dev server's reads about 9MB heavier.

`npm run test:memory-ab` does both, for two refs:

```
npm run test:memory-ab -- --site=$HOME/densitydb.github.io --test=memory_mapper_leak \
    --base=main --head=my-branch
```

It builds each ref in a throwaway worktree, serves the bundle over the site folder the way
`create_website.py --target scripts` would have, and prints both numbers and the delta. `--head`
is optional and defaults to the working tree; `--keep` leaves the builds and test logs behind. It
picks its own ports, so it neither collides with a dev server nor needs `direnv exec .`.

Both refs must be from after the pnpm migration. An older ref's `rspack.config.js` excludes
maplibre-gl from swc by its `node_modules` symlink path, which misses pnpm's real path, so its
bundle compiles maplibre-gl differently and the numbers won't compare. Both must also print the
`total bytes:` line, which the script reads.

To see what CI measured, the `total bytes:` line is in the job log:

```
gh run view <run-id> --job <job-id> --log > /tmp/job.log
grep -n 'total bytes:' /tmp/job.log
```

Worth pulling the same line from a few recent `main` runs before treating a number as a
regression: the ceilings are tight, and the TestCafe `memory_mapper_leak` once sat at 65.3MB under
its 66MB limit. CI's home, search and article readings vary by about 0.1MB between runs, but
`memory_mapper`'s by up to 30MB. A page heap read under TestCafe is about 2.5MB larger than the
same page under Playwright, since TestCafe injected its scripts into every page, so compare
against TestCafe-era logs with that offset. `homePageSize`, `californiaArticleSize` and the
`memory_mapper_leak` ceiling were lowered to match when the last memory test moved to Playwright.

To tell a leak from a page that is simply bigger now, delete the navigation the test does
before the assertion and measure both refs again. A delta that survives that is steady-state
growth, not something the page failed to release.

`Error: No target with given id found` (TestCafe) or `Target detached before replying`
(Playwright) is a flake, not a result: `memoryUsage` attaches to every target in turn, and the USS
worker's 10s idle timer can retire one mid-enumeration. Run it again.
