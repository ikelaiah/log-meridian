# Contributing to Log Meridian

Use synthetic logs in issues, tests, screenshots and reports. For sensitive findings, follow the [security guidance](SECURITY.md).

## Set up and test

Start from a checkout or the source archive with Node.js 22 or newer and npm. From the project root, run these commands.

```sh
npm ci --no-audit --no-fund
npm test
npm run test:viewer
```

- `npm test` builds both TypeScript targets and the standalone viewer, then runs the Node tests in `tests/`. Use `npm run build` to rebuild on its own.
- `npm run test:viewer` runs `tests/viewer/` against the local HTML in a temporary Chrome profile. It covers reloads, relinking, cancellation, annotations, privacy controls and storage failures. For Edge, set `LM_BROWSER=msedge`. For screenshots, point `LM_SHOTS` to an existing empty directory.

If browser policy prevents file navigation, run `LM_TEST_ORIGIN=offline-https npm run test:viewer` in a POSIX shell. Playwright serves the built HTML in memory at a synthetic HTTPS origin with networking offline. This checks hosted delivery. Keep the default local file checks for release testing.

Edit the TypeScript sources, viewer template and styles. The build regenerates `dist/` and `Log-Meridian.html`. Keep dependency versions pinned and retain license notices.

## Where to work

See the [implementation notes](docs/IMPLEMENTATION.md) for parsing, search, trace coverage, clock estimates and storage rules.

| Area | Files and checks |
| --- | --- |
| Reading files | `src/engine.ts`, `src/pages.ts` and `src/framing.ts` handle indexing, retrieval and record boundaries. Test records that cross read boundaries. |
| Parsing | See `src/parser.ts`, `src/xml.ts`, `src/web-logs.ts` and `src/time.ts`. Preserve raw evidence. For profile changes, update the [schema](docs/parser-profile-v1.schema.json), [parser guide](docs/PARSER-GUIDE.md) and compatibility tests together. |
| Queries and tracing | Start with `src/query-worker.ts` and `src/whole-trace.ts`. Keep reads bounded, report coverage limits and preserve the fallback without browser storage. Cancelled traces must never publish partial results. |
| Saved data | See `src/workspace.ts`, `src/index-cache.ts` and `src/library.ts`. Keep storage opt-in, restore sessions only after validation and reject stale library writes across tabs. |
| Sample investigation | In `src/payment.ts`, keep the clock calibration evidence independent of the failed transaction. |
| Viewer and reports | Use text nodes for untrusted values in `viewer/`. Check keyboard access, narrow layouts and both themes. Keep the preview and both exports consistent across `src/report.ts` and `viewer/reports.ts`. |

Keep window and whole-file trace rules together in `src/correlation.ts`. When changing parser transformations, compare indexed and unindexed scans. Check that the identifier rules in `src/scan-keys.ts` agree with the filters in `src/blocks.ts`.

Save workspace JSON and reusable indexes in one atomic transaction. Keep string keys for snapshots and array keys for indexes. Bump the index format version if checkpoint, filter, fingerprint or framing semantics change.

## Submit a change

1. Keep each pull request focused on one problem. Use a branch such as `fix/parser/preserve-quoted-fields` and a Conventional Commit such as `fix(parser): preserve quoted fields`.
2. Add a small regression test where applicable and update the [user guide](docs/USER-GUIDE.md) for behavior changes. Leave private logs, generated fixtures and unrelated formatting out of the diff.
3. Explain the problem, the fix, how you tested it and any effects on privacy, memory, compatibility or accessibility. For performance changes, [run comparable benchmarks](docs/BENCHMARKS.md#run-benchmarks) and include before-and-after timings, regressions and incomplete runs.

## Verification and packaging

For a release, inspect the source tree and rebuild after any version change. With PowerShell 7 or newer, run `pwsh -NoProfile -File ./scripts/package-release.ps1`. The script checks the viewer version, creates offline and source ZIPs with SHA-256 checksums under `release/` and verifies each archived file. Use `-Destination` with an empty directory for another run. Publishing is separate.

To compare the HTML with the release checksums, match the source line endings and tool versions used on Windows (Node 25.8.1 and npm 11.11.0). Run `Get-FileHash Log-Meridian.html` in PowerShell or `sha256sum Log-Meridian.html` on Linux.

## Publish the viewer on GitHub Pages

When publishing a release, including a release candidate, update the README download links and checksum filename for that tag. Verify the release's `Log-Meridian.html` against its published SHA-256 checksum, then copy it unchanged to `index.html` on the `gh-pages` branch. Keep `.nojekyll` and the license files in place.

After deployment, download the [online viewer](https://ikelaiah.github.io/log-meridian/) and confirm its SHA-256 matches the same release checksum. Check that the page shows **Hosted viewer** and the downloaded file shows **Local file** under **Local only**.
