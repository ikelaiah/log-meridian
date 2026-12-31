# Phase 16 tracing investigation

The largest gain came from retaining block filtering for literal-preserving mixed mappings. The mapped trace fell from 47 minutes 21 seconds to 0.59 seconds. Dense message decoys still force four reads, but rejecting records before decoding reduced the median trace by 69%. All 14 candidate cases passed on 10 GiB files. The secondary baseline series was interrupted after six cases.

## Primary results

Times in seconds for three trials per build. The middle figure is the median. Each trace returned five events across three sources, four completed passes and one excluded conflict. All navigated to zero-based row 41,943,037 at byte 10,737,417,472. File slice counts include both partners and exclude indexing and navigation.

| Case | Baseline min / median / max | Candidate min / median / max | Median change | Requested bytes before → after |
|---|---|---|---|---|
| alias4 | 0.497 / 0.542 / 0.691 | 0.480 / 0.541 / 0.704 | −0.001 s (−0.17%) | 16,581,380 → 16,581,380 |
| mapped4 | 2776.41 / 2841.43 / 2946.56 | 0.397 / 0.589 / 0.738 | −2840.84 s (−99.98%) | 42,949,673,732 → 16,581,380 |
| dense4 | 934.77 / 966.87 / 984.97 | 296.80 / 297.37 / 331.16 | −669.50 s (−69.24%) | 42,949,673,732 → 42,949,673,732 |

| Median, baseline → candidate | Index MiB/s | Index + trace s | First worker progress ms | Navigation ms |
|---|---|---|---|---|
| alias4 | 69.0 → 76.1 | 148.91 → 135.28 | 101.9 → 62.1 | 3.4 → 4.1 |
| mapped4 | 70.8 → 75.9 | 2985.33 → 135.55 | 87.3 → 109.7 | 5.4 → 3.9 |
| dense4 | 68.1 → 75.4 | 1117.21 → 433.11 | 85.1 → 90.4 | 4.4 → 3.3 |

First progress precedes any trace. Neither indexing nor page retrieval changed. Mapped first progress rose 22.4 ms and alias navigation rose 0.7 ms with overlapping ranges. Treat these and throughput differences as unresolved timing variation. Cache, host load, power mode and physical disk traffic were uncontrolled. Three observations do not establish significance.

## Diagnosis and trade-offs

On the separate 16 MiB first-pass profile, the old mapped path decoded 65,538 records and called the top-level parser 65,536 times. Any custom mapping disabled the directory. The candidate decoded 16,130 and parsed two. It permits the existing filter when mixed mappings preserve spelling, with conservative fallbacks for synthesized fields and unsafe IDs. Late field names need no sample-based inference. The final semantic check remains mandatory.

The dense case accepted every block. Its first pass went from 65,538 to 16,134 decodes while both builds parsed seven records. The new forward cursor checks raw bytes for single IDs in safe blocks. The escaped final block still requires decoding. An earlier prototype rescanned chunk bytes for markup risk and took 5.11 s on a 100 MiB dense pilot. Reusing existing flags took about 3 s. We avoided a second index and a global ID map. Directory storage remains 2,561 × 4,096 bytes plus metadata. No saved format change or extra indexing pass. Linux process-group peak memory and GC breakdown were unavailable. Candidate diagnostic cancellation to replacement timeline response took 5.5–20.4 ms at 16 MiB.

## Secondary results

One 10 GiB worker run per available cell. Missing baseline cells were not completed when the run was interrupted. Every available pair matched fixture SHA-256. No latency claim rests on a single comparison.

| Case | Baseline s | Candidate s | Checked outcome |
|---|---:|---:|---|
| mixed | 2.167 | 1.018 | 3 events |
| jsonl | 2.036 | 1.491 | 3 events |
| json-map | 1.276 | 1.359 | Manual key, same 192,872,835 bytes as JSONL |
| hot100 | 5.354 | 4.603 | 102 events with correlation sentinel |
| hot101 | 3.897 | 3.558 | 102 events without sentinel |
| hot-block | 99.729 | 83.813 | 2,563 events and a full second main read |
| hot-exact | — | 1.265 | 10,000 complete |
| hot-cap | — | 1.244 | 10,000 partial, stopped during pass two |
| ignored | — | 0.277 | Only seed and bridge |

The candidate ran six fresh query workers per clock fixture. Times below are unbounded / bounded seconds. Neither full clock baseline completed.

| Fixture | A, unspecified | B, DMY earlier | C, MDY later |
|---|---|---|---|
| clock-flat | 538 / 555 | 574 / 562 | 575 / 540 |
| clock-varied | 937 / 915 | 952 / 949 | 1012 / 985 |

Both fixtures returned 41,943,040 unbounded rows. A left 23,592,960 unplaced and returned 13,107,200 range hits. B and C each left 13,107,200 unplaced and returned 15,728,640 range hits. Bounded queries had zero unplaced hits. Timeline checks covered DST gaps and folds, conflicting offsets, ambiguous dates, exact nanoseconds and both sides of 2 and 4 GiB. First-page coordinates, histogram totals and half-open bounds passed. Phase 17 should profile varied timestamp parsing and the 1,024-entry cache before changing it.

## UI controls and verification

The original Phase 15 UI harness, run once per build and format, reached displayed row 41,943,037. Its times include UI interaction and are separate from the worker tables. The two read counts match the historical Windows measurements.

| 10 GiB UI, baseline → candidate | First view ms | Index s | Selective query s | Trace s | Trace bytes |
|---|---|---|---|---|---|
| Mixed | 179 → 203 | 170.08 → 142.37 | 4.82 → 4.26 | 2.30 → 0.87 | 88,015,235 |
| JSONL | 267 → 265 | 110.97 → 119.09 | 9.01 → 7.64 | 2.83 → 1.72 | 192,872,835 |

All 143 Node tests and six viewer scripts passed with offline HTTPS delivery. Managed Chromium denied file navigation. Direct file delivery remains unverified. An initial clock smoke attempt failed to capture the query worker until the harness opened the analysis dialog. All 14 smoke cases then passed.

## Reproduction and evidence

Linux on AMD EPYC 9V74, Chromium 156.0.8078.79, Node 24.22.3, Playwright Core 1.55.0. The [baseline](../benchmarks/results/phase16-baseline.json) and [candidate](../benchmarks/results/phase16-candidate.json) include per-run timings, browser and viewer identities, fixture digests, evidence and per-pass reads. Case order alternated within each build. Baseline trials preceded implementation. Fresh browser profiles did not clear OS caches. See [secondary baseline](../benchmarks/results/phase16-secondary-baseline.json), [secondary candidate](../benchmarks/results/phase16-secondary-candidate.json) and the phase16-ui and diagnostic files in [results](../benchmarks/results/).

Local changes cover benchmark infrastructure (e454c80, 9b5396e), baseline evidence (9d28f40), scan-keys.ts, whole-trace.ts, the generated standalone HTML and performance tests (31c2de6), secondary cases and results (2777c2e), viewer test delivery and documentation (db931fe). The version remains 1.0.3.

From the project root, use a disposable destination for each report. See [benchmark options](BENCHMARKS.md#phase-16-adversarial-tracing) for browser selection, disk requirements and smaller sizes.

```sh
npm ci --no-audit --no-fund
npm test
LM_TEST_ORIGIN=offline-https npm run test:viewer
mkdir -p benchmarks/local
for rev in 5ce5038 31c2de6; do
  git show "$rev:Log-Meridian.html" > "benchmarks/local/$rev.html"
  export LM_VIEWER="benchmarks/local/$rev.html" LM_BUILD="$rev"
  LM_REPORT="benchmarks/local/$rev.json" node benchmarks/adversarial-bench.mjs --primary --ten-only --repeat 3
  LM_REPORT="benchmarks/local/$rev-extra.json" node benchmarks/adversarial-bench.mjs --secondary --ten-only
done
node benchmarks/adversarial-summary.mjs benchmarks/local/5ce5038.json benchmarks/local/31c2de6.json
```
