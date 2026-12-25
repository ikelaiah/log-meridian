# Log Meridian benchmarks

[Quick checks](#quick-checks) · [Choose a workload](#choose-a-workload) · [Compare builds](#compare-builds-on-identical-input) · [Latest results](#latest-results) · [Benchmark history](BENCHMARK-HISTORY.md)

## Run benchmarks

Use Node.js 22 or newer and npm. From the project root, run `npm ci` and follow the [test instructions](../CONTRIBUTING.md#set-up-and-test). Browser runs use an installed copy of Chrome by default. Set `LM_BROWSER=msedge` to use Edge. The npm benchmark scripts rebuild the standalone viewer before each run.

### Quick checks

```sh
npm run bench:release -- --quick
npm run bench:mixed -- --quick
```

Each command tests 100 MiB. The release check measures JSONL indexing, navigation, selective search, regex and unfiltered analysis. The mixed check interleaves XML, IIS W3C, access logs, Nginx errors, Syslog, JSONL and text. It checks detected formats, row and byte positions, filters, durations and result navigation.

Omit `-- --quick` to include 10 GiB. Allow at least 13 GiB free for these full runs. For just the 1 GiB and 5 GiB mixed files, use `npm run bench:mixed -- --intermediate`.

Published reports live in `benchmarks/results/`. Local runs write to the ignored `benchmarks/local/` directory. Several commands share a filename and overwrite the previous local report. Set `LM_REPORT` to a fresh path for each result you want to keep. Replay scripts use `LM_REPLAY`. Leave `LM_FIXTURES` unset to generate and clean up temporary files.

## Latest results

The latest published measurements come from Phase 15 on 24 December 2026. Each synthetic 10 GiB file contained 41,943,040 lines. The viewer ran offline in Chrome 159 on Windows with an Intel Core i7-11800H and 15.75 GiB of RAM.

| 10 GiB input | First view | Index | Selective search | Trace after indexing | Bytes requested by trace |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Mixed](../benchmarks/results/phase15-mixed.json) | 99.8 ms | 133.09 s | 3.43 s | 1.56 s | 83.94 MiB |
| [Mixed repeat](../benchmarks/results/phase15-repeat.json) | 123.8 ms | 136.94 s | 4.32 s | 1.60 s | 83.94 MiB |
| [JSONL](../benchmarks/results/phase15-jsonl.json) | 85.4 ms | 102.04 s | 10.48 s | 1.32 s | 183.94 MiB |

All three traces followed two links across three sources and reached row 41,943,037. The selective search matched 1,536 mixed records and 83 JSONL records.

**Indexing and tracing have different costs.** On the same mixed file, the [Phase 14 replay](../benchmarks/results/phase15-baseline.json) took 104.64 s to index and 523.03 s to trace. Both Phase 15 runs spent longer indexing, then traced the transaction in under two seconds. The trace requested 83.94 MiB of file slices across both passes, down from 20 GiB. Physical disk traffic can differ.

These traces used selective identifiers. Common values or custom mappings can require up to four full reads. Cache state and background activity also affect timings. See the [full Phase 15 results](BENCHMARK-HISTORY.md#phase-15-measurements) for smaller inputs, memory samples, jump latency and the earlier build comparisons.

To run the same workloads on the current checkout, use `npm run bench:whole-trace` for JSONL and `npm run bench:whole-trace -- --mixed` for mixed logs. Choose a different `LM_REPORT` path for each run.

## Choose a workload

These commands measure navigation and search at 100 MiB, 1 GiB, 5 GiB and 10 GiB. The intermediate sizes use prefixes of the 10 GiB file. Allow at least 13 GiB free for a full run. Each command defaults to JSONL. Append `-- --mixed` for interleaved logs, `-- --quick` for 100 MiB or `-- --ten-only` for 10 GiB. Combine options after a single separator, as in `npm run bench:workspace -- --mixed --quick`.

| Command | What it checks |
| --- | --- |
| `npm run bench:performance` | Indexing, jumps, selective queries and literal search. The worker counters measure requested file slices, which can differ from physical disk reads. |
| `npm run bench:workspace` | Save and restore workspace JSON at 100 MiB and 10 GiB. Clear the old index, relink the source and verify the selected last record and note. The intermediate sizes cover navigation and search only. |
| `npm run bench:report` | Preview three records and verify HTML and Markdown downloads. The byte count covers preview reads. Tests check that redaction changes and exports need no further reads. |
| `npm run bench:whole-trace` | Follow two links from a transaction through a CSV bridge to a request outside the visible window. Check both passes, inspect the evidence and open the original row. Requested bytes cover all three sources. Large mixed files can take several minutes per pass. |
| `npm run bench:libraries` | Save a selective query, reset the editor and reload it before execution. Save a parser profile, change the draft and reload the original without applying it. Both round trips must read zero extra source bytes in the viewer worker. |
| `npm run bench:indexes` | Save indexes in IndexedDB, reload, relink and verify the source. Check the last record and annotation, compare requested bytes for both searches before and after restore, then clear the browser save. |

For index reuse, enable IndexedDB. Use `-- --sampled` for fast checks on immutable logs, `-- --mixed --sampled` for mixed logs or `-- --mixed --sampled --ten-only` for the largest mixed case. Use `-- --repeat-5g` for the isolated 5 GiB JSONL repeat.

## Compare builds on identical input

1. Use the same hardware, browser, workload and cache conditions. The harness uses disposable browser profiles. Record any differences, regressions or incomplete passes.
2. To reuse structured fixtures, set `LM_FIXTURES` to a directory containing `100.jsonl` and `10240.jsonl`. Generate them with `structuredFixture(dir, mib)` from `benchmarks/structured-fixture.mjs` for `mib` values 100 and 10240. For mixed logs use `structuredFixture(dir, mib, false, true)` to produce `100.mixed.log` and `10240.mixed.log`. The harness leaves supplied fixtures in place.
3. Point `LM_VIEWER` to the earlier standalone HTML file. Set `LM_BUILD` to label the run and `LM_REPORT` to a new output path. Run the baseline command below.
4. Unset `LM_VIEWER` to test the current build. Keep `LM_FIXTURES` unchanged, update `LM_BUILD` and `LM_REPORT`, then run the comparison. Verify results and requested bytes before comparing timings.

| 10 GiB mixed comparison | Earlier viewer | Current viewer |
| --- | --- | --- |
| Whole-file tracing | `npm run bench:whole-trace -- --mixed --ten-only` | Repeat the same command |
| Saved libraries | `npm run bench:performance -- --mixed --ten-only` | `npm run bench:libraries -- --mixed --ten-only` |
| Fresh indexing versus reuse | `npm run bench:performance -- --mixed --ten-only` | `npm run bench:indexes -- --mixed --sampled --ten-only` |

## Other benchmarks

Append `-- --quick` to these npm commands for a smaller run. Full runs include a 10 GiB file. Allow at least 13 GiB free unless the table specifies more.

| Command | Workload |
| --- | --- |
| `npm run bench:analysis` | Offline analysis on 100 MiB and 10 GiB JSONL files. |
| `npm run bench:scale` | Broad regex, unfiltered analysis, three filters and source jumps at both sizes. |
| `npm run bench:order` | Index 100 MiB, 1 GiB, 5 GiB and 10 GiB. Order the largest file, check result positions and verify index removal. Allow 15 GiB free and enable IndexedDB. |
| `npm run bench:time` | JSONL indexing, seeks and timeline windows at 100 MiB and 10 GiB. |
| `npm run bench:trace` | Add partner files, transaction reconstruction and exact scans to the timeline benchmark. |
| `npm run bench:structured` | JSONL and a 1 GiB multiline CSV. Allow 14 GiB free. Use `-- --csv-only` for three CSV passes. |
| `npm run bench:viewer` | Viewer navigation and repeated close/reopen cycles. The quick run uses 100 MiB. |

After `npm run build`, use `node benchmarks/correlation-bench.mjs` for labelled chains and drift cases, or `node benchmarks/timestamp-bench.mjs` to compare query evaluation with timeline interpretation on distinct UTC timestamps. Add `--browser` to the timestamp command for three offline browser passes. Set `LM_BASELINE` to an earlier standalone HTML file for comparison and `LM_REPORT` to a new output path.

For the original engine smoke test, run `npm run bench -- --smoke`. The [LM-001 lab instructions](BENCHMARK-HISTORY.md#run-the-lab-locally) cover the full experiment and replay.

### Replay the viewer benchmark

To retain fixtures for an independent replay, run this command from the project root. It creates a new `fixtures` directory. The files consume over 10 GiB until you remove them.

```sh
node --input-type=module -e "import {generate} from './benchmarks/fixture.mjs'; import {writeFile,mkdir} from 'node:fs/promises'; await mkdir('fixtures'); for(const n of [100,10240]){const f=await generate('fixtures',n);await writeFile(f.path+'.json',JSON.stringify(f))}"
```

Set `LM_FIXTURES` to that directory for `npm run bench:viewer`. Run `node benchmarks/viewer-replay.mjs fixtures/10240.log` to repeat the chunk experiment and viewer measurements.
