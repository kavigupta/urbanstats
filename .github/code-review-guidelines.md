# Code review guidelines

What to flag when reviewing a change to this repo. These are things the automated checks —
linters, type checkers, tests — won't catch; don't repeat work those already do.

Only comment on things that are actually problematic. No praise-only comments, no nitpicks.

## Data pipeline (`urbanstats/`)

- **Cache key stability**: renaming, moving, or changing the signature of `permacache`-decorated functions can silently invalidate cached results or cause stale data to be served
- **Geospatial performance**: this pipeline processes the entire US — watch for operations that are O(n^2) or load entire datasets into memory unnecessarily
- **Correctness of statistical logic**: the site presents data publicly, so errors in computation or aggregation are high-impact
- **Inconsistent units or coordinate systems**: mixing degrees/radians, lat/lng vs lng/lat ordering, metric/imperial — easy to get wrong in geospatial code
- **Numerical precision**: floating-point comparisons with `==`, aggregating large sums without compensation (Kahan summation), percentages that don't sum to 100 due to rounding
- **Pandas/numpy pitfalls**: chained indexing that triggers SettingWithCopyWarning, using `.apply()` where vectorized operations exist, implicit dtype coercion losing precision (e.g., int64 → float64 on NaN insertion)
- **Incorrect array/dict mutation in Python**: modifying a default mutable argument (`def f(x=[])`), mutating a list while iterating over it, or aliasing a list/dict when a copy was intended

## Contracts between the pipeline and the frontend

- **Protobuf sync**: changes to `.proto` files without regenerating bindings, or frontend/backend changes that assume a protobuf schema change without updating both sides
- **Incomplete migrations**: adding a new statistic type or region category in Python without updating all the places that enumerate or switch over those types (frontend display, protobuf schema, tests)

## Frontend (`react/`)

- **Mutations of shared state** in React components — prefer immutable update patterns
- **Race conditions in async code**: React useEffect cleanup missing, unhandled promise rejections, or state updates after unmount
- **Memory leaks in React**: event listeners or subscriptions added without cleanup, growing arrays stored in refs across re-renders, closures capturing stale large objects
- **Unnecessary re-renders**: React components that receive new object/array references on every render as props, missing `useMemo`/`useCallback` for expensive computations passed to child components
- **Missing loading/error states in UI**: new data fetches without corresponding loading spinners, skeleton screens, or error fallbacks — leaves users staring at blank content
- **Accessibility regressions** that axe-core in the e2e tests can't see: non-interactive elements given click handlers without keyboard support, broken tab order, state shown only by colour, link or button text that is meaningless out of context (a bare number, "click here"), focus left at the top of the page after scrolling to a target, headings or lists built from plain `div`s, missing alt text on images in states no e2e test ends on
- **Browser compatibility**: use of newer JS/CSS APIs (e.g., `structuredClone`, `container queries`, `:has()`) without checking if they're supported by the target browsers
- **Map rendering issues**: changes to GeoJSON handling, layer ordering, or zoom-level thresholds that could cause visual glitches, missing regions, or overlapping labels on the map
- **URL and routing breakage**: changes to URL structure or query parameters that would break existing bookmarks, shared links, or SEO — the site has publicly indexed pages
- **Typos in user-facing strings**: misspellings in UI text, labels, error messages, and tooltip content — these are not caught by linters
- **Inconsistent formatting of displayed numbers**: mixing different decimal places, missing thousands separators, or inconsistent handling of negative values/percentages across the UI
- **Sorting stability and locale issues**: sorting strings that include place names with accents, hyphens, or numbers — default sort may produce unexpected orderings
- **Reimplemented utilities**: a new helper or hook that duplicates something already in `react/src/utils/` — search there before accepting one
- **Reusable code left inline**: a helper or hook that isn't tied to its feature (generic math, text, async, React state) written inside a feature file instead of `react/src/utils/`, even if it has one caller today

## Persistent data API (`urbanstats-persistent-data/`)

- **API contract changes**: modifications to the FastAPI endpoints that break existing frontend callers without updating both sides
- **Security**: SQL injection via raw queries, missing auth checks on endpoints, user input passed unsanitized to file paths or shell commands
- **Schema drift in SQLite**: changes to the database schema without a migration path for existing production data
- **Data loss risks**: operations that overwrite or delete data without confirmation, backup, or undo path

## Any code

- **Logic errors**: off-by-one mistakes, wrong comparison operators, inverted conditions, missing edge cases (empty arrays, null/undefined, division by zero)
- **Copy-paste errors**: duplicated code where one copy wasn't updated (e.g., wrong variable name, leftover hardcoded value from the original)
- **Misleading names**: variables, functions, or parameters whose names don't match what they actually do, especially after refactoring
- **Broken error handling**: catch blocks that swallow errors silently, or error paths that leave the app in an inconsistent state
- **Dead code paths**: conditions that can never be true, unreachable branches after early returns, or feature-flagged code where the flag is permanently on/off
- **Stale comments**: comments that describe behavior the code no longer has, or TODO comments referencing completed work
- **Hardcoded values that should be constants or config**: magic numbers, URLs, or thresholds buried in logic that will be hard to find and update later
- **New dependencies**: added without clear justification, especially large or unmaintained packages
- **Test coverage gaps**: new code paths or branches that aren't exercised by any existing test, especially edge cases in statistical computations

## Writing the review

Both the `/claude-review` GitHub workflow and the local `claude-review` skill follow this section.
Only where the diff comes from and where the review goes differ between them.

Review the diff for code quality and best practices, potential bugs, performance, security, and test
coverage, as well as the items above. Be constructive and helpful.

Each finding is about specific lines in the new version of a file: a path, the first and last line
it covers (`start_line` and `line`, leaving out `start_line` for a single line), and a
comment. When suggesting a concrete code change, put the replacement in a GitHub suggestion block
instead of a plain code block:

````suggestion
replacement line(s) here
````

A suggestion replaces exactly the lines from `start_line` to `line`, so set them to the first and
last affected line. Only use a suggestion block when you can provide a complete, correct replacement.
If the fix needs broader context or is ambiguous, explain it in prose instead.

The review's summary is only for an overarching issue with the change as a whole. Don't summarize
the findings in it and don't praise. If there are no findings, the review is exactly "LGTM", which
confirms that the review ran.
