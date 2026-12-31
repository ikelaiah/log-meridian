# Log Meridian implementation notes

The viewer worker indexes local files and retrieves records for navigation, timelines, traces and reports. A separate query worker scans records for structured filters, analysis and ordering. Both use the same parser. The interface manages browser saves and downloads. The source paths below are relative to the repository root.

See the [user guide](USER-GUIDE.md) for workflows and [security and local data](../SECURITY.md) for privacy, cleanup and reporting.

## Table of contents

| Component | Topics | Source files |
| --- | --- | --- |
| [Viewer](#offline-viewer-and-untrusted-input) | [Browser requirements](#browser-requirements) · [Offline checks](#offline-checks) | `viewer/main.ts`, `viewer/shell.html`, `scripts/build.mjs` |
| [File reader and index](#file-reader-and-index) | [Record boundaries](#record-boundaries) · [Block filters](#block-filters) | `src/viewer-worker.ts`, `src/engine.ts`, `src/pages.ts`, `src/framing.ts`, `src/blocks.ts` |
| [Parser](#record-discovery-and-framing) | [Profile validation](#profile-validation) · [Format detection](#format-detection-and-extraction) · [Field discovery](#field-discovery) | `src/parser.ts`, `src/xml.ts`, `src/web-logs.ts`, `viewer/profiles.ts` |
| [Search](#search-and-result-navigation) | [Literal search](#literal-search) · [Structured filters](#structured-filters) · [Ordering](#ordering-across-files) | `src/viewer-worker.ts`, `src/query-worker.ts`, `src/query.ts`, `src/order.ts` |
| [Analysis](#analysis-calculations) | [Metrics and grouping](#metrics-and-grouping) · [JSON export](#analysis-json) | `src/metrics.ts`, `viewer/analysis.ts`, `viewer/report.ts` |
| [Timeline](#timeline-and-clock-estimates) | [Source windows](#source-windows) · [Clock drift](#clock-drift) | `src/time.ts`, `src/correlation.ts`, `viewer/timeline.ts`, `viewer/comparison.ts` |
| [Tracing](#identifier-matching-and-trace-coverage) | [Link rules](#link-rules) · [Whole-file coverage](#whole-file-coverage) | `src/correlation.ts`, `src/scan-keys.ts`, `src/whole-trace.ts`, `viewer/trace.ts` |
| [Reports and saved data](#reports-and-saved-data) | [Evidence exports](#evidence-exports) · [Preview and redaction](#preview-and-redaction) | `src/report.ts`, `viewer/reports.ts` |
| [Browser storage](#browser-storage) | [Workspaces](#workspace-snapshots) · [Reusable indexes](#index-verification) · [Libraries](#query-and-profile-libraries) | `src/workspace.ts`, `src/index-cache.ts`, `src/library.ts`, `viewer/storage.ts`, `viewer/library-store.ts` |

## Offline viewer and untrusted input

The standalone HTML bundles the scripts, styles, workers, Temporal polyfill, JSBI, RE2JS, saxes and xmlchars. It runs without a server, telemetry or runtime network dependencies. Its Content Security Policy permits inline scripts and styles and local Blob workers. It blocks connections, external resources and form submissions. The hosted data panel offers GitHub links that open on user action.

The interface renders filenames, log records and imported settings as untrusted text using text nodes. Keep these values out of HTML interpolation.

### Browser requirements

The browser must support local files, Blob workers and BigInt. Large [time-ordered queries](#ordering-across-files) also need sufficient IndexedDB quota. The test machine used an Intel Core i7-11800H and 15.75 GiB RAM. Minimum requirements remain undetermined.

| Environment | Verification |
| --- | --- |
| Windows 10.0.26300, Chrome 159.0.8154.113 | Offline workflow, guided case, profile import, search, scratch cleanup and 10 GiB benchmark |
| Same Windows host, Edge 159.0.4402.78 | Offline workflow, guided case, profile import, search and scratch cleanup |
| Other browsers, operating systems and mobile devices | Unverified. Narrow layouts were exercised in desktop browsers |

### Offline checks

The [browser tests](../CONTRIBUTING.md#set-up-and-test) check for unexpected HTTP or HTTPS requests, page errors and console warnings or errors. Coverage includes redaction, workspace restoration, index verification, profile and query validation, library imports, cancellation and storage cleanup.

## File reader and index

### Record boundaries

Each source uses one framing policy. The reader accepts UTF-8 with LF or CRLF and may replace invalid bytes. If a group exceeds 1 MiB or 4,096 lines, the scanner recovers at a physical line boundary.

The virtualized list displays short line prefixes. The detail pane shows up to 16 KiB. A literal hit beyond the preview opens an excerpt at the matching byte. Very long lines can slow nearby seeks.

### Block filters

On line-based sources of at least 8 MiB, block summaries let literal searches and identifier scans skip regions that cannot contain a requested value. Progress includes skipped regions. The filter budget is 16 MiB per source plus bounded metadata. Oversized rows and any tail beyond the directory remain in the scan. The index stores no list of transaction values.

For **Mixed lines**, each eligible block adds a flag, up to 4,096 blocks. Older mixed indexes remain readable but require rebuilding to enable this optimization. The identifier scan shortcut applies to at most eight distinct simple ASCII IDs per pass using built-in aliases or mappings to fields that preserve literal spelling. The viewer keeps blocks where JSON Unicode escapes, XML numeric references, comments, processing instructions, CDATA or nested markup could hide the value. Short, numeric or non-ASCII IDs, mappings involving synthesized fields and grouped records can require a full read.

The mixed parser can synthesize `logFormat`, `timestamp`, `severity`, `facility` and `version`. Mapping any of them disables this shortcut. Keep this list in `src/scan-keys.ts` current when introducing derived fields. The filter checks the active profile on every pass, including mappings for fields outside the initial sample. It stores no additional data in the directory or saved indexes.

For a single eligible identifier, a whole-file trace can check raw bytes before decoding each record fully covered by a block without escapes, markup risk or oversized rows. A forward cursor follows block boundaries. Missing or uncertain coverage retains the decoded check. Only the parser and correlation rules can establish a link.

## Record discovery and framing

### Profile validation

Profiles are declarative. They store the name, format, delimiter, header flag, prefix and explicit mappings. Sampled values, inferred mappings and clock settings stay out of the export. See the [authoring guide](PARSER-GUIDE.md#version-1-contract) for the seven required properties.

The viewer validates locally without downloading the [JSON Schema](parser-profile-v1.schema.json). It rejects extra properties, unknown versions, unsupported formats and unknown roles. Both the imported file and the compact JSON serialization must fit in 64 KiB. Schema character counts can differ from the runtime limits.

- Names must contain non-whitespace text, exclude U+0000 through U+001F and fit in 80 UTF-16 code units.
- Delimiters accept tab or one printable ASCII character other than double quote. Prefixes exclude CR and LF, have a 192-byte UTF-8 limit and must be nonempty in prefix mode.
- A profile accepts up to 128 mappings. Each field name must contain 1–256 UTF-16 code units. The keys `constructor`, `prototype` and `__proto__` are reserved.

### Format detection and extraction

Format detection checks up to 32 opening lines for signatures. Recognized wrappers, directives and headers remain searchable with **Find** but are excluded from event analysis, timeline windows and whole-file traces.

- **XML** groups adjacent or multiline elements. Comments, CDATA and quoted attributes do not split records. The scanner treats outer `logs`, `events`, `entries`, `records`, `root`, `eventset` and `logentries` elements as wrappers, including prefixed names. Unknown containers stay grouped. Attributes use an `@` prefix. Nested paths and named `Data` values are extracted, and repeated elements retain separate values. The adapter parses one bounded record at a time, rejects DTDs and entity declarations and has no external entity resolver. Extracted values and CDATA render as text. Extraction does not validate the document or its schema.
- **IIS W3C** uses the most recent `#Fields:` directive. A dash means missing. The original date and time columns remain alongside a combined UTC `timestamp`. A header allows 4,096 UTF-16 units and 62 distinct column names of up to 128 units each. Duplicate checks ignore case. An invalid directive clears the layout. After 1,024 layout changes the next change disables trusted column mapping for subsequent rows.
- **Apache and Nginx** share common and combined access syntax. Filenames can suggest the server. Error records use separate signatures and expose process and context fields when present.
- **Syslog** exposes priority, numeric facility, severity, host, application and message when available. RFC 5424 structured data uses paths such as `sd.trace@123.requestId`.
- **Mixed lines** reserves `logFormat` for the per-line classification. Values include `xml`, `iis`, `apache`, `nginx`, `access`, `syslog`, `jsonl`, `delimited` and `text`. Shared web access rows use `access`. IIS rows need a matching layout and a recognizable date, time or status. Unrecognized lines fall back to text. Automatic time selection looks for a unique timestamp per record and prefers the combined IIS timestamp. Explicit mappings apply across the source.

### Field discovery

Discovery considers up to 128 opening records within 64 KiB, including a header. It reports populated counts, observed types, distinct values and compatible patterns. An alias contributes 35 points or a pattern-only suggestion starts at 12. The remaining score uses up to 40 for compatible values (18 for name-only roles), 10 for coverage, 5 for consistent types and 10 for sample size. Fewer than three populated examples cap the score at 64. Contradictory patterns cap it at 39. Numeric timestamp suggestions without a supporting name cap at 49. These are heuristics, not probabilities. A field discovered late can still be shown without an inferred role.

Parsed previews allow 16 KiB per record, 64 fields and 12 nesting levels. Oversized records retain a raw preview and a diagnostic. Sample and preview warnings cover only the records examined. Timestamps remain original strings or numbers until [timeline interpretation](#timeline-and-clock-estimates).

## Search and result navigation

### Literal search

**Find** counts case-sensitive occurrences, including overlaps, within each source. It visits the selected files in order and extends indexing as needed. Counts remain partial while progress is visible. The viewer worker retains counters for up to 131,072 matching blocks and rereads the relevant block for navigation. Changing the query or source set clears results. Cancelling Find leaves indexing available.

### Structured filters

Each source checker caches resolved and unresolved timestamps in two generations of up to 512 entries each. When the current generation fills, the next insertion retires the oldest generation. This allows repeated values to enter after an initial run of distinct timestamps. Split date and time fields bypass the cache. A recorded UTC name without an accompanying offset uses the validated fixed-zone query path for supported year-first dates. Regional zones and offset conflicts still use the evidence interpreter. See the [timestamp pilot](BENCHMARKS.md#phase-17-timestamp-query-pilot).

The query worker counts matching records once each. Explicit role mappings take precedence over discovery and aliases. `@timestamp` remains a literal field name.

- **Text** — Contains, equals and regex accept any matching non-null value. Excludes requires at least one value and rejects a record if any value contains the text. Null counts as absent. Ignore case applies to text.
- **Numbers** — Comparisons require finite values. `@Duration` normalizes units to milliseconds.
- **Regex** — RE2JS 2.13.0 compiles patterns without surrounding slashes. Backreferences and lookahead are unsupported. Limits are 256 characters, 24 capture groups and 1,024 compiled instructions. Invalid patterns fail before scanning. User patterns never run in the native JavaScript regex engine.

Scans read up to 4 MiB at a time. A case-sensitive literal in **Match all** can eliminate candidates before parsing, with checks for escaped JSON and numeric representations. Server, XML and mixed parsers permit this only for raw text literals because decoded fields can differ from their on-disk spelling. Framing errors and records over 16 KiB are excluded. Parse warnings suppress structured values but leave successfully framed text within the limit searchable.

The first match appears in file order. For file-order pages of 40 records, the worker replays matches from the nearest of up to 32,768 sparse checkpoints. Sparse hits can be far apart in bytes. Cancelling, editing filters or closing the dialog terminates the query worker and releases results while retaining bookmarks and source indexes.

### Ordering across files

UTC ordering sorts runs of 262,144 positions. One run fits in memory. Larger queries require permission for a temporary IndexedDB index. The estimate assumes every row matches. Each entry costs 32 bytes plus browser overhead and stores a timestamp, source and row numbers, byte offset and length. It excludes messages, filenames and filters.

The worker waits for writes between chunks and retains one lower bound per block of 512 positions, up to 524,288 blocks. A jump loads only blocks that can intersect the requested ranks and reads previews from the originals. This avoids a second full-size merge file. If permission is absent, storage fails or the query needs more than 1,024 runs, the viewer keeps the analysis and warns that results remain in file order.

## Analysis calculations

**Analysis** summarizes only matching records. Start times are inclusive and end times exclusive. Times use the original normalized UTC values to millisecond precision, using the Timeline date order, timezone and repeated-hour choices. Clock adjustments are excluded. An optional UTC split assigns earlier events to Before and all remaining timed records to After. Without a range, unplaced events count toward All only.

### Metrics and grouping

- Frequency bars start at one second and double in width as needed to fit at most 96 UTC buckets. Select a bar for its count. A spike is at least three times the median occupied bucket, with five or more occupied buckets.
- Error counts use the first Severity value, recognizing error, err, fatal, critical, severe and panic. If severity is unavailable, a text heuristic looks for whole words such as error or fatal and can give false positives.
- Latency uses the first Duration value. Values can carry ns, us, µs, ms or s. Unitless numbers normally mean milliseconds. Field suffixes `_ns`, `_us` and `_seconds` override that default. Nearest-rank percentiles use exact frequencies while a period contains at most 16,384 distinct durations. Beyond that the report marks the estimate and uses a deterministic reservoir of 16,384 observations maintained from the first value.
- Error clusters and singleton patterns use the first 512 characters of Message or record text. They normalize common leading dates, numbers, long hexadecimal identifiers and whitespace, then group by the first 180 characters. Treat unusual patterns as leads. Different events can share a signature.
- Duplicates require identical decoded record text across the selected sources, excluding the final line ending. Each group table tracks up to 2,048 distinct keys. Duplicate keys also share a budget of 1,048,576 UTF-16 code units. Existing groups continue counting after a limit, with a partial-coverage warning. The report lists up to 20 examples per section.

### Analysis JSON

Aggregate JSON omits names, filter values, text and example locations by default. Counts, timing data and numeric source identifiers remain. Selected evidence uses a separate [report exporter](#evidence-exports).

## Timeline and clock estimates

Automatic timestamp selection uses a single explicit Timestamp mapping or a unique suggestion scoring at least 50. Zone rules come from the browser through the bundled Temporal polyfill. Calendar timestamps support up to nine fractional digits.

### Source windows

The viewer worker reads windows around each source’s selected row from the sparse index. Each window contains up to 1,000 rows, with a total limit of 10,000. Ordering and inferred ranges apply only to loaded windows. Unseen events may fall anywhere in the sequence.

Each lane uses 24 equal intervals on a common UTC axis, scaled to its busiest interval. Equal instants retain source and record order. Missing timestamps between two nondecreasing observations can have a conditional range but remain outside the sorted list. Raw mode, clipped records and parser warnings preserve the evidence without assigning an instant.

### Clock drift

Clock comparison works on the original timestamps in the source windows independently of the trace and manual adjustments. Only distinct one-to-one key matches with usable UTC timestamps and no conflicting transaction IDs qualify.

The median difference is comparison time minus reference time. Positive values indicate a later reading. At least five distinct reference times over at least 60 seconds are needed for a drift estimate. The Theil–Sen estimate uses pairwise slopes from up to 96 evenly spaced observations in chronological order. Residuals are measured against a median intercept using all pairs. A possible drift requires at least 1 ms of fitted change and at least six times the median absolute residual. A rising offset produces positive parts per million (ppm).

## Identifier matching and trace coverage

### Link rules

A verified link requires the same case-sensitive parsed value and role (transaction, request or correlation ID). Roles come from mappings or aliases. Values compare as text, so numeric 42 can match the string `"42"`. A message substring alone cannot join records. Equal identifiers do not establish causation or uniqueness.

Each row retains up to eight eligible fields of at most 160 UTF-16 code units each. Raw mode, clipped or flagged records, empty or placeholder values and conflicting repeated fields cannot supply keys.

The first breadth-first path wins. Inferred links can pass through intermediate identifiers. Each link records its parent source and row, field names, mapping origins and value. Conflicting transaction IDs block links. Once established, a transaction ID constrains the path even across records without that field.

Window traces can add context from session IDs, manually mapped **Shared value** fields and nearby events. Clock adjustments affect proximity. Zero disables it. Context never extends a path. **Include inferred** changes visibility. The displayed span covers visible timed events before source filtering and can differ from transaction latency.

### Whole-file coverage

Each pass searches all parsed sources for the current identifiers. A later file can supply a key that requires revisiting an earlier file. Scans read up to 4 MiB at a time with bounded overlap, reuse record framing and apply [block filters](#block-filters) before checking parsed keys.

| Limit | Effect |
| --- | --- |
| Four identifier links | Expansion stops. A warning indicates another identifier at the boundary. |
| More than 100 distinct records for a key | The key is weak evidence. Matches are inferred and stop expanding. Window traces apply the frequency limit within the window. |
| 10,000 distinct candidates, including the seed and conflicts | The next candidate stops the scan with partial coverage. Matches from the interrupted pass remain inferred and cannot extend the trace. |

Coverage identifies raw and unavailable sources. Skips count visits to oversized, damaged or flagged candidates. A row can contribute several skips across passes. Zero skips cannot establish that every record was valid.

## Reports and saved data

### Evidence exports

Reports sort evidence by source and record. Record numbers start at one and byte positions at zero. Grouped records include their physical line range. Excerpts start at the beginning of the record and stop at 2,048 UTF-16 code units.

#### Preview and redaction

Changing the record selection invalidates the preview. Both downloads use the same redacted projection. Report text normalizes line breaks and replaces unsafe control and direction override characters. HTML uses text nodes and a Content Security Policy that blocks scripts. Markdown renders imported text as indented code.

### Browser storage

Browser workspaces, reusable indexes and libraries are opt-in. [Temporary ordering indexes](#ordering-across-files) have an independent lifecycle. See [data retention and cleanup](../SECURITY.md#data-lifecycle) for privacy implications.

#### Workspace snapshots

**Save in browser** writes unencrypted JSON to the `log-meridian-workspaces-v1` IndexedDB database. **Download JSON** works without IndexedDB. Startup loads no workspace automatically. Closing all sources releases worker state independently of browser saves.

| Version 1 snapshot | Contents |
| --- | --- |
| Session | Name, save time, active source and clock adjustment toggle |
| Per source | Size, record count, sample hashes, selection, scroll position, applied profile, mappings, clock settings and corrections |
| Limits | 8 MiB of JSON, 32 sources, 500 bookmark positions and 2,000 characters per note |
| Optional | Filenames and notes |
| Excluded | Raw log bodies, file handles, queries and indexes |

Relinking compares file sizes and a SHA-256 digest over three 16 KiB samples from the start, middle and end. Files up to 48 KiB are hashed in full. A separate digest covers up to 256 bytes at each bookmark. These checks identify likely matches and can miss changes outside the samples.

Restoration checks record counts and resolves bookmark byte positions before replacing the session. The old and new indexes can coexist during verification. Viewport size can affect restored scroll positions. After regrouping, a bookmark may appear as a byte position until opened or restored.

#### Index verification

Reusable indexes use separate keys in the workspace database. They retain row counts, checkpoint offsets, physical line positions, framing recovery counts, block boundaries, search membership filters and digests of content and parser settings. They omit raw records and file handles. Membership filters can indicate whether a byte sequence may occur.

The final storage transaction replaces the snapshot and indexes together. Before reuse, the worker checks format version, checksum, bounds and parser identity. Missing, incompatible, corrupt or bypassed indexes fall back to [workspace checks](#workspace-snapshots).

- **Full verification** computes a fingerprint from ordered SHA-256 chunk digests covering the entire source. Restore reads the linked file in bounded chunks and reconstructs sampled fields and changing IIS column layouts.
- **Fast verification** checks modification time and up to 64 evenly spaced 64 KiB windows including both ends. Files up to 4 MiB are sampled in full. The viewer checks bookmark samples and reconstructs IIS layouts from saved row positions. The cache retains a digest without storing header text. A changed modification time blocks reuse. Edits between samples can go undetected if the timestamp is preserved. Fast saves default to rebuilding unless reuse is explicitly selected.

#### Query and profile libraries

Opening a library accesses the separate `log-meridian-libraries` IndexedDB database. Only an explicit save or confirmed import stores settings. The libraries are independent of workspaces and temporary indexes.

A single query export contains filter values and UTC boundaries. Import accepts up to 64 KiB. Source selection, parser mappings and clock settings are separate.

Version 1 library JSON contains `version`, `kind` (`queries` or `profiles`) and an `entries` array of name/value pairs. Each import is limited to 4 MiB. Unknown versions, invalid settings, duplicate names within a file and batches exceeding the combined limit are rejected. Profile entries retain their own version check. Regex and numeric predicates are checked at execution by the query worker.
