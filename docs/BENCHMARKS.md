# Log Meridian benchmarks and project history

[Using Log Meridian](../README.md) · [Run benchmarks](#run-benchmarks) · [Compare builds](#compare-builds-on-identical-input) · [Run the original lab](#run-the-lab-locally)

These measurements cover synthetic logs. Each section describes the build and workload tested at that stage. Disk caching, background activity and the distribution of matching records can affect timings even on the same machine.

The Windows test host used an Intel Core i7-11800H with 15.75 GiB RAM, Windows 10.0.26300 and Chrome 159.0.8154.113. See [browser and hardware support](USER-GUIDE.md#browser-and-hardware-support) for the scope of browser testing.

| Workload | Measurements |
| --- | --- |
| Whole-file tracing | [Phase 15](#phase-15-measurements) · [Phase 14](#phase-14-measurements) |
| Libraries, saved indexes, reports and workspaces | [Phase 13](#phase-13-measurements) · [Phase 12](#phase-12-measurements) · [Phase 11](#phase-11-measurements) · [Phase 10](#phase-10-measurements) |
| Search, mixed formats and release checks | [Phase 9](#phase-9-measurements) · [Phase 8](#phase-8-measurements) · [Version 1.0.0](#version-100-measurements) |
| UTC ordering, analysis and correlation | [Phase 6](#phase-6-measurements) · [Phase 5](#phase-5-measurements) · [Phase 4](#phase-4-measurements) |
| Timeline, structured logs and the viewer | [Phase 3](#phase-3-measurements) · [Phase 2](#phase-2-measurements) · [Phase 1](#phase-1-measurements) |

## Phase 15 measurements

The [archived Phase 14 viewer](../benchmarks/results/phase15-baseline.json) and [current viewer](../benchmarks/results/phase15-mixed.json) opened the same 10 GiB mixed file in separate offline Chrome sessions on Windows. A [second run](../benchmarks/results/phase15-repeat.json) repeated the full 10 GiB mixed test, then a [second Phase 14 run](../benchmarks/results/phase15-control.json) repeated indexing, jumps and searches on the same file. The file contains 41,943,040 lines interleaving XML, IIS, access logs, Nginx errors, Syslog, JSONL and text. The [JSONL run](../benchmarks/results/phase15-jsonl.json) used the same deterministic generator as [Phase 14](../benchmarks/results/phase14-jsonl.json). Each 1 and 5 GiB input was a file-backed prefix of its 10 GiB source.

### Transaction tracing after indexing

Each investigation started in a checkout log. A CSV record linked its transaction ID to a request ID near the end of the large file. The harness verified two passes, three linked rows in three sources, one inferred link, its parent and key, and navigation to the original destination row. Trace time runs from **Trace all files** until results appeared. Requested bytes count source slices across both passes and all files. They exclude reads of in-memory summaries and can differ from physical disk traffic.

| Input | Trace | Requested | Trace peak | Destination row |
| --- | ---: | ---: | ---: | ---: |
| Phase 14 mixed 10 GiB | 523.03 s | 20,480.00 MiB | 677 MiB | 41,943,037 |
| Mixed 100 MiB | 127.8 ms | 3.94 MiB | 433 MiB | 409,597 |
| Mixed 1 GiB | 153.4 ms | 3.94 MiB | 392 MiB | 4,194,301 |
| Mixed 5 GiB | 146.9 ms | 3.94 MiB | 389 MiB | 20,971,517 |
| Mixed 10 GiB | 1.56 s | 83.94 MiB | 519 MiB | 41,943,037 |
| Mixed repeat 10 GiB | 1.60 s | 83.94 MiB | 471 MiB | 41,943,037 |
| JSONL 100 MiB | 102.0 ms | 3.94 MiB | — | 409,597 |
| JSONL 1 GiB | 142.5 ms | 7.94 MiB | 359 MiB | 4,194,301 |
| JSONL 5 GiB | 213.6 ms | 19.94 MiB | 381 MiB | 20,971,517 |
| JSONL 10 GiB | 1.32 s | 183.94 MiB | 427 MiB | 41,943,037 |

On the same 10 GiB mixed file, trace time fell from 523.03 s to 1.56 s and 1.60 s. Source requests fell from 20 GiB plus 386 bytes to 83.94 MiB in each run, a 99.59% reduction. All three runs reached row 41,943,037. The earlier [Phase 14 mixed benchmark](../benchmarks/results/phase14-mixed.json) took 380.88 s. The difference between those two Phase 14 timings illustrates why requested bytes matter alongside wall time.

### Viewing, indexing and search

Search returned 1,536 mixed rows or 83 JSONL rows. Find located the last ID. Jump tests checked byte offsets, parsed fields and identifiers at random positions and boundaries. Peaks are sampled private memory for the Chrome process group. Brief peaks can fall between samples. A dash means no sample was captured during that operation.

| Input | First view | Index | MiB/s | Index peak | Jump p95 | Search | Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Phase 14 mixed 10 GiB | 108.8 ms | 104.64 s | 97.9 | 346 MiB | 31.5 ms | 3.24 s | 416.9 ms |
| Mixed 100 MiB | 109.2 ms | 1.34 s | 74.4 | 327 MiB | 31.3 ms | 0.24 s | 92.9 ms |
| Mixed 1 GiB | 99.7 ms | 15.77 s | 64.9 | 465 MiB | 31.3 ms | 0.22 s | 87.0 ms |
| Mixed 5 GiB | 73.2 ms | 62.59 s | 81.8 | 409 MiB | 64.4 ms | 0.41 s | 84.6 ms |
| Mixed 10 GiB | 99.8 ms | 133.09 s | 76.9 | 621 MiB | 47.6 ms | 3.43 s | 496.3 ms |
| Mixed repeat 10 GiB | 123.8 ms | 136.94 s | 74.8 | 446 MiB | 47.9 ms | 4.32 s | 531.5 ms |
| JSONL 100 MiB | 739.9 ms | 1.93 s | 51.7 | 481 MiB | 31.1 ms | 0.24 s | 100.3 ms |
| JSONL 1 GiB | 82.1 ms | 10.71 s | 95.6 | 433 MiB | 31.3 ms | 0.55 s | 119.6 ms |
| JSONL 5 GiB | 96.0 ms | 51.41 s | 99.6 | 411 MiB | 31.5 ms | 0.91 s | 170.3 ms |
| JSONL 10 GiB | 85.4 ms | 102.04 s | 100.4 | 407 MiB | 31.3 ms | 10.48 s | 1060.1 ms |

The faster trace has an indexing cost. Indexing the 10 GiB mixed file took 133.09 and 136.94 s. Phase 14 took 104.64 s before them and 123.30 s on the subsequent control run (83.0 MiB/s, 466 MiB peak, 31.5 ms jump p95, 3.32 s search). The repeat at 74.8 MiB/s fell just below the 75 MiB/s target. For this case, adding initial indexing and the trace gives 134.65 and 138.54 s, compared with 627.67 s on the Phase 14 replay. These sums exclude the time spent navigating and setting up the investigation.

The 10 GiB JSONL trace took 1.32 s, compared with 0.93 and 1.28 s in Phase 14. The selective search was slower at 10.48 s versus 6.33 and 8.23 s. All JSONL trace and search source byte counts matched Phase 14. The first view of the 100 MiB JSONL file also took longer than the larger inputs. Neither timing comparison isolates a cause.

The two size series checked 568 jumps in total. Across all eight cases, the trace summaries, coverage, destination rows, search counts and aggregate statistics matched the Phase 14 reports. Tests compare indexed and unindexed matching, including escaped and split IDs, custom mappings, saturated filters, damaged records and older indexes.

These synthetic transactions use selective identifiers. Common values, dense filters, unusual encodings and manual mappings can still require up to four full reads. The runs did not control disk caching, background load or browser scheduling. To repeat the comparison, see [Compare builds on identical input](#compare-builds-on-identical-input).

## Phase 14 measurements

The [first JSONL run](../benchmarks/results/phase14-jsonl.json), [JSONL repeat](../benchmarks/results/phase14-repeat.json) and [mixed run](../benchmarks/results/phase14-mixed.json) used offline Chrome on Windows. Each run checked 284 random and boundary jumps with parsed field, ID and byte offset assertions. The 1 and 5 GiB inputs were file-backed prefixes. Each 10 GiB source contained 41,943,040 lines. The mixed file interleaved XML, IIS, web access, Nginx errors, Syslog, JSONL and text.

### Initial viewing and search

Peak is the sampled private memory of the Chrome process group during indexing. The selective search returned 83 matches on JSONL and 1,536 on mixed records. Find located the last ID.

| Input | First view | Index | MiB/s | Index peak | Jump p95 | Search | Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 86.8 ms | 0.66 s | 151.9 | 312 MiB | 31.5 ms | 0.20 s | 92.8 ms |
| JSONL 1 GiB | 70.8 ms | 42.71 s | 24.0 | 444 MiB | 46.0 ms | 1.52 s | 94.1 ms |
| JSONL 5 GiB | 104.0 ms | 78.04 s | 65.6 | 500 MiB | 31.5 ms | 0.93 s | 173.1 ms |
| JSONL 10 GiB | 71.8 ms | 90.38 s | 113.3 | 618 MiB | 31.6 ms | 6.33 s | 810.4 ms |
| Repeat 100 MiB | 111.2 ms | 1.32 s | 75.9 | 332 MiB | 31.4 ms | 0.26 s | 83.7 ms |
| Repeat 1 GiB | 73.2 ms | 14.40 s | 71.1 | 458 MiB | 31.4 ms | 0.53 s | 122.2 ms |
| Repeat 5 GiB | 84.0 ms | 43.50 s | 117.7 | 448 MiB | 31.6 ms | 0.70 s | 164.8 ms |
| Repeat 10 GiB | 74.3 ms | 119.47 s | 85.7 | 577 MiB | 41.7 ms | 8.23 s | 1084.0 ms |
| Mixed 100 MiB | 154.6 ms | 1.33 s | 75.1 | 328 MiB | 31.0 ms | 0.27 s | 104.8 ms |
| Mixed 1 GiB | 149.4 ms | 15.99 s | 64.0 | 417 MiB | 31.4 ms | 0.30 s | 94.6 ms |
| Mixed 5 GiB | 100.2 ms | 60.06 s | 85.2 | 503 MiB | 31.6 ms | 0.42 s | 109.3 ms |
| Mixed 10 GiB | 108.6 ms | 110.58 s | 92.6 | 423 MiB | 47.7 ms | 2.90 s | 404.8 ms |

### Two-link trace across three sources

The harness returned the large source to its first row, opened a small checkout log and a CSV bridge, then started the trace from the checkout transaction. The initial windows contained only the first two linked events. The first pass located the CSV transaction and the second followed its request ID back to the large source. The harness required exactly three linked rows across three sources with one inferred link, checked the parent and key in its explanation and navigated to the original record with three rows remaining after the target.

Trace time starts at **Trace all files** after indexing and opening the timeline. It ends when the worker results are displayed, before navigating to the distant source row. Requested bytes count worker File slices across all sources and both passes. Block summaries in memory are excluded. Actual disk traffic depends on caching. Peak sampling can miss brief operations. A dash means no sample was captured for that phase.

| Input | Trace | Requested | Trace peak | Destination row |
| --- | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 85.2 ms | 3.94 MiB | 424 MiB | 409,597 |
| JSONL 1 GiB | 116.9 ms | 7.94 MiB | 368 MiB | 4,194,301 |
| JSONL 5 GiB | 193.0 ms | 19.94 MiB | 393 MiB | 20,971,517 |
| JSONL 10 GiB | 932.6 ms | 183.94 MiB | 448 MiB | 41,943,037 |
| Repeat 100 MiB | 86.2 ms | 3.94 MiB | — | 409,597 |
| Repeat 1 GiB | 143.6 ms | 7.94 MiB | 410 MiB | 4,194,301 |
| Repeat 5 GiB | 184.6 ms | 19.94 MiB | 376 MiB | 20,971,517 |
| Repeat 10 GiB | 1.28 s | 183.94 MiB | 424 MiB | 41,943,037 |
| Mixed 100 MiB | 3.59 s | 200.00 MiB | 543 MiB | 409,597 |
| Mixed 1 GiB | 34.02 s | 2048.00 MiB | 538 MiB | 4,194,301 |
| Mixed 5 GiB | 196.75 s | 10240.00 MiB | 706 MiB | 20,971,517 |
| Mixed 10 GiB | 380.88 s | 20480.00 MiB | 539 MiB | 41,943,037 |

The [Phase 13 replay](../benchmarks/results/phase14-baseline.json) ran first on identical JSONL files. At 10 GiB, it indexed in 94.27 s with a 489 MiB sampled peak, 41.2 ms jump p95 and a 6.66 s selective search. The two Phase 14 runs indexed in 90.38 and 119.47 s with 618 and 577 MiB peaks. Jump p95 was 31.6 and 41.7 ms. The initial 1 and 5 GiB index times of 42.71 and 78.04 s dropped to 14.40 and 43.50 s on repeat, compared with 11.52 and 43.87 s in the replay. The 1 GiB case remained below the 75 MiB/s target. The source byte counts for both JSONL searches were identical across the three runs.

The 10 GiB JSONL traces took 0.93 and 1.28 s after indexing. The block directory ruled out most file regions and the worker requested 183.94 MiB in each run. The mixed parser can decode or derive values that block summaries do not capture. Both passes read the entire mixed source. The 10 GiB mixed trace took 380.88 s (6 min 21 s) with 20 GiB of source reads plus 386 bytes from the two smaller files. Its sampled peak was 539 MiB. The 5 GiB mixed trace had the highest sampled peak at 706 MiB. The 10 GiB mixed file indexed in 110.58 s at 92.6 MiB/s, with 47.7 ms jump p95. The mixed benchmark used independently generated files and has no same-file Phase 13 replay.

These synthetic IDs were selective. More common values, different mappings and multiple identifiers per pass can require substantially more work. A trace may need up to four full reads of the parsed sources. File caching, disk contention and browser load were uncontrolled.

## Phase 13 measurements

The [JSONL run](../benchmarks/results/phase13-jsonl.json) and [mixed-format run](../benchmarks/results/phase13-mixed.json) used the offline viewer in Chrome on Windows. Each used a 100 MiB file and a 10 GiB file. Each 10 GiB file contained 41,943,040 lines. The intermediate sizes used file-backed prefixes. The mixed file interleaves XML, IIS, web access, Nginx errors, Syslog, JSONL and text. The harness verified 284 random and boundary jumps per format, checking IDs, parsed fields and byte offsets. It also checked a literal Find for the last ID.

### Viewing and running saved queries

After opening and indexing a file, the harness saved three filters to the browser library, reset the editor, loaded the saved query and ran it. Each JSONL query returned 83 matches and each mixed query returned 1,536. The benchmark checked the aggregate statistics and opened a result on the second page. The search timer starts at **Run analysis**. Peak is sampled Chrome process group private memory during indexing.

| Input | First view | Index | MiB/s | Index peak | Jump p95 | Search | Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 109.2 ms | 1.78 s | 56.0 | 333 MiB | 31.5 ms | 0.19 s | 83.0 ms |
| JSONL 1 GiB | 72.2 ms | 15.73 s | 65.1 | 454 MiB | 31.5 ms | 0.43 s | 89.4 ms |
| JSONL 5 GiB | 71.8 ms | 50.92 s | 100.6 | 415 MiB | 31.5 ms | 0.88 s | 154.2 ms |
| JSONL 10 GiB | 75.8 ms | 95.41 s | 107.3 | 601 MiB | 31.7 ms | 6.71 s | 768.9 ms |
| Mixed 100 MiB | 151.7 ms | 1.31 s | 76.4 | 323 MiB | 31.1 ms | 0.24 s | 84.5 ms |
| Mixed 1 GiB | 104.1 ms | 12.91 s | 79.3 | 385 MiB | 31.3 ms | 0.29 s | 148.0 ms |
| Mixed 5 GiB | 88.3 ms | 56.84 s | 90.1 | 386 MiB | 45.5 ms | 0.49 s | 119.9 ms |
| Mixed 10 GiB | 89.0 ms | 195.79 s | 52.3 | 413 MiB | 47.4 ms | 4.05 s | 546.0 ms |

### Library operations

The harness saved the active parser profile, changed the draft to raw lines and restored its original format from the library. The parser preview was already open. No profile was applied to the source. Saving and loading include opening the library and browser automation. Each library accumulated one entry per size. The **Bytes** column counts source slices requested by the viewer worker during the four library operations. Opening a parser editor separately reads up to 64 KiB. **Timer p95** is the excess delay of a 20 ms main-thread timer during the selective query.

| Input | Query save | Query load | Profile save | Profile load | Bytes | Timer p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 136.0 ms | 117.3 ms | 159.7 ms | 123.6 ms | 0 | 0.8 ms |
| JSONL 1 GiB | 187.8 ms | 114.3 ms | 160.7 ms | 118.7 ms | 0 | 1.6 ms |
| JSONL 5 GiB | 148.6 ms | 119.4 ms | 161.3 ms | 117.7 ms | 0 | 1.2 ms |
| JSONL 10 GiB | 127.0 ms | 101.5 ms | 160.8 ms | 118.9 ms | 0 | 1.1 ms |
| Mixed 100 MiB | 175.6 ms | 118.3 ms | 176.6 ms | 151.4 ms | 0 | 1.9 ms |
| Mixed 1 GiB | 146.2 ms | 117.2 ms | 143.7 ms | 138.8 ms | 0 | 1.1 ms |
| Mixed 5 GiB | 140.0 ms | 110.5 ms | 175.0 ms | 126.8 ms | 0 | 1.0 ms |
| Mixed 10 GiB | 148.5 ms | 119.5 ms | 177.1 ms | 155.2 ms | 0 | 1.2 ms |

The checksum-verified [Phase 12 replay](../benchmarks/results/phase13-baseline.json) ran first on the same JSONL files. At 10 GiB the replay indexed in 133.55 s, with 570 MiB peak, 42.7 ms jump p95 and 7.40 s selective search. Phase 13 indexed in 95.41 s, with 601 MiB peak, 31.7 ms jump p95 and 6.71 s search. Other sizes varied in the opposite direction. At 1 GiB, indexing took 15.73 s versus 11.23 s in the replay. At 5 GiB it took 50.92 s versus 43.99 s. Both viewers requested the same source byte counts for the searches at all four sizes. The indexing and search workers are unchanged. These comparisons do not establish a general speed improvement.

The first mixed 10 GiB run took 195.79 s, below the 75 MiB/s target at 52.3 MiB/s. A separate [Phase 12 replay](../benchmarks/results/phase13-mixed-baseline.json) and [Phase 13 repeat](../benchmarks/results/phase13-mixed-repeat.json) ran sequentially on one newly generated mixed file. Indexing took 139.91 s and 129.89 s respectively (73.2 and 78.8 MiB/s), with 452 and 461 MiB sampled peaks. Jump p95 was 47.4 and 45.1 ms. The selective query took 5.43 and 3.87 s, each requesting 373,227,520 source bytes. Find requested 92,209,162 bytes in each run. The repeat cleared the target, but throughput varied substantially. The embedded viewer and query worker scripts were byte-identical across builds. Running second may have benefited Phase 13.

Browser load, file caching and disk contention were uncontrolled. Memory sampling at 250 ms intervals can miss brief peaks. Treat individual timings as observations on synthetic files. The library tests also checked persistence across a page reload, import conflicts, invalid versions and cleanup in offline Chrome and Edge.

## Phase 12 measurements

The [JSONL fast-check benchmark](../benchmarks/results/phase12-fast.json) and [mixed benchmark](../benchmarks/results/phase12-mixed.json) ran in offline Chrome on Windows. Each used a 100 MiB file and a 10 GiB file. Each 10 GiB file had 41,943,040 lines. The 1 and 5 GiB cases used file-backed prefixes. The harness verified 284 random and boundary jumps per format, including row IDs, parsed fields and byte offsets. It also verified the selective query and a literal Find for the last ID.

### Initial viewing and search

Index peak is sampled Chrome process group private memory during indexing. Search is the selective compound query. JSONL returned 83 matches and the mixed query returned 1,536. They use different predicates.

| Input | First view | Index | MiB/s | Index peak | Jump p95 | Search | Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 179.8 ms | 1.34 s | 74.6 | 329 MiB | 45.8 ms | 0.31 s | 121.3 ms |
| JSONL 1 GiB | 120.0 ms | 12.78 s | 80.1 | 433 MiB | 46.1 ms | 0.54 s | 149.8 ms |
| JSONL 5 GiB | 105.2 ms | 59.23 s | 86.4 | 434 MiB | 47.1 ms | 0.96 s | 191.6 ms |
| JSONL 10 GiB | 153.1 ms | 102.06 s | 100.3 | 595 MiB | 31.5 ms | 6.90 s | 807.9 ms |
| Mixed 100 MiB | 222.0 ms | 2.89 s | 34.6 | 578 MiB | 42.9 ms | 0.20 s | 84.6 ms |
| Mixed 1 GiB | 86.7 ms | 15.02 s | 68.2 | 460 MiB | 31.3 ms | 0.22 s | 85.4 ms |
| Mixed 5 GiB | 72.7 ms | 65.88 s | 77.7 | 433 MiB | 31.5 ms | 0.44 s | 97.2 ms |
| Mixed 10 GiB | 84.3 ms | 157.83 s | 64.9 | 430 MiB | 47.2 ms | 4.42 s | 422.1 ms |

### Fast checks for immutable logs

The harness annotated the last record and saved a named browser workspace with fast indexes. It then reloaded the HTML to discard the live worker, enabled reuse, selected the same logs and checked the restored ID, annotation and reuse status. Both search operations ran again. The harness checked the expected results and identical source slice byte counts for each search before and after reuse, then deleted the test save.

| Input | Cache | Save | Link | Reopen | Reopen peak | Search | Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 0.13 MiB | 0.22 s | 36.7 ms | 0.27 s | 405 MiB | 0.32 s | 136.3 ms |
| JSONL 1 GiB | 1.27 MiB | 0.19 s | 43.9 ms | 0.24 s | 383 MiB | 0.71 s | 143.2 ms |
| JSONL 5 GiB | 6.34 MiB | 0.19 s | 26.1 ms | 0.24 s | 403 MiB | 0.67 s | 283.2 ms |
| JSONL 10 GiB | 11.42 MiB | 0.18 s | 27.5 ms | 0.20 s | 419 MiB | 3.94 s | 769.2 ms |
| Mixed 100 MiB | 0.13 MiB | 0.13 s | 27.4 ms | 0.19 s | 426 MiB | 0.18 s | 72.6 ms |
| Mixed 1 GiB | 1.27 MiB | 0.13 s | 27.7 ms | 0.18 s | — | 0.22 s | 74.8 ms |
| Mixed 5 GiB | 6.34 MiB | 0.18 s | 27.5 ms | 0.21 s | 386 MiB | 0.28 s | 81.8 ms |
| Mixed 10 GiB | 11.42 MiB | 0.18 s | 27.0 ms | 0.22 s | 411 MiB | 1.82 s | 467.2 ms |

Cache is the serialized index payload, excluding the workspace JSON and browser storage overhead. Save includes fingerprinting and the browser transaction. Link includes automated file selection and sample checks. Reopen measures from clicking **Restore workspace** through verification, bookmark checks and display of the selected record. It excludes the manual time to find files. The viewer reads up to 4 MiB of source samples per file, plus field detection, IIS headers, bookmarks and display data. Edits outside samples with unchanged timestamps can invalidate results.

### Full verification

The [full verification run](../benchmarks/results/phase12-jsonl.json) used the same JSONL files before fast checks were added. Full verification fingerprints every byte on both save and reopen. Both modes retain the same search filters. IndexedDB write timing was added after this run.

| JSONL | Initial index | Save | Reopen | Search after reuse | Find after reuse |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 0.67 s | 0.48 s | 0.50 s | 0.19 s | 72.8 ms |
| 1 GiB | 11.36 s | 4.17 s | 4.43 s | 0.42 s | 87.4 ms |
| 5 GiB | 50.32 s | 130.12 s | 59.60 s | 1.04 s | 167.5 ms |
| 10 GiB | 114.70 s | 108.68 s | 137.35 s | 8.04 s | 968.9 ms |

The [Phase 11 viewer replay](../benchmarks/results/phase12-baseline.json) rebuilt the same 10 GiB JSONL investigation in 108.78 s after linking. The full check took 137.35 s on its first run. Saving a full index added 108.68 s, so this run had no break-even point. The [5 GiB repeat](../benchmarks/results/phase12-repeat.json) indexed in 91.76 s, saved in 60.00 s and reopened in 55.00 s. In that repeat, only 21.7 ms of the save elapsed from the browser write status to confirmation. The first 5 GiB save was much slower. The measurements do not isolate the cause.

For a trusted immutable 10 GiB JSONL file, fast checks saved and reopened in 0.38 s combined after indexing, excluding file selection. In this workload the first reopen covered the extra cost of saving. The worker requested 4,390,656 source bytes through restoring the selected row, versus 10,737,614,592 with full verification. These counts measure requested slices. Physical disk traffic can differ. Fresh indexing took 102.06 s, compared with 108.46 s in the Phase 11 replay. Jump p95 was 31.5 ms versus 46.8 ms and initial selective search was 6.90 s versus 8.10 s. Search timing is sensitive to which pages are already in memory.

The first 10 GiB mixed pass took 157.83 s to index, below the 75 MiB/s target at 64.9 MiB/s. Phase 11 had previously taken 100.63 s on a separately generated file. To investigate, the [Phase 11 replay](../benchmarks/results/phase12-mixed-baseline.json) and [Phase 12 repeat](../benchmarks/results/phase12-mixed-repeat.json) ran sequentially on the same new 10 GiB mixed file. They indexed in 136.73 s and 104.65 s respectively, with jump p95 of 34.6 ms and 31.7 ms. The selective query took 2.79 s and 2.80 s. Both requested 373,227,520 source bytes. The repeat reopened with fast checks in 0.21 s. The initial slowdown did not recur in this comparison. Running second may have benefited the new build.

The workload uses synthetic 256-byte records. Cache sizes depend on line lengths, record grouping and source count. File caching, browser load and storage contention were uncontrolled. Memory sampling can miss short peaks. A dash in the peak column means no sample fell within that operation. The 100 MiB JSONL run overlapped a separate short browser test. Repeated measurements can vary substantially.

## Phase 11 measurements

The offline Chrome benchmark selected three records near the beginning, middle and end of each synthetic file. It checked that the default preview excluded message IDs and the note. It then enabled notes and excerpts, masked a literal and verified all three IDs, exact byte offsets, the masked note and absence of the original sensitive value in both downloads. Changing those settings and exporting required no further source reads. All runs used the existing sparse index.

The 1 GiB and 5 GiB inputs were file-backed prefixes. Each 10 GiB file contained 41,943,040 physical lines. Timing includes browser automation. **Preview** is the initial viewer display. **Report** runs from clicking Build preview until export is enabled, after choosing the records. **Read** counts source slice bytes requested by the worker during preview. Index throughput is in MiB/s. Peak is sampled Chrome process group private memory during indexing. The benchmark validates 284 jumps per workload including the requested ID, byte offset and parsed field.

### JSON Lines

[Full JSONL measurements](../benchmarks/results/report-jsonl.json)

| Size | Preview | Index | MiB/s | Peak | Jump p95 | Search | Find | Report | Read |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 82.6 ms | 0.67 s | 148.8 | 334 MiB | 31.4 ms | 0.28 s | 102 ms | 77.1 ms | 96 KiB |
| 1 GiB | 81.3 ms | 11.23 s | 91.2 | 447 MiB | 31.2 ms | 0.57 s | 124 ms | 67.3 ms | 96 KiB |
| 5 GiB | 81.4 ms | 52.54 s | 97.4 | 427 MiB | 31.1 ms | 0.80 s | 176 ms | 68.5 ms | 96 KiB |
| 10 GiB | 83.8 ms | 102.91 s | 99.5 | 585 MiB | 31.4 ms | 6.38 s | 834 ms | 72.0 ms | 192 KiB |

The [Phase 10 replay](../benchmarks/results/report-baseline.json) ran first on the same two disk files using the archived viewer checked against its SHA-256 manifest. At 10 GiB the original build indexed in 101.08 s and peaked at 577 MiB, compared with 102.91 s and 585 MiB for Phase 11. Jump p95 was 31.4 ms in both. The selective query returned 83 matches in 8.32 s and 6.38 s respectively. At 5 GiB, Phase 11 took 52.54 s to index compared with 44.68 s in the replay. These individual timings show variability across runs. They do not establish a general speed change.

### Interleaved formats

[Full mixed-format measurements](../benchmarks/results/report-mixed.json)

| Size | Preview | Index | MiB/s | Peak | Jump p95 | Search | Find | Report | Read |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 110.0 ms | 1.05 s | 95.7 | 346 MiB | 31.7 ms | 0.18 s | 74 ms | 60.2 ms | 96 KiB |
| 1 GiB | 88.8 ms | 10.42 s | 98.3 | 452 MiB | 31.7 ms | 0.22 s | 69 ms | 71.8 ms | 96 KiB |
| 5 GiB | 72.5 ms | 47.22 s | 108.4 | 410 MiB | 31.7 ms | 0.34 s | 75 ms | 71.2 ms | 96 KiB |
| 10 GiB | 76.3 ms | 100.63 s | 101.8 | 416 MiB | 31.6 ms | 2.83 s | 400 ms | 71.0 ms | 192 KiB |

The mixed fixture interleaves XML, IIS, Apache/Nginx access, Nginx errors, Syslog, JSONL and text. Its selective query returned 1,536 matches. The [historical Phase 10 repeat](../benchmarks/results/workspace-mixed-repeat.json) indexed 10 GiB in 111.65 s with 34.6 ms jump p95 and a 2.87 s search. That run used separately generated files. In Phase 11 the slowest 10 GiB jumps were 37.3 ms for mixed and 47.2 ms for JSONL. One 1 GiB mixed jump took 347.3 ms. At 10 GiB, main-thread timer delay p95 during the selective query was 1.1 ms for both formats.

### Export cost and limitations

| 10 GiB workload | Preview | HTML export | HTML bytes | Markdown export | Markdown bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| JSONL | 72.0 ms | 293.3 ms | 2,687 | 168.5 ms | 1,543 |
| Mixed | 71.0 ms | 252.8 ms | 2,736 | 155.0 ms | 1,546 |

Each 10 GiB report requested 192 KiB from the source. The sparse index used a wider checkpoint interval than at the smaller sizes. Download timings include browser handling through completion. The 100 MiB JSONL Markdown download took 1,041.7 ms, the slowest export observed. Full timings are in the linked JSON files.

The benchmark uses padded 256-byte records and three selected positions. Read volume depends on source size, checkpoint spacing, grouping, record length and the selected records. Grouped formats may replay a larger window. Browser download overhead, file caching and machine load vary. Sampling can miss memory spikes. Full-record analysis and the cost of initial indexing are separate from producing the report.

## Phase 10 measurements

The [JSONL run](../benchmarks/results/workspace-jsonl.json) and the [mixed run](../benchmarks/results/workspace-mixed.json) used the Phase 9 synthetic workloads in offline Chrome on Windows. The 1 and 5 GiB inputs were file-backed prefixes of each 10 GiB file. Each full file held 41,943,040 physical lines. The harness verified the byte offset, identifier and parsed field for 284 jumps per workload, including positions around 2 and 4 GiB. Jump times include a rendering frame. Search uses the selective compound query for each format. Find looks for the last ID. These are separate from broad scans. The workloads use different predicates.

### JSON Lines

| Size | Preview | Index | Jump p95 | Slowest jump | Search | Find | Index peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 115.4 ms | 0.84 s | 34.0 ms | 507.7 ms | 0.23 s | 86 ms | 308 MiB |
| 1 GiB | 76.6 ms | 10.38 s | 34.5 ms | 481.8 ms | 0.56 s | 119 ms | 434 MiB |
| 5 GiB | 72.6 ms | 50.40 s | 35.0 ms | 510.5 ms | 0.68 s | 174 ms | 395 MiB |
| 10 GiB | 73.4 ms | 104.73 s | 34.6 ms | 485.0 ms | 7.67 s | 950 ms | 597 MiB |

The [Phase 9 replay](../benchmarks/results/workspace-baseline.json) used the archived viewer verified against its checksum and the same JSONL files after the Phase 10 run. At 10 GiB it indexed in 108.67 s, recorded a jump p95 of 34.6 ms and took 6.51 s for the same 83 matches. Phase 10 indexed 3.94 s sooner with the same jump p95. The selective search took 1.16 s longer. Both builds requested 771.94 MiB for this search, ran the same bundled query worker and peaked near 600 MiB during indexing. The replay’s slowest jump at 10 GiB was 50.7 ms, versus 485 ms in Phase 10. Both showed occasional delays near half a second at smaller sizes. The cause of these differences remains unresolved. The historical Phase 9 timings below were measured in a separate session.

### Mixed formats

| Size | Preview | Index | Jump p95 | Slowest jump | Search | Find | Index peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 140.6 ms | 1.31 s | 41.8 ms | 522.8 ms | 0.23 s | 103 ms | 330 MiB |
| 1 GiB | 92.3 ms | 19.23 s | 34.3 ms | 44.3 ms | 0.27 s | 92 ms | 549 MiB |
| 5 GiB | 97.2 ms | 60.10 s | 34.4 ms | 496.5 ms | 0.38 s | 93 ms | 411 MiB |
| 10 GiB | 96.0 ms | 134.64 s | 50.6 ms | 494.4 ms | 3.82 s | 473 ms | 413 MiB |

The 10 GiB mixed search returned 1,536 matches and requested 355.94 MiB in all three runs. Two of the first run’s 74 jumps took over 400 ms. Four exceeded 50 ms. The median was 33.3 ms. For comparison, the [Phase 9 replay](../benchmarks/results/workspace-baseline-mixed.json) and [Phase 10 repeat](../benchmarks/results/workspace-mixed-repeat.json) used the same files and sequence without the workspace round trip at 100 MiB.

| 10 GiB mixed, in run order | Index | Jump p95 | Slowest jump | Search | Index peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| Phase 10 with workspace checks | 134.64 s | 50.6 ms | 494.4 ms | 3.82 s | 413 MiB |
| Phase 9 replay | 111.84 s | 34.6 ms | 491.5 ms | 2.89 s | 581 MiB |
| Phase 10 repeat | 111.65 s | 34.6 ms | 490.4 ms | 2.87 s | 584 MiB |

The repeat was close to the Phase 9 replay, with similar occasional stalls. The first run was slower. These runs do not isolate an effect of saving a workspace, file caching or system load.

### Saving and restoring one annotated bookmark

| Workload | JSON bytes | Save | Relink | Rebuild through selection | Restore peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| JSONL 100 MiB | 599 | 255.2 ms | 21.8 ms | 0.88 s | 429 MiB |
| JSONL 10 GiB | 611 | 303.8 ms | 27.5 ms | 130.39 s | 419 MiB |
| Mixed 100 MiB | 600 | 386.3 ms | 434.8 ms | 1.12 s | 460 MiB |
| Mixed 10 GiB | 612 | 301.3 ms | 37.1 ms | 113.43 s | 448 MiB |

The JSONL run preceded a singular/plural correction to workspace labels. The mixed run used the packaged viewer. The harness annotated the last record, downloaded JSON, closed the open file, imported the snapshot, selected the original log again and checked the restored ID and annotation. Save includes download initiation and completion. Relink includes file selection by automation and the sample checks. Rebuild runs from clicking **Restore workspace** through rendering the selected row. It excludes manual file selection and the time to open the snapshot. More sources or bookmarks can increase these costs. Memory is sampled Chrome process group private bytes, so short peaks can be missed. The restore runs released the previous index first. OS cache state, disk activity and machine load were uncontrolled. Single runs cannot establish a guaranteed speed or isolate the cause of timing differences.

## Phase 9 measurements

Phase 9 targets the cost of random jumps and repeated selective searches. It keeps the TypeScript worker architecture and existing parser, correlation and profile formats.

### What changed

- For physical lines, the viewer now starts with one checkpoint every 128 rows, doubling the stride when the table fills. Offsets take up to 512 KiB per smaller file and 2 MiB per file of 1 GiB or more. The reader stops at the checkpoint covering the requested page. Byte bookmarks use binary search. Grouped records retain the separate framing index.
- For line-based sources of at least 8 MiB, the indexing worker builds a 4 KiB bitset per block of complete lines. Each set records hashes of consecutive four-byte windows. Missing bits rule out a block. Every candidate is checked against the original data. Carry bytes preserve windows across reads. Indexing can overlap computation with one bounded read ahead.
- The search index covers up to 4,096 blocks, using at most 16 MiB of bitsets per file plus boundary offsets. The worker scans any remaining data and reads one file’s bitsets at a time. The index stays with the open file and is excluded from profile exports.
- Find uses these blocks after indexing. Search & analyze and exact key scans can use them when a literal is required and safe. For mixed and server formats, use a raw text condition in Match all to enable pruning. The progress percentage includes blocks ruled out. Single-line JSON blocks with backslashes stay eligible for field matches. Oversized rows retain full skip accounting.
- Short literals, common strings, high-entropy data, regex-only queries and multiline framing can still require a full pass. For example, the 100 MiB regex-only query read all 100 MiB.

### Replay and comparison

Each benchmark used a separate headless Chrome session on the Windows host described above. The [Phase 8 replay](../benchmarks/results/perf-phase8.json) ran first, then [Phase 7](../benchmarks/results/perf-phase7.json), [Phase 9](../benchmarks/results/perf-phase9.json) and the [final build](../benchmarks/results/perf-final.json). All used the same two disk files. Cache state, competing disk activity and machine load were uncontrolled. Each browser sample used synthetic multilingual JSONL with padded 256-byte rows and a deterministic jump sequence. Every jump verified the absolute byte position, identifier and parsed field. Jump time includes a rendering frame. The optional I/O counter adds up the sizes of the source file slices requested by workers. It excludes the in-memory summaries. OS cache hits and physical disk traffic are unmeasured.

| JSONL build and size | Preview | Index | Jump p95 | Selective search | Bytes requested by query | Last-row Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Phase 7, 10 GiB | 90.8 ms | 87.45 s | 47.9 ms | 80.29 s | 10,240 MiB | — |
| Phase 8, 10 GiB | 106.7 ms | 86.41 s | 47.9 ms | 77.49 s | Uninstrumented | — |
| Phase 9 first, 10 GiB | 75.4 ms | 94.85 s | 31.4 ms | 6.16 s | 772 MiB | — |
| Final, 100 MiB | 99.0 ms | 0.97 s | 31.3 ms | 0.20 s | 24 MiB | 60 ms |
| Final, 1 GiB | 88.6 ms | 9.47 s | 31.3 ms | 0.42 s | 72 MiB | 84 ms |
| Final, 5 GiB | 73.7 ms | 42.69 s | 31.4 ms | 0.57 s | 84 MiB | 154 ms |
| Final, 10 GiB | 75.0 ms | 93.34 s | 31.6 ms | 6.01 s | 772 MiB | 788 ms |

The selective query required a WARN severity regex, a request ID prefix present only in the last MiB and duration at least 100 ms. Every JSONL size returned 83 matches and an exact 3,888 ms p95 duration. The benchmark verified page-two navigation back to the right row. The separate Find test looked up the last row by its full identifier, including navigation.

The archived builds ran faster than in the slowest earlier measurements. The reason for those delays remains unclear. Both used identical physical page readers and row indexes. The Phase 7 selective query requested the entire file. At 10 GiB the final build requested 5.75 MiB across 74 jumps, down from 73.06 MiB on Phase 7. Compared with the Phase 8 replay, indexing took 6.93 s longer and the selective query finished 71.48 s sooner. The final 10 GiB index rate was 109.7 MiB/s. First result arrived at 5.97 s, with 1.2 ms excess delay p95 on a 20 ms timer. Last-row Find requested about 188 MiB including navigation.

At 100 MiB the regex-only and unfiltered queries still requested 100 MiB each and took 3.11 s and 3.44 s respectively. Broad searches, distinct timestamps and less repetitive data can behave very differently. Hit rate alone cannot predict the number of candidate blocks.

Chrome process group private bytes were sampled about every 250 ms. At 10 GiB the final JSONL run peaked at 466 MiB during indexing and 652 MiB during the selective query. The first Phase 9 pass peaked at 466 and 418 MiB, versus 532 and 635 MiB on Phase 8. Sampling can miss short peaks. The first Phase 9 build preceded a bookmark lookup refinement and status text changes.

### Mixed records

The [mixed benchmark](../benchmarks/results/perf-mixed.json) interleaved XML, IIS, shared Apache/Nginx access records, Nginx errors, two Syslog formats, JSONL and text. A W3C header replaced the first event. The query combined a format regex, a raw ID prefix unique to the last MiB and a required request ID field. Every size returned 1,536 matches and 512 duration values with a 123 ms p95. The JSONL and mixed queries have different predicates.

| Mixed size | Preview | Index | Jump p95 | Selective search | Bytes requested by query | Last-row Find |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 146.3 ms | 2.68 s | 31.3 ms | 0.23 s | 12 MiB | 99 ms |
| 1 GiB | 94.6 ms | 11.68 s | 31.1 ms | 0.27 s | 20 MiB | 91 ms |
| 5 GiB | 83.8 ms | 55.75 s | 31.6 ms | 0.40 s | 32 MiB | 87 ms |
| 10 GiB | 88.3 ms | 114.32 s | 31.6 ms | 2.96 s | 356 MiB | 469 ms |

At 10 GiB the mixed index ran at 89.6 MiB/s. The first query result appeared after 2.87 s. Sampled browser private memory peaked at 413 MiB during indexing and 406 MiB during the query.

The final runs used file-backed prefixes of the respective 10 GiB file for the intermediate sizes. The 100 MiB and 1 GiB runs checked 68 jumps each, and the 5 and 10 GiB runs checked 74 each. All 568 jumps passed across the two final runs, including positions on both sides of 2 and 4 GiB where applicable. The mixed checks also verified the parser chosen for each record.

## Phase 8 measurements

The standalone viewer ran in the Windows Chrome environment above. The synthetic files on disk have multilingual, padded 256-byte rows. The mixed workload cycles through XML, IIS, shared Apache/Nginx access, Nginx error, RFC 5424, JSONL, plain text and traditional Syslog. A W3C header replaces the first XML row. At 10 GiB the viewer indexed 41,943,040 physical lines. The fixture exercises single-line classification. Separate tests cover multiline XML and Apache errors. Timing for a 10 GiB file of each separate dialect remains unmeasured.

| File and run | Preview | Index | MiB/s | Jump p95 | Index peak | Selective query | Query peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [100 MiB mixed](../benchmarks/results/mixed-final.json) | 107.1 ms | 0.85 s | 117.8 | 31.5 ms | 316 MiB | 0.60 s | 420 MiB |
| [100 MiB mixed repeat](../benchmarks/results/mixed-repeat.json) | 97.0 ms | 0.90 s | 111.2 | 31.3 ms | 323 MiB | 0.46 s | 427 MiB |
| [1 GiB mixed](../benchmarks/results/mixed-intermediate.json) | 127.8 ms | 10.19 s | 100.5 | 31.4 ms | 344 MiB | 3.55 s | 410 MiB |
| [5 GiB mixed](../benchmarks/results/mixed-intermediate.json) | 71.0 ms | 55.39 s | 92.4 | 54.5 ms | 547 MiB | 40.45 s | 381 MiB |
| [10 GiB mixed, early build](../benchmarks/results/mixed-results.json) | 96.5 ms | 114.01 s | 89.8 | 48.3 ms | 468 MiB | 134.75 s | 597 MiB |
| [10 GiB mixed](../benchmarks/results/mixed-final.json) | 89.1 ms | 124.56 s | 82.2 | 579.5 ms | 452 MiB | 138.25 s | 579 MiB |
| [10 GiB mixed repeat](../benchmarks/results/mixed-repeat.json) | 73.7 ms | 103.45 s | 99.0 | 47.8 ms | 447 MiB | 94.25 s | 593 MiB |
| [100 MiB JSONL](../benchmarks/results/formats-jsonl.json) | 415.2 ms | 2.17 s | 46.1 | 31.2 ms | 490 MiB | 0.56 s | 427 MiB |
| [10 GiB JSONL](../benchmarks/results/formats-jsonl.json) | 70.5 ms | 99.00 s | 103.4 | 114.6 ms | 431 MiB | 126.95 s | 387 MiB |

Each mixed file passed 68 jumps at 100 MiB or 1 GiB and 74 at 5 or 10 GiB, including checks around 2 and 4 GiB. Every jump verified the identifier, absolute byte offset and format. The early build preceded changes to signature detection and W3C header scanning. On the final build one jump series was much slower. Other local commands slowed down at the same time. An isolated repeat on the same files restored the previous range. The cause is unresolved. Memory is sampled Chrome process group private bytes about every 250 ms. Short spikes can be missed. Cache state and machine load were uncontrolled.

The mixed query required `logFormat` matching `^(xml|iis|syslog)$`, a raw ID prefix unique to the last MiB, and a present `@Request ID`. Every run returned 1,536 events, 512 durations and an exact 123 ms duration p95. Page two linked back to the expected source row. The two final 10 GiB runs first displayed a result at 138.17 s and 94.13 s. Excess delay p95 on a 20 ms UI timer was 1.1 ms and 13.0 ms. At 100 MiB the format regex alone matched 204,799 records in 5.09–5.11 s and full analysis counted all 409,599 data records in 6.13–6.85 s. Field-only scans can be substantially slower than the selective workload. Neither broad analysis nor UTC ordering was repeated at 10 GiB.

The [JSONL comparison](../benchmarks/results/formats-jsonl.json) reused the version 1.0.0 generator and query below. All 142 jumps passed and both sizes returned 83 matches. At 10 GiB the index time fell within the previous 98.47–111.08 s range. Jump p95 exceeded the previous 47.9–80.4 ms range, and the selective query exceeded the previous 83.54–97.33 s range. The cause of these slower results is unresolved. The comparison used a newly generated file and a separate session. The [Phase 9 comparison](#phase-9-measurements) replays both archived builds on the same files. The mixed query uses different predicates.

## Version 1.0.0 measurements

Both runs used the same offline 1.0.0 HTML, Windows and Chrome versions shown above, and the same two real files on disk. Each 256-byte multilingual JSONL record contains a nested request ID. Timestamps alternate between a repeated UTC value and an unresolved date. Other build and browser checks overlapped the [first run](../benchmarks/results/release-results.json). The [repeat](../benchmarks/results/release-repeat.json) ran without other browser tests. OS cache state and machine load were uncontrolled.

| Input and pass | Preview | Index | Throughput | Jump p95 | Index peak | Three filters | Query peak |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB first | 292.5 ms | 1.18 s | 84.8 MiB/s | 31.3 ms | 325 MiB | 524 ms | 450 MiB |
| 100 MiB repeat | 138.3 ms | 1.12 s | 88.9 MiB/s | 46.7 ms | 330 MiB | 483 ms | 423 MiB |
| 10 GiB first | 75.4 ms | 98.47 s | 104.0 MiB/s | 80.4 ms | 441 MiB | 97.33 s | 570 MiB |
| 10 GiB repeat | 72.0 ms | 111.08 s | 92.2 MiB/s | 47.9 ms | 451 MiB | 83.54 s | 560 MiB |

Each pass checked 68 jumps on 409,600 rows and 74 jumps on 41,943,040 rows. The checks include identifiers, structured values and byte positions on both sides of 2 and 4 GiB. Preview is a rendering opportunity. Indexing ends at the indexed status. Private memory is summed across Chrome processes about every 250 ms and can miss spikes.

The three filters required WARN severity by regex, an ID prefix found only in the last MiB and a duration of at least 100 ms. Both sizes returned 83 matches with a 3,888 ms p95 duration. The harness checked navigation back from page two. First results took 97.30 s and 83.50 s on the 10 GiB input. UI timer delay p95 above a 20 ms interval was 1.1 ms and 1.2 ms respectively. At 100 MiB, regex alone took 2.94–3.31 s and unfiltered analysis took 3.52–3.74 s. Both passes confirmed an exact 3,891 ms latency p95 across 136,600 observations.

Phase 6's comparable 10 GiB run indexed in 104.17 s, reached 48.0 ms jump p95 and finished the selective query in 80.08 s. The release runs bracket that index time. The repeat jump p95 was similar, and both searches were slower than the Phase 6 measurement. Two passes cannot isolate the cause of timing differences. The 14 existing engine modules were unchanged. Earlier full-file UTC ordering and broad analysis results below refer to Phase 6. This release benchmark did not repeat those two 10 GiB workloads.

The 86 Node tests and offline Chrome and Edge workflows passed. No HTTP or HTTPS requests were observed in those workflows. A clean install from the lockfile with Node 25.8.1 and npm 11.11.0 produced byte-identical HTML. See [build and packaging instructions](../CONTRIBUTING.md).

## Phase 6 measurements

The [scale benchmark](../benchmarks/results/scale-results.json) and [UTC ordering benchmark](../benchmarks/results/order-results.json) used the offline HTML in headless Chrome 159.0.8154.113 on Windows 10.0.26300, Intel i7-11800H and 15.75 GiB RAM. They shared one real 10 GiB JSONL file with 256-byte multilingual records. Half have the same recorded UTC instant. Half have an ambiguous date and remain unplaced. The scale benchmark used a separate 100 MiB file. The ordering benchmark used file-backed prefixes at smaller sizes.

| Ordering benchmark input | Records | First preview | Indexed | Throughput | Sampled peak private memory during indexing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 409,600 | 115.8 ms | 1.081 s | 92.5 MiB/s | 337 MiB |
| 1 GiB | 4,194,304 | 66.9 ms | 12.99 s | 78.8 MiB/s | 341 MiB |
| 5 GiB | 20,971,520 | 79.4 ms | 51.42 s | 99.6 MiB/s | 364 MiB |
| 10 GiB | 41,943,040 | 68.2 ms | 153.54 s | 66.7 MiB/s | 505 MiB |

The separate scale run indexed 10 GiB in 104.17 s with a 67.8 ms preview and 435 MiB sampled peak private memory during indexing. All 74 jump checks matched identifiers and byte positions, including both sides of 2 and 4 GiB. Jump p95 was 48.0 ms. Phase 5 recorded 81.26 s to index and 48.3 ms jump p95. This run shows slower indexing and similar jump times. The Phase 6 benchmarks overlapped from partway through the large regex scan. Other checks ran during both. Disk cache, contention and memory pressure were uncontrolled. Chrome process group private bytes were sampled about every 250 ms per benchmark and can miss spikes.

| 10 GiB after indexing | Matches | First result | Complete | Timer delay p95 | Sampled peak private memory |
| --- | ---: | ---: | ---: | ---: | ---: |
| Severity regex | 2,621,440 | 92.8 ms | 473.53 s | 1.1 ms | 649 MiB |
| All records | 41,943,040 | 107.8 ms | 531.39 s | 1.1 ms | 490 MiB |
| Three filters | 83 | 80.04 s | 80.08 s | 1.2 ms | 456 MiB |
| All records with UTC ordering | 41,943,040 | Unmeasured | 528.74 s | Unmeasured | 933 MiB |

The regex matched `^WARN$` on a two-value field. The three filters also required the final MiB's request ID prefix and a duration of at least 100 ms. This deliberately delays the first possible match until near EOF. Checks included page-two navigation back to the source. Unfiltered analysis counted 13,987,840 durations and returned an exact 3,891 ms p95. The queries measure DOM updates. Timer delay is excess over a 20 ms UI interval. These numbers do not predict arbitrary patterns, long records or named-zone conversion.

Full ordering time includes analysis, index writes and the first page. The logical index was 1.25 GiB before storage overhead or compression. Chrome estimated 326.5 MiB of origin usage for this repetitive fixture. Nine result jumps took 30.0–99.8 ms (median 62.5 ms), with 321 positions checked including the unplaced boundary and final row. Opening that row returned to the source and the scratch database was removed. Peak sampled private memory reached about 940 MiB during paging. Do not interpret the small timing difference between ordered and file-order runs as a speedup.

The long runs began before the final timestamp optimization. The file-order run also predates integration of the optional order controls. On the final bundle, 100 MiB rechecks of [file order](../benchmarks/results/scale-final.json) and [UTC order](../benchmarks/results/order-final.json) passed, including cleanup. The 409,600-row unfiltered scan took 4.73 s and ordering took 5.00 s.

In the [distinct timestamp comparison](../benchmarks/results/timestamp-results.json), three offline runs per version analyzed 25,000 JSONL events with unique UTC timestamps and nine fractional digits. All observations were placed. Median time from Run to seeing output on an animation frame was 3,503.5 ms for the archived Phase 5 build and 391.5 ms for Phase 6. The query worker now converts ordinary year-first fixed-offset dates and Unix epochs without constructing timeline display strings. Named zones, folds, split fields and date-order choices retain the detailed interpreter. This small workload differs from the large repeated dates.

## Phase 5 measurements

The [final run](../benchmarks/results/analysis-results.json) measured the offline HTML in headless Chrome 159.0.8154.113 on Windows 10.0.26300 with an i7-11800H and 15.75 GiB RAM. The files contain the same multilingual, fixed-width JSONL fixture used in earlier phases. The harness checked the exact identifier and byte position for 68 and 74 jumps respectively.

| Input | Records | Preview | Index | Jump p95 | Peak private memory during indexing |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 409,600 | 88.3 ms | 0.803 s | 31.5 ms | 316 MiB |
| 10 GiB | 41,943,040 | 73.7 ms | 81.26 s | 48.3 ms | 445 MiB |

| Analysis after indexing | Matches | First result | Complete | Timer delay p95 | Peak private memory |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 MiB, severity regex | 25,600 | 62.9 ms | 3.79 s | 1.0 ms | 481 MiB |
| 100 MiB, all records | 409,600 | 51.2 ms | 4.72 s | 1.1 ms | 501 MiB |
| 100 MiB, three filters | 83 | 506 ms | 547 ms | 1.1 ms | 458 MiB |
| 10 GiB, three filters | 83 | 97.04 s | 97.10 s | 1.1 ms | 580 MiB |

The compound query tested `@Severity` against `^WARN$`, required the final block's request ID prefix and required at least 100 ms duration. Only the final MiB contains the prefix, so time to first result includes nearly the whole read. The literal prefilter excludes most records before parsing. Both files yielded 83 matches, an exact 3,888 ms p95 duration and correct page-two source navigation. The unfiltered analysis had 136,600 durations and used sampling. Regex-only and unfiltered scans were measured on 100 MiB only. A broad query on 10 GiB can be substantially slower, especially with unique zoned timestamps.

Query timings cover the Run action through the first preview DOM update and through the rendered report DOM update, excluding subsequent paint. Timer delay is excess over a 20 ms UI interval. Summed private bytes sample the Chrome process group at approximately 250 ms intervals and may miss spikes. The initial median was 256 MiB. The median during the large query was 344 MiB.

An [earlier build](../benchmarks/results/analysis-initial.json) took 156.81 s to index 10 GiB and 115.86 s to run the compound query. Its 100 MiB severity regex took 7.34 s. The final parser avoids the JSON numeric reviver for records without potential precision-sensitive tokens. Other verification work overlapped the earlier run. Caches and system load were uncontrolled. The stable jump timings are more informative than changes in scan time between these runs.

## Phase 4 measurements

The [final run](../benchmarks/results/trace-results.json) used the standalone HTML in headless Chrome 159.0.8154.113 on Windows 10.0.26300, Intel i7-11800H and 15.75 GiB RAM. The synthetic JSONL generator from Phase 2 produces fixed 256-byte records. The run checked all 68 and 74 seek targets respectively, including their identifiers and byte positions.

| File | Preview | Index | Jump p95 | Open timeline | Trace loaded windows | Scan one key |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 153.9 ms | 2.75 s | 31.1 ms | 202.6 ms | 34.2 ms | 0.53 s |
| 10 GiB | 74.7 ms | 133.02 s | 48.1 ms | 195.2 ms | 29.5 ms | 101.17 s |

After measuring indexing and preview, the harness opens the timeline and checks three 1,000-row windows. It adds a small CSV payment source and a text ledger. Once the 1,003 rows are loaded, it measures the trace click through two animation frames. Each trace returned the seed, one direct request ID match and one inferred ledger event via transaction ID. A separate full scan timed from Playwright found exactly two rows sharing the request ID and successfully jumped back into the last 1,000 rows. Numeric or heavily escaped values can require much more parsing. Whole-file scanning is opt-in.

Sampled private memory across browser processes peaked at 442 MiB during 10 GiB indexing and 574 MiB during the full key scan. Median scan memory was about 339 MiB. Sampling every 250 ms can miss short spikes. The [earlier build](../benchmarks/results/trace-initial.json) indexed in 95.55 s and scanned in 118.97 s with a 589 MiB scan peak. The final scan advances byte cursors to avoid allocating a view per rejected row. Cache state and disk contention were uncontrolled, and some verification work overlapped the earlier scan. These runs cannot isolate the impact of that change. Large-file jump latency remained close to Phase 3. Index times varied considerably.

The [labelled benchmark](../benchmarks/results/correlation-results.json) used Node 25.8.1. Across 250 traces in 1,500 synthetic records, it recovered all 750 expected links with no extra links in 428 ms total. Decoys included case differences, message mentions and identical values in different roles. The 100 clock trials each supplied 61 one-minute observations, a 250 ms initial offset, up to 3 ms random jitter and one 30-second outlier. All 80 trials with ±10 or ±50 ppm drift were flagged. None of the 20 zero-drift trials were flagged. Mean absolute slope error across all trials was about 0.043 ppm. This controlled test does not establish an accuracy rate on production logs.

## Phase 3 measurements

Two final-build runs used headless Chrome 159.0.8154.113 on Windows, the Phase 2 synthetic JSONL generator and existing seek checks. Other browser tests overlapped the [first run](../benchmarks/results/time-results.json). The [repeat](../benchmarks/results/time-repeat.json) ran without other test jobs. OS caching and background load were uncontrolled.

| JSONL | Preview | Index | Jump p95 | Open timeline | Reinterpret 1,000 rows |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 MiB | 124.7 ms | 1.17 s | 31.6 ms | 237.9 ms | 210–229 ms |
| 100 MiB repeat | 93.8 ms | 0.87 s | 31.4 ms | 223.4 ms | 211–240 ms |
| 10 GiB | 72.5 ms | 133.20 s | 48.2 ms | 205.2 ms | 226–228 ms |
| 10 GiB repeat | 72.4 ms | 87.15 s | 48.1 ms | 228.8 ms | 212–230 ms |

The 10 GiB runs indexed 41,943,040 physical rows and checked 74 seeks each. The index time covers finding row boundaries. Timeline timings cover the worker and display through a subsequent animation frame. Opening left 500 ambiguous timestamps unplaced out of 1,000. Selecting day-first and UTC placed all 1,000 at the expected instant in each beginning, middle and end window. This deliberately repetitive fixture checks ambiguity handling and window retrieval. It cannot predict accuracy on arbitrary production logs. Separate tests cover offsets, DST gaps and repeats, split fields, fractional Unix values, missing times and correction ordering.

Sampled private bytes across Chrome processes peaked at 412 and 420 MiB during the large-file runs. The 250 ms sampler may miss short spikes. The Phase 2 index measurement falls between these runs. No sustained speed change can be established from these timings. Keep the TypeScript sparse index and on-demand conversion for interactive use. A whole-file chronological merge of unsorted inputs would require a separate storage and performance evaluation.

## Phase 2 measurements

The [main run](../benchmarks/results/structured-results.json) measured the standalone viewer in headless Chrome 159.0.8154.113 on Windows 10.0.26300 with an i7-11800H and 15.75 GiB RAM. JSONL fixtures have nested request IDs, optional duration fields, different timestamp conventions and multilingual messages. CSV uses a header and one embedded newline with doubled quotes per data record. Each synthetic record occupies 256 bytes. The harness checks expected identifiers and absolute byte offsets independently of the parser.

| File and mode | Records or lines | Preview | Index | MiB/s | Jump p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 100 MiB JSONL | 409,600 | 320 ms | 2.08 s | 48.2 | 31.3 ms |
| 100 MiB raw | 409,600 | 43 ms | 0.36 s | 278.4 | 31.4 ms |
| 1 GiB multiline CSV, initial implementation | 4,194,304 | 85 ms | 17.72 s | 57.8 | 47.8 ms |
| 10 GiB JSONL | 41,943,040 | 55 ms | 104.02 s | 98.4 | 114.4 ms |
| 10 GiB raw | 41,943,040 | 43 ms | 210.65 s | 48.6 | 97.6 ms |

The same JSONL files were reopened through the Raw lines parser after the structured runs. Preview is measured through two animation frames after rows appear. Go-to-row measurements include a rendering frame. The 10 GiB search found the unique final identifier in 129.38 s. Both 10 GiB modes passed 74 seeks each, including checks around 2 and 4 GiB. During the JSONL workload, sampled browser private bytes peaked at 544.8 MiB against an idle median of 241.9 MiB. The median five seconds after closing was 301.4 MiB. This does not establish leak freedom.

The main run preceded final CSV scanning and UI refinements. The [CSV replay](../benchmarks/results/csv-results.json) tested the final quote scanner on the same 1 GiB file. Indexing took 18.23, 7.27 and 7.61 seconds. All 204 sampled jumps were correct. Each search returned 4,194,303 continuation matches and reached the final logical record in the navigation check. The searches took 6.54–6.72 seconds. Across both reports all 556 sampled jumps passed.

JSONL indexing locates boundaries, then fields are parsed on demand for samples and displayed pages. The times do not measure decoding every JSON object. The scanner for multiline formats maintains quote or nesting state and checkpoints logical record starts with physical line numbers. OS caches, background load and execution order were uncontrolled. The figures support feasibility on the tested workloads, not a reliable throughput floor or a speed advantage over raw mode. The large-file run used Chrome only. Offline functional checks also ran in Edge.

## Phase 1 measurements

The [viewer run](../benchmarks/results/viewer-results.json) and [independent replay](../benchmarks/results/viewer-replay.json) used isolated headless Chrome 159.0.8154.113 on Windows 10.0.26300, Intel Core i7-11800H and 15.75 GiB reported RAM. The main run used real synthetic files on disk. The replay used the same 10 GiB file and smaller prefixes with the final 32 bytes restored to match the fixture generator. OS caching and system load were uncontrolled. The main run preceded final long-line and selection refinements. The replay exercised the finished viewer.

| Input | Lines | Main preview / index | Replay preview / index | Replay MiB/s |
| --- | ---: | ---: | ---: | ---: |
| 100 MiB | 409,600 | 91 ms / 0.86 s | 56 ms / 0.34 s | 294.4 |
| 1 GiB | 4,194,304 | — | 54 ms / 10.16 s | 100.8 |
| 5 GiB | 20,971,520 | — | 56 ms / 45.55 s | 112.4 |
| 10 GiB | 41,943,040 | 62 ms / 95.37 s | 54 ms / 131.05 s | 78.1 |

Preview measures a rendering opportunity (two animation frames after rows appear). Index timing ends at the indexed status. The first source slice is 64 KiB. Remaining reads use 4 MiB. The replay's 25 warm lab index scans used five seeded permutations of 256 KiB, 1, 4, 8 and 16 MiB chunks on a 100 MiB prefix. Median throughputs were 144, 247, 349, 395 and 422 MiB/s respectively. That small warm workload does not establish the best large-file default.

- All 110 sampled 100 MiB jumps and 120 sampled 10 GiB jumps matched expected offsets and text. At 10 GiB the full go-to-line interaction through a render frame had a 31.5 ms median and 81.7 ms p95. LM-001 measured a shorter worker round trip. Do not compare those latencies directly.
- The 10 GiB unique-final search took 93.25 s and the cross-chunk emoji search 90.75 s. The dense search counted 41,943,040 occurrences in 111.18 s in the main run and 253.36 s in the replay. Replay timing includes browser automation. The finished viewer wrapped to the last hit in 70 ms including the click, then returned to the first. Both search and indexing rates can vary materially. These are observations on synthetic data, not guarantees.
- The 10 GiB workload had 0.6 ms p95 synthetic key delay and 1.2 ms p95 excess delay on a 20 ms timer. Keyboard samples exclude physical input and paint. Browser private bytes peaked at 545 MiB, 308 MiB above the pre-run median. After 12 open/index/close cycles of 100 MiB each, the final five-second idle median was 307 MiB, about 70 MiB above the initial median. Post-close values showed no sustained upward trend. This does not prove the absence of leaks. The sampler and its limitations are described below.
- Chrome and Edge passed offline functional tests with mixed CSV, JSON and text, keyboard navigation, Unicode, oversized lines and no observed HTTP requests. Edge did not run the large-file ladder. Firefox and Safari remain unverified.

## Build and verify

Follow the [setup and test instructions](../CONTRIBUTING.md#set-up-and-test) to build both TypeScript targets and run the Node and browser tests. Use `npm run build` to rebuild without running tests. esbuild is used only at build time. For static hosting, serve `Log-Meridian.html` as the site's index. The root `index.html` opens the LM-001 engineering lab. The host must allow the bundled inline script and Blob workers.

## Run benchmarks

Run commands from the project root after [setup](#build-and-verify). Browser runs use an installed copy of Chrome by default. Set `LM_BROWSER=msedge` to use Edge. The npm benchmark scripts rebuild the standalone viewer before each run.

### Quick checks

```sh
npm run bench:release -- --quick
npm run bench:mixed -- --quick
```

Each command tests 100 MiB. The release check measures JSONL indexing, navigation, selective search, regex and unfiltered analysis. The mixed check interleaves XML, IIS W3C, access logs, Nginx errors, Syslog, JSONL and text. It checks detected formats, row and byte positions, filters, durations and result navigation.

Omit `-- --quick` to include 10 GiB. Allow at least 13 GiB free for these full runs. For just the 1 GiB and 5 GiB mixed files, use `npm run bench:mixed -- --intermediate`.

Published reports live in `benchmarks/results/`. Local runs write to the ignored `benchmarks/local/` directory. Several commands share a filename and overwrite the previous local report. Set `LM_REPORT` to a fresh path for each result you want to keep. Replay scripts use `LM_REPLAY`. Leave `LM_FIXTURES` unset to generate and clean up temporary files.

### Choose a workload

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

### Compare builds on identical input

1. Use the same hardware, browser, workload and cache conditions. The harness uses disposable browser profiles. Record any differences, regressions or incomplete passes.
2. To reuse structured fixtures, set `LM_FIXTURES` to a directory containing `100.jsonl` and `10240.jsonl`. Generate them with `structuredFixture(dir, mib)` from `benchmarks/structured-fixture.mjs` for `mib` values 100 and 10240. For mixed logs use `structuredFixture(dir, mib, false, true)` to produce `100.mixed.log` and `10240.mixed.log`. The harness leaves supplied fixtures in place.
3. Point `LM_VIEWER` to the earlier standalone HTML file. Set `LM_BUILD` to label the run and `LM_REPORT` to a new output path. Run the baseline command below.
4. Unset `LM_VIEWER` to test the current build. Keep `LM_FIXTURES` unchanged, update `LM_BUILD` and `LM_REPORT`, then run the comparison. Verify results and requested bytes before comparing timings.

| 10 GiB mixed comparison | Earlier viewer | Current viewer |
| --- | --- | --- |
| Whole-file tracing | `npm run bench:whole-trace -- --mixed --ten-only` | Repeat the same command |
| Saved libraries | `npm run bench:performance -- --mixed --ten-only` | `npm run bench:libraries -- --mixed --ten-only` |
| Fresh indexing versus reuse | `npm run bench:performance -- --mixed --ten-only` | `npm run bench:indexes -- --mixed --sampled --ten-only` |

### Other benchmarks

- `npm run bench:scale` checks broad regex, unfiltered analysis, three filters and source jumps at 100 MiB and 10 GiB. Allow 13 GiB free. `npm run bench:order` indexes 100 MiB, 1 GiB, 5 GiB and 10 GiB, orders the largest file, checks result positions and verifies index removal. Allow at least 15 GiB free and a browser profile that allows IndexedDB. Both commands accept `-- --quick` for 100 MiB. Leave `LM_FIXTURES` unset for automatic fixture creation and cleanup.
- After building, run `node benchmarks/timestamp-bench.mjs` to compare query evaluation and full timeline interpretation on distinct synthetic UTC timestamps. Add `--browser` to run three offline browser passes. Set `LM_BASELINE` to an earlier standalone HTML file to compare builds and `LM_REPORT` to a new output path.
- `npm run bench:analysis` measures the offline analysis workflow with 100 MiB and 10 GiB JSONL files. Use `-- --quick` for just 100 MiB. Allow 13 GiB free for the full run.
- `npm run bench:trace` adds partner files, transaction reconstruction and exact scans to the 100 MiB and 10 GiB timeline benchmark. Use `-- --quick` for the smaller run. After building, `node benchmarks/correlation-bench.mjs` measures labelled synthetic chains and noisy drift cases.
- `npm run bench:time` measures JSONL indexing, seeks and timeline windows using 100 MiB and 10 GiB synthetic files. Use `-- --quick` for only the small file. Allow at least 13 GiB of free space for the full run.
- `npm run bench:structured` generates 100 MiB and 10 GiB JSONL files and a 1 GiB multiline CSV. Allow at least 14 GiB free. Use `-- --quick` for a smaller run or `-- --csv-only` for three 1 GiB CSV passes. Leave `LM_FIXTURES` unset to generate and remove temporary data.
- `npm run bench:viewer -- --quick` measures a 100 MiB fixture and repeated close/reopen cycles. Omit `--quick` for a further 10 GiB run.
- To reuse fixtures for the independent replay, run `node --input-type=module -e "import {generate} from './benchmarks/fixture.mjs'; import {writeFile,mkdir} from 'node:fs/promises'; await mkdir('fixtures'); for(const n of [100,10240]){const f=await generate('fixtures',n);await writeFile(f.path+'.json',JSON.stringify(f))}"`. Set `LM_FIXTURES` to that directory for the viewer benchmark. Run `node benchmarks/viewer-replay.mjs fixtures/10240.log` to repeat the chunk experiment and viewer ladder. These explicitly retained fixtures consume over 10 GiB until removed.

## Phase 0 · LM-001 engineering lab

### Run the lab locally

Use Node 22+ with npm. From the project root run `npm ci`, then `npm run lab`. Open the printed loopback URL in a desktop browser. The lab serves its own static files on 127.0.0.1. The selected logs stay in the browser. No server endpoint accepts log data. The compiler and browser driver are development dependencies.

Choose one or more files to start indexing. During the scan the page shows an initial preview and byte progress. After indexing, choose a source and enter a zero-based row number. Enter a case-sensitive UTF-8 literal to count **occurrences**, including overlaps, across sources. Search is a sequential pass. Matches cannot span files. A new job supersedes the current job, so restart indexing if interrupted. Close files clears selected files and worker indexes. Browser reclamation may be delayed.

### Reproduce the experiment

- `npm test` compiles and tests the engine using Node's built-in test runner.
- `npm run bench -- --smoke` runs the small Chrome integration suite.
- `npm run bench` runs the full experiment. Use a separate output path via `LM_REPORT` to retain earlier results.
- `npm run bench -- --index-only` runs the index and retrieval ladder twice without the five search workloads.
- `node benchmarks/summary.mjs benchmarks/results/results.json benchmarks/results/replay.json` displays per-pass rates, nearest-rank percentiles and process samples from the included experiment. To summarize a new full run, use `node benchmarks/summary.mjs benchmarks/local/results.json`.

The automated runs need an installed Chrome. Set `LM_BROWSER=msedge` to experiment with installed Edge. The Windows process sampler uses Windows PowerShell. Other systems omit process samples. The harness uses an isolated headless browser, never an existing user profile. It creates and removes synthetic fixtures in a new temporary directory under `LM_TMP` or the OS temp directory. Allow at least 14 GiB free and substantial time for the full run. Interrupted runs can leave temporary data. Do not run on a nearly full disk.

#### Workload

The fixture is a real disk file. Each MiB carries 4,096 rows with varying lengths, deterministic numeric block and local row identifiers, multilingual UTF-8 and mixed CRLF/LF. Rows average 256 bytes with highly repetitive padding. A traffic-light emoji is split at the 4 MiB read boundary. The final line has no newline. Sample selection uses seed 731 and includes random positions, endpoints, midpoints and neighbours of 2 and 4 GiB where applicable. The generator derives expected starts from its layout and expected text from its output buffers, independently of the browser scanner.

| Literal | Expected count per file |
| --- | ---: |
| MISSING_VALUE | 0 |
| UNIQUE_FINAL | 1 at size minus 32 |
| WARN | 256 per MiB |
| EVENT | 4,096 per MiB |
| SPLIT🚦END | 1 at 4 MiB minus 7 |

The harness records all five search passes separately, times random retrieval through worker replies, samples the event loop every 20 ms and injects Shift through Playwright approximately every 300 ms. The key metric measures browser event timestamp to handler, excluding physical input, automation transport and subsequent painting. Preview time uses two animation frames after the first preview update from file change. It is a rendering opportunity, not a screen capture. The raw I/O pass reads complete byte buffers and touches their endpoints. No forced OS cache flush occurs. Runs are sequential on a shared machine. Compare fresh and repeated reads cautiously.

### Design and limits

- One module worker handles one active job. Local File slices use 4 MiB reads by default. Files in a group are processed serially. The UI and worker both discard obsolete job generations. Cancellation acknowledges supersession and does not synchronously abort a pending OS read.
- The LF scanner retains a Float64 offset every 4,096 rows. Each source reserves 65,536 entries (512 KiB). When full, alternate entries are discarded and the stride doubles. Very long rows or a compacted index can increase seek latency. Numeric offsets never pass through 32-bit bitwise operations.
- Retrieval skips raw bytes up to the target, strips CR only before LF and decodes up to 16 KiB with an explicit preview flag. Malformed UTF-8 uses replacement characters. The original bytes remain in the file. Bare CR separators, UTF-16 files and quoted logical records are outside this experiment.
- Literal search uses a streaming prefix table and native first-byte search. Its state is independent of the number of matches. No match list is retained. Search reports a concatenated byte offset in the raw benchmark data.
- The worker's `peak` field is a model of currently active scan buffers, index capacity and literal tables in bytes. It excludes pending or garbage-collected buffers, strings, the DOM and browser internals. It is not a process-memory measurement.
- Each Windows memory row contains wall time in milliseconds, current phase, process count, summed private bytes, and summed working-set bytes for browser-reported process IDs. Sampling targets 250 ms and may miss spikes. Working sets can double-count shared pages. The idle private baseline is the median before warm-up.
- This lab serves static files for worker compatibility. It has no upload path, analytics, persistent storage or runtime CDN. The synthetic results include environment details and timings. No user log is needed to run the tests.

### Source map

| File | Purpose |
| --- | --- |
| src/engine.ts | Index, literal matching, bounded row retrieval |
| src/worker.ts | Job protocol, progress, file scanning, cancellation |
| index.html and lab/lab.js | Minimal experiment controls |
| lab/serve.mjs | Local static resource allowlist |
| benchmarks/fixture.mjs | Deterministic temporary fixture writer |
| benchmarks/bench.mjs | Browser experiment and Windows process sampling |
| benchmarks/replay.mjs | Independent recheck using the 10 GiB fixture and equivalent shorter prefixes |
| tests/engine.test.mjs | Boundary and retrieval regression tests |
| benchmarks/summary.mjs | Recalculate reported metrics and reject repeated job IDs |
