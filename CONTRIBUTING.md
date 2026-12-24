# Contributing to Log Meridian

Start from the source archive or a checkout. The offline archive is for running the viewer. Use synthetic records in issues, fixtures, screenshots and reports. See [security and local data](SECURITY.md) for sensitive findings.

## Reproduce the build

Use Node 22 or newer and npm. The release check used Node 25.8.1, npm 11.11.0 and the committed lockfile on Windows. Install packages only during development. In the project root run the following commands.

```sh
npm ci --no-audit --no-fund
npm test
npm run test:viewer
```

`npm test` builds both TypeScript targets and the standalone HTML before running the Node tests. `npm run build` just rebuilds. `npm run test:viewer` uses Playwright Core and an installed Chrome. Set `LM_BROWSER=msedge` for an installed Edge. Tests launch temporary profiles and open the local HTML. Set `LM_SHOTS` to an existing empty directory to capture the synthetic workflow.

Edit the TypeScript files and viewer template. The build regenerates `dist/` and `Log-Meridian.html`. Leave dependency versions pinned and retain notices. Use the same tool versions and source line endings when comparing artifact bytes. The reference SHA-256 is in the release checksums. To inspect your own HTML hash, run `Get-FileHash Log-Meridian.html` in PowerShell or `sha256sum Log-Meridian.html` on Linux.

## Where to work

- `tests/` contains the Node tests. The browser workflows in `tests/viewer/` run separately with `npm run test:viewer`.
- `benchmarks/` contains the harnesses and fixture generators. Keep published measurements in `benchmarks/results/`. New reports default to the ignored `benchmarks/local/` directory.
- `scripts/` contains the build and release tools. `lab/` serves the root `index.html` for the experiment described in `docs/LM-001.md`.
- `docs/` contains the [user guide](docs/USER-GUIDE.md), parser reference, sample profile, screenshot and [benchmark history](docs/BENCHMARKS.md).
- `src/engine.ts`, `pages.ts` and `framing.ts` handle indexing, retrieval and logical record boundaries.
- `src/parser.ts`, `xml.ts`, `web-logs.ts`, `time.ts` and `correlation.ts` hold the interpretation rules. Keep raw evidence available. Update the [profile schema](docs/parser-profile-v1.schema.json), [authoring guide](docs/PARSER-GUIDE.md) and compatibility tests together if the profile contract changes.
- `src/query-worker.ts`, `scan-keys.ts`, `metrics.ts` and `order.ts` handle full-file work. Retain bounded reads, cancellation, clear coverage limits and the fallback without browser storage.
- `src/whole-trace.ts` scans one breadth-first layer at a time using `src/scan-keys.ts`. Keep window and whole-file path rules in `src/correlation.ts`. `viewer/trace.ts` presents links and coverage. A cancelled scan must never publish partial results. Keep the simple identifier rules in `scan-keys.ts` consistent with the mixed byte guards in `src/blocks.ts`. Test any new parser transformations against an unindexed scan, including at read boundaries.
- `src/workspace.ts` validates versioned snapshots and samples local files. `viewer/storage.ts` manages opt-in saves independently of temporary indexes. `viewer/restore.ts` checks a staged worker before the UI switches sessions.
- `src/index-cache.ts` packs and validates optional reusable indexes. Bump its format version if checkpoint, block filter, fingerprint or framing semantics change. `viewer/indexes.ts` requests completed indexes from the live worker. Browser saves retain string keys for JSON and use separate array keys for indexes in the same atomic transaction.
- `src/library.ts` validates version 1 query and profile collections. `viewer/libraries.ts` manages review and transfer. `viewer/library-store.ts` compares the last reviewed value inside the write transaction to reject stale edits across tabs.
- `src/report.ts` builds bounded evidence and projects the selected fields for both exports. `viewer/reports.ts` manages the draft and its downloads. Keep imported values as text and both exports consistent with their previews.
- `viewer/` contains the interface. Use text nodes for untrusted values and keep keyboard shortcuts, narrow layouts and both themes usable.
- `src/payment.ts` contains the fictional case. Keep calibration evidence independent of the failed transaction.

## Verification and packaging

Run `npm run bench:release -- --quick` for a 100 MiB smoke benchmark. Use `npm run bench:mixed -- --quick` to check XML, W3C, access, Nginx errors, Syslog, JSONL and text interleaved within one file. Omit `-- --quick` for the full run. The full command includes a 10 GiB fixture and needs at least 13 GiB free. Use a different `LM_REPORT` path for each run you want to keep. Leave `LM_FIXTURES` unset to create and clean up temporary fixtures. Compare the same workload, hardware, browser and cache conditions. Report unexpected regressions and incomplete passes.

Run `npm run bench:performance` to measure the 100 MiB and 10 GiB JSONL files and two file-backed prefixes. Add `-- --mixed` for the interleaved workload or `-- --quick` for the small file only. The harness counts the File slices requested by isolated workers. Point `LM_VIEWER` to another standalone HTML file for replay. Set `LM_BUILD` to label a run and choose a different `LM_REPORT` for each. To compare two builds on identical input, set `LM_FIXTURES` to a directory containing `100.jsonl` and `10240.jsonl` produced by `structuredFixture` in `benchmarks/structured-fixture.mjs`. For mixed files use the fourth argument `true` and the resulting `.mixed.log` files. The harness never removes supplied fixtures.

Use `npm run bench:workspace` to include a JSON round trip at 100 MiB and 10 GiB. The harness clears the old index before relinking, then checks the selected last record and note. Append `-- --mixed` for the mixed-format run. The intermediate sizes reuse the large file as a prefix and measure normal navigation and search only.

Use `npm run bench:report` to select three records across each file, preview the evidence and check HTML and Markdown exports. Use `-- --mixed` for mixed files. The requested-byte counter covers worker file slices during preview. Tests verify that changing redaction and exporting require no further reads.

Use `npm run bench:whole-trace` for JSONL or add `-- --mixed` for mixed records. The harness puts the selected transaction and a CSV bridge in two additional files. It verifies the remote request in the large source lies outside the window, checks the two passes and evidence, then opens the original row. Requested bytes are logical File slices across all sources. Replay the earlier HTML on the same mixed file with `-- --mixed --ten-only` and `LM_VIEWER`. Unset `LM_VIEWER` to measure the current build. Check the trace results and bytes before comparing times.

Use `npm run bench:libraries` for JSONL or add `-- --mixed` for mixed logs. The harness stores the selective query, resets the editor and reloads it before execution. It also saves the parser profile, changes the draft and loads the original without applying it. Both round trips assert zero extra source bytes in the viewer worker. Each run uses a disposable browser profile. To compare mixed files at 10 GiB only, use `-- --mixed --ten-only` with both `bench:performance` for the earlier viewer and `bench:libraries` for this one. Keep `LM_FIXTURES` identical between runs.

Use `npm run bench:indexes` to measure opt-in browser saves and verified reuse. Each size reloads the page, links the source again, checks the last record and annotation and repeats the original searches. The harness compares the requested bytes before and after restoration and clears its browser save. Add `-- --mixed` for mixed files. Add `-- --sampled` to measure fast checks on immutable sources, or combine the flags as `-- --mixed --sampled`. Use `-- --repeat-5g` for the isolated 5 GiB JSONL repeat. Use `-- --mixed --sampled --ten-only` to repeat just the largest mixed case. Run `npm run bench:performance -- --mixed --ten-only` with `LM_VIEWER` pointing at the previous viewer to compare fresh indexing on the same fixture.

To package a reviewed build, run `pwsh -NoProfile -File ./scripts/package-release.ps1` with PowerShell 7 or newer. The default uses the package version, including a release candidate suffix such as `-rc.2`. Rebuild after changing the version. The script checks the viewer title, writes offline and source ZIPs plus SHA-256 checksums under `release/` and verifies each archived entry against the input file. Choose an empty output directory with `-Destination` for subsequent runs. Inspect the source tree first, including the scripts and TypeScript modules. Publishing is separate.

## Submit a change

Keep one reason for each pull request. Explain the observed problem, the change, evidence from tests, and any effects on privacy, memory, compatibility or accessibility. Include a small regression fixture and before-and-after timings for performance changes. Use branches such as `fix/parser/preserve-quoted-fields` and Conventional Commits such as `fix(parser): preserve quoted fields`. Avoid unrelated formatting, generated fixtures and private logs.
