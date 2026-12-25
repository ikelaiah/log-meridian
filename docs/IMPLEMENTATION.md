# Log Meridian implementation notes

This reference explains how Log Meridian interprets records, limits memory use and verifies saved data. For the steps to perform an investigation, see the [user guide](USER-GUIDE.md).

## Offline viewer and untrusted input

The standalone HTML bundles the scripts, styles, workers, Temporal polyfill, JSBI, RE2JS, saxes and xmlchars. It runs without a server, telemetry or runtime network dependencies. Its Content Security Policy permits inline scripts and styles and local Blob workers. It blocks connections, external resources and form submissions. The hosted data panel offers GitHub links that open on user action.

Treat filenames, log records and imported settings as untrusted text. Render evidence with text nodes and avoid interpolating imported values into HTML. Profiles are declarative. The [query limits](#structured-filters) constrain regex compilation, but large scans can still take time. Keep cancellation available.

XML parsing operates on one bounded record at a time. The adapter rejects DTDs and entity declarations and has no external entity resolver. Decoded values and CDATA are displayed through text nodes. Framing extracts records without validating the entire document.

The [offline viewer tests](../CONTRIBUTING.md#set-up-and-test) check for unexpected HTTP or HTTPS requests, page errors and console warnings or errors during the tested workflows. They exercise report redaction, workspace restoration, cache verification, profile and query validation, library imports, cancellation and cleanup of saved and temporary data. See [security and local data](../SECURITY.md) for user precautions and private reporting.

## Record discovery and framing

Discovery considers up to 128 opening records within 64 KiB, including a header. It reports populated counts, observed types, distinct values and compatible patterns. An alias contributes 35 points or a pattern-only suggestion starts at 12. The remaining score uses up to 40 for compatible values (18 for name-only roles), 10 for coverage, 5 for consistent types and 10 for sample size. Fewer than three populated examples cap the score at 64. Contradictory patterns cap it at 39. Numeric timestamp suggestions without a supporting name cap at 49. These are heuristics, not probabilities. A field discovered late can still be shown without an inferred role.

The parser handles UTF-8 with LF and CRLF. Replacement characters may appear for invalid bytes. A source uses one framing policy. Check ambiguous formats manually. Parsed previews are limited to 16 KiB per record, 64 fields and 12 nesting levels. Oversized records retain a raw preview and a diagnostic. For runaway groups the scanner recovers at a physical line boundary after 1 MiB or 4,096 lines. Diagnostics on viewed records and warnings in the opening sample are not a full-file validation count. Timestamps remain original strings or numbers. Timeline interpretations are separate from the parser output.

### Profile validation

Profiles are declarative. They store the name, format, delimiter, header flag, prefix and explicit mappings. Sampled values, inferred mappings and clock settings stay out of the export. See the [authoring guide](PARSER-GUIDE.md#version-1-contract) for the seven required properties.

The viewer validates locally without downloading the [JSON Schema](parser-profile-v1.schema.json). It rejects extra properties, unknown versions, unsupported formats and unknown roles. Both the imported file and the compact JSON serialization must fit in 64 KiB. Schema character counts can differ from the runtime limits.

- Names must contain non-whitespace text, exclude U+0000 through U+001F and fit in 80 UTF-16 code units.
- Delimiters accept tab or one printable ASCII character other than double quote. Prefixes exclude CR and LF, have a 192-byte UTF-8 limit and must be nonempty in prefix mode.
- A profile accepts up to 128 mappings. Each field name must contain 1–256 UTF-16 code units. The keys `constructor`, `prototype` and `__proto__` are reserved.

### Format detection and extraction

Format detection samples up to 32 opening lines for line signatures. Field discovery uses the separate record sample described above. Recognized wrappers, directives and headers remain available to **Find** but are excluded from event analysis.

- **XML** groups adjacent or multiline elements. Comments, CDATA and quoted attributes do not split records. The scanner treats outer `logs`, `events`, `entries`, `records`, `root`, `eventset` and `logentries` elements as wrappers, including prefixed names. Unknown containers stay grouped. Attributes use an `@` prefix. Nested paths and named `Data` values are extracted, and repeated elements retain separate values. Extraction does not validate the document or its schema. DTDs and custom entities are disabled.
- **IIS W3C** uses the most recent `#Fields:` directive. A dash means missing. The original date and time columns remain alongside a combined UTC `timestamp`. A header allows 4,096 UTF-16 units and 62 distinct column names of up to 128 units each. Duplicate checks ignore case. An invalid directive clears the layout. After 1,024 layout changes the next change disables trusted column mapping for subsequent rows.
- **Apache and Nginx** share common and combined access syntax. Filenames can suggest the server. Error records use separate signatures and expose process and context fields when present.
- **Syslog** exposes priority, numeric facility, severity, host, application and message when available. RFC 5424 structured data uses paths such as `sd.trace@123.requestId`.
- **Mixed lines** reserves `logFormat` for the per-line classification. Values include `xml`, `iis`, `apache`, `nginx`, `access`, `syslog`, `jsonl`, `delimited` and `text`. Shared web access rows use `access`. IIS rows need a matching layout and a recognizable date, time or status. Unrecognized lines fall back to text. Automatic time selection looks for a unique timestamp per record and prefers the combined IIS timestamp. Explicit mappings apply across the source.

## Search and result navigation

The list is virtualised. It shows a short prefix of each line and the detail pane shows up to 16 KiB. A hit beyond that limit opens an excerpt starting at the matching byte. Very long lines may slow neighbouring seeks. Search is case-sensitive, includes overlaps and never crosses sources. Find visits the selected files in order and skips indexed blocks that cannot contain the literal. Results are partial while the percentage is visible. Search resumes indexing and extends it as needed. The worker stores counters for matching blocks, up to 131,072 blocks, and reads the relevant block again for navigation. Changing the query or source set clears the result list. Cancelling a search leaves background indexing available.

### Structured filters

- Type an exact field name or use a role suggestion beginning with @. Role filters honor explicit **Parser** mappings first, followed by discovery and aliases. `@timestamp` remains a literal field name. Ignore case applies to text values. Contains, equals and regex accept any matching non-null value. Excludes requires at least one value and rejects the row if any contains the supplied text. Null counts as absent. Numeric comparisons require finite numbers. Use **@Duration** for numeric comparisons in milliseconds across unit formats.
- Regex uses bundled RE2JS 2.13.0 with no surrounding slashes. For instance `(?s)timeout.*rollback` can span a grouped record. Backreferences and lookahead are unsupported. Patterns are capped at 256 characters, 24 capture groups and 1,024 compiled instructions. Invalid patterns fail before scanning. No user pattern runs through the native JavaScript RegExp engine.
- The separate query worker streams up to 4 MiB per read. A case-sensitive literal in Match all can skip impossible rows before parsing. Escaped JSON and numeric representations receive additional checks. With dedicated server, XML and mixed parsers, only raw text literals can skip parsing. Decoded and derived fields may have different spellings on disk. The scan excludes recognized headers and XML wrappers, framing errors and records over 16 KiB. Parsing warnings suppress structured values. Original record text remains searchable for successfully framed rows within the limit. Counts represent records, regardless of the number of occurrences.
- During scanning the first match appears in file order. After the scan, navigate in pages of 40 or type a one-based result number and press Enter. In file order the worker retains up to 32,768 sparse result checkpoints and replays a bounded number of matches from the nearest checkpoint for later pages. The physical bytes between sparse hits may be large. Select any result or group example to return to the original source. Cancelling, editing a filter or closing the dialog terminates the query worker and releases results. Indexes and bookmarks stay available.

### Ordering across files

Up to 262,144 matches can be ordered in memory. For more, check **Allow temporary disk index** before running. The estimate assumes every row matches. Larger queries write 32 bytes per match plus browser overhead to a temporary IndexedDB database associated with this origin. This includes timestamps, source numbers, row numbers, byte offsets and lengths. These positions can be sensitive. No original messages, file names or filter values are stored. File order never requires this index. If permission is off, storage creation or writing fails, or more than 1,024 runs are needed, the scan retains its analysis and shows a file-order warning.

The worker sorts runs of 262,144 positions, waits for writes between chunks and keeps one lower bound for each block of 512 positions. A jump loads the blocks that can intersect the requested ranks and reads short previews from the source files. The directory grows with the number of blocks, up to 524,288 blocks. There is no second full-size merge file. Keep the original files available while browsing.

## Analysis calculations

**Analysis** summarizes only matching records. Start times are inclusive and end times exclusive. Times use the original normalized UTC values to millisecond precision, using the Timeline date order, timezone and repeated-hour choices. Clock adjustments are excluded. An optional UTC split assigns earlier events to Before and all remaining timed records to After. Without a range, unplaced events count toward All only.

- Frequency bars start at one second and double in width as needed to fit at most 96 UTC buckets. Select a bar for its count. A spike is at least three times the median occupied bucket, with five or more occupied buckets.
- Error counts use the first Severity value, recognizing error, err, fatal, critical, severe and panic. If severity is unavailable, a text heuristic looks for whole words such as error or fatal and can give false positives.
- Latency uses the first Duration value. Values can carry ns, us, µs, ms or s. Unitless numbers normally mean milliseconds. Field suffixes `_ns`, `_us` and `_seconds` override that default. Nearest-rank percentiles use exact frequencies while a period contains at most 16,384 distinct durations. Beyond that the report marks the estimate and uses a deterministic reservoir of 16,384 observations maintained from the first value.
- Error clusters and singleton patterns use the first 512 characters of Message or record text. They normalize common leading dates, numbers, long hexadecimal identifiers and whitespace, then group by the first 180 characters. Treat unusual patterns as leads. Different events can share a signature.
- Duplicates require identical decoded record text across the selected sources, excluding the final line ending. Each group table tracks up to 2,048 distinct keys. Duplicate keys also share a budget of 1,048,576 UTF-16 code units. Existing groups continue counting after a limit, with a partial-coverage warning. The report lists up to 20 examples per section.

## Identifier matching and trace coverage

- **Verified ID** means the same case-sensitive parsed value under the same transaction, request or correlation role. An alias or explicit mapping assigns each role. Equality alone cannot establish causation or guarantee that IDs are unique across systems.
- **Inferred** includes paths through intermediate identifiers. The explanation shows the parent source and row, field names, mapping origins and value. The first breadth-first path wins. Exploration stops after four ID edges. Keys occurring over 100 times in a window are treated as weak evidence and stop expansion. Conflicting transaction IDs on the seed or adjacent records block links.
- Session IDs and manually mapped **Shared value** fields supply context only. Use this role on both sides of a vendor-specific join. **Nearby ± ms** adds candidates from other sources around the selected instant. Zero disables proximity. The clock adjustment switch affects proximity. Neither context nor proximity expands a trace further.
- **Include inferred** controls the window view. The span runs from the earliest to latest visible timed event in the trace before filtering by source. It need not equal transaction latency. Review the individual observations before drawing conclusions.

The worker reads up to 4 MiB at a time with a bounded overlap and reuses logical record framing. A byte prefilter skips impossible candidates when safe. Matching requires parsed evidence, so message substrings alone cannot join records. Raw mode, clipped or flagged records, empty and placeholder values and conflicting repeated text fields cannot supply keys. Each row retains at most eight eligible fields of up to 160 UTF-16 code units each. Values compare as text, so numeric 42 can match the string 42. The scan skip count covers encountered oversize records and rejected candidates, not all malformed records.

Whole-file tracing searches all parsed sources for the current identifiers in each pass. A later source can supply a key that requires another pass over an earlier file. A transaction ID established on a path constrains later matches even when intermediate records lack that field.

**Coverage limits.** An identifier on more than 100 distinct records is weak evidence. Its matches are inferred and stop there. Headers are excluded. The coverage summary identifies raw or unavailable sources. The trace retains at most 10,000 distinct candidates including the starting row and conflicting candidates. If another candidate is found, the scan stops and reports partial coverage. A match from the interrupted pass is inferred and cannot recruit further records. A four-link warning means another identifier was present at that boundary. A skip counts an encountered oversized, framing-damaged or flagged candidate visit, so a record can count more than once. A zero skip count does not certify every source record.

**How the viewer skips work.** On line-based sources of at least 8 MiB, the existing block summaries can rule out regions that cannot contain any requested identifier. Both exact key scans and whole-file traces check the parsed field role and complete value on surviving candidates. A message containing the same characters does not establish a link. Progress includes regions ruled out by the summaries.

On **Mixed lines**, the shortcut applies to at most eight distinct simple ASCII IDs per pass using built-in mappings. The viewer keeps blocks where JSON Unicode escapes, XML numeric references, comments, processing instructions, CDATA or nested markup could hide the value. Short, numeric or non-ASCII IDs, custom mixed mappings and grouped records can require a full read. An older saved mixed index still opens. Rebuild it once to enable skipping on mixed logs.

The filter budget stays at 16 MiB per source plus bounded metadata. A fresh mixed index adds one flag per eligible block, up to 4,096 blocks. Oversized rows and any tail beyond the directory stay in the scan. The viewer stores no list of transaction values in the index.

## Timeline and clock estimates

Automatic timestamp selection uses a single explicit Timestamp mapping or a unique suggestion scoring at least 50. Zone rules come from the browser through the bundled Temporal polyfill. Calendar timestamps support up to nine fractional digits.

Bars show 24 equal time intervals on a common UTC axis, scaled to the busiest interval in each lane. Select a bar to browse that source starting at the interval. Equal instants retain source and record order. Missing times between two nondecreasing observed neighbors can show a conditional inferred range. They stay outside the sorted list. Raw mode, clipped records and parser warnings keep their evidence without assigning an instant.

The worker reads windows on demand from the existing sparse index. The timeline starts in the window containing each source's selected row, up to 1,000 rows per source and 10,000 total. Source arrows move by a window. Enter an exact start row in source settings or use **Refresh** after indexing advances. Sorting and missing-time ranges cover only these windows. Unseen rows can precede, follow or fall between displayed events. Recognized headers and XML wrappers are excluded.

### Clock drift

Clock comparison works on the original timestamps in the source windows independently of the trace and manual adjustments. Only distinct one-to-one key matches with usable UTC timestamps and no conflicting transaction IDs qualify.

The median difference is comparison time minus reference time. Positive values indicate a later reading. At least five distinct reference times over at least 60 seconds are needed for a drift estimate. The Theil–Sen estimate uses pairwise slopes from up to 96 evenly spaced observations in chronological order. Residuals are measured against a median intercept using all pairs. A possible drift requires at least 1 ms of fitted change and at least six times the median absolute residual. A rising offset produces positive parts per million (ppm).

## Reports and saved data

### Evidence exports

Reports sort evidence by source and record. Record numbers start at one and byte positions at zero. Grouped records include their physical line range. Excerpts begin at the start of the record and stop at 2,048 UTF-16 code units. Markdown renders imported data as indented code. Changing the selected records invalidates the preview.

Both downloads use the redacted preview. Report text normalizes line breaks and replaces unsafe control and direction override characters. HTML reports render text nodes with a Content Security Policy that blocks scripts. The separate aggregate JSON export omits names, filter values, text and example locations by default.

### Workspace snapshots

**Save in browser** writes an unencrypted JSON snapshot to the `log-meridian-workspaces-v1` IndexedDB database. The viewer loads no workspace automatically. **Download JSON** works without IndexedDB. Closing all sources releases worker state independently of browser saves.

The snapshot keeps the active source, each source's selection and scroll position, applied parser profile, field mappings, clock choices and corrections, the clock adjustment toggle, and up to 500 bookmark positions across 32 sources. Each note can contain up to 2,000 characters. The version 1 JSON limit is 8 MiB. Viewport size can affect the restored scroll position. After a grouping change, a bookmark may appear as a byte position until opened or restored.

Snapshots also include a name, save time, source sizes, record counts and sample hashes. Filenames and notes are optional. The snapshot excludes raw log bodies, file handles, queries and indexes.

Relinking compares file sizes and a SHA-256 digest over three 16 KiB samples from the start, middle and end. Files up to 48 KiB are hashed in full. A separate digest covers up to 256 bytes at each bookmark. These checks identify likely matches and can miss changes outside the samples.

Restoration checks record counts and resolves bookmark byte positions before replacing the open session. The previous index can coexist with the new one during verification. See [security and local data](../SECURITY.md#data-lifecycle) for retention and cleanup guidance.

### Query and profile libraries

A single query export contains filter values and UTC boundaries. Import accepts up to 64 KiB. Source selection, parser mappings and clock settings are separate.

Opening a library accesses the separate `log-meridian-libraries` IndexedDB database. Only an explicit save or confirmed import stores settings. The libraries are independent of workspaces and temporary indexes.

Version 1 library JSON contains `version`, `kind` (`queries` or `profiles`) and an `entries` array of name/value pairs. Each import is limited to 4 MiB. Unknown versions, invalid settings, duplicate names within a file and batches exceeding the combined limit are rejected. Profile entries retain their own version check. Regex and numeric predicates are checked at execution by the query worker.

### Index verification

Reusable indexes use separate keys in the workspace database. They retain row counts, checkpoint offsets, physical line positions, framing recovery counts, block boundaries, search membership filters and digests of content and parser settings. They omit raw records and file handles. Membership filters can indicate whether a byte sequence may occur.

Before reuse, the worker checks the format version, checksum, bounds and parser identity. Missing, incompatible, corrupt or bypassed indexes fall back to ordinary workspace checks. The default save computes a fingerprint from ordered SHA-256 chunk digests covering the entire source. The final storage transaction replaces the snapshot and indexes together. Full verification reads the original bytes in bounded chunks. Restoration recreates sampled fields and changing IIS column layouts from the linked files.

Fast verification checks modification time and up to 64 evenly spaced 64 KiB windows, including both ends. Files up to 4 MiB are sampled in full. The viewer also checks bookmark samples and reads saved IIS header locations to reconstruct column names. The cache retains layout row positions and a digest for these checks without storing header text. Fast saves default to rebuilding unless reuse is explicitly selected. A changed modification time blocks fast reuse. Edits between samples can go undetected if the timestamp is preserved.

## Browser requirements

| Environment | Verification |
| --- | --- |
| Windows 10.0.26300, Chrome 159.0.8154.113 | Offline workflow, guided case, profile import, search, scratch cleanup and 10 GiB benchmark |
| Same Windows host, Edge 159.0.4402.78 | Offline workflow, guided case, profile import, search and scratch cleanup |
| Other browsers, operating systems and mobile devices | Unverified. Narrow layouts were exercised in desktop browsers |

The test machine used an Intel Core i7-11800H and 15.75 GiB RAM. Minimum requirements have yet to be established. The browser must allow local files, Blob workers and modern JavaScript including BigInt. Large UTC indexes also need sufficient IndexedDB quota. Keep the source files accessible and unchanged during an investigation. The single-file viewer uses session memory by default. See [security and local data](../SECURITY.md) before handling confidential records.
