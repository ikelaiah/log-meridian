# Log Meridian user guide

[Start with the demo or open logs offline](../README.md) · [Parser profiles](PARSER-GUIDE.md) · [Security and local data](../SECURITY.md)

| Task | Sections |
| --- | --- |
| Get started | [Missing payment walkthrough](#the-missing-payment) · [Open files](#open-a-workspace) · [Keyboard shortcuts](#keyboard-shortcuts) |
| Check a format | [Server logs](#read-a-server-log) · [Unfamiliar files](#investigate-an-unfamiliar-file) |
| Search | [Filters](#search-and-analyze) · [UTC ordering](#order-entire-files-by-time) · [Analysis](#read-the-analysis) |
| Follow a transaction | [Reconstruct a transaction](#reconstruct-a-transaction) · [Trace all files](#trace-all-files) |
| Check timestamps | [Source clocks](#compare-source-clocks) · [Clock differences](#detect-clock-differences) |
| Keep and share evidence | [Reports](#prepare-an-investigation-report) · [Workspaces](#save-and-restore-an-investigation) · [Libraries](#browser-libraries) · [Indexes](#reuse-local-indexes) |
| Check compatibility | [Browser and hardware support](#browser-and-hardware-support) · [Known limitations](#known-limitations) |

## The missing payment

Select **Try investigation** above the search bar. With your own files open, the sample button is hidden. Open a separate copy of the app to keep your investigation intact.

1. Read the recorded UTC order. The gateway appears to start before the request, and the ledger timeout appears after the HTTP 502.
2. Open **Inspect clock evidence**. The fixture defines five simultaneous observations on each system, independent of the failed transaction. Checkout is the reference. Gateway is 4.800 seconds slow and Ledger is 12.400 seconds fast. A shared identifier in real logs does not guarantee simultaneity.
3. Choose **Apply corrections**, then select **Lock timeout**. The 5,000 ms wait and rollback come directly from the multiline record. The relationship to the checkout request is inferred through the gateway's activity ID. Switch to **Recorded** to see how clock alignment changes the sequence.
4. Choose **Inspect in viewer** to replace the opening examples and their bookmarks with these three files. The selected record, mappings and chosen corrections carry over. Try **Timeline → Trace selected**. The unrelated successful payment stays outside the six-event trace.

## Open a workspace

The initial workspace contains three fictional example files. Try searching for `TX-88492` and pressing F3 to follow it from plain text to CSV. Open files or drop them onto the window to replace the examples. Subsequent imports append sources up to a session maximum of 32. Closing a source removes its bookmarks. Closing all sources terminates the worker. Tab saves remain until forgotten or reloaded. Browser storage is opt-in for workspaces, libraries and temporary UTC indexes. Copy sends the visible detail or excerpt to the system clipboard.

## Keyboard shortcuts

| Operation | Control |
| --- | --- |
| Open files | Ctrl+O or drop |
| Browse | Select a line, then use arrows, Page Up/Down, Home/End or the position slider |
| Jump to an indexed row | Ctrl+G, one-based line or record numbers |
| Literal search | Ctrl+F, choose scope, Enter |
| Next or previous hit | F3 or Shift+F3 |
| Stop a search | Esc or Cancel |
| Save or remove a bookmark | B, up to 500 per session |
| Add or edit a bookmark note | N |
| Prepare an investigation report | R |
| Save or restore a workspace | Ctrl+S or Cmd+S |
| Pause and resume indexing | Status bar controls |

The list is virtualised. It shows a short prefix of each line and the detail pane shows up to 16 KiB. A hit beyond that limit opens an excerpt starting at the matching byte. Very long lines may slow neighbouring seeks. Search is case-sensitive, includes overlaps and never crosses sources. Find visits the selected files in order and skips indexed blocks that cannot contain the literal. Results are partial while the percentage is visible. Search resumes indexing and extends it as needed. The worker stores counters for matching blocks, up to 131,072 blocks, and reads the relevant block again for navigation. Changing the query or source set clears the result list. Cancelling a search leaves background indexing available.

## Read a server log

Open a file, choose **Parser** and compare the detection reason with a few raw records. For an interleaved file choose **Mixed lines** if the opening sample shows only one format. Select **Fields** to inspect `logFormat`. Use **Search & analyze** with `logFormat` equals `iis` and `sc-status` >= `500` to find failed IIS requests. Select a result to inspect the original evidence.

The [parser guide](PARSER-GUIDE.md#check-a-dedicated-parser) explains XML paths, changing W3C columns, web access layouts, Syslog fields and mixed timestamps. Existing version 1 profiles still work. Profiles using new format names need this build or later.

## Investigate an unfamiliar file

1. Open a source and select **Parser** beside its filename. Review the suggested format and sample evidence. Use **Raw lines** at any time to recover the original physical view.
2. For vendor exports choose **Delimited**, specify one ASCII delimiter (use `\t` for Tab), and confirm whether the first row is a header. For application-specific multiline entries, **Record prefix** starts records at a literal, case-sensitive prefix. **Preview settings** reruns discovery on the opening sample.
3. Choose a role next to a field to override discovery. **Ignore** hides the value in Fields and excludes it from timestamp selection. **Apply to source** updates the mapping or rebuilds that source when framing changes. Bookmarks in regrouped files become byte links. Select one after indexing to relocate it.
4. Switch between **Fields** and **Raw** to compare the interpretation with the original text. Grouped rows show physical line ranges and zero-based byte offsets. A search inside a continuation selects its parent record. Field names first encountered beyond the sample can be mapped by selecting the record and reopening Parser.
5. **Save in tab** stores a named configuration for this session. **Profile library** can retain it in the browser. **Export JSON** downloads a version 1 profile. On a different source choose **Import JSON**, inspect the preview, then apply. Profiles contain the name, format, delimiter, header switch, prefix and explicit field mappings. They exclude sampled values and automatically inferred mappings. Review the literal prefix, name and field names before sharing. Imported profiles must be declarative, at most 64 KiB and contain only supported properties.

| Parser | Behaviour |
| --- | --- |
| Text / key-value | Retains the message and extracts common severity words, leading timestamp text and key=value pairs |
| JSON Lines | Uses the original newline index. Parses visible records on demand. Nested paths use dots and array subscripts |
| Multiline JSON | Balances brackets outside strings across lines. A top-level array is one document |
| Delimited | Handles doubled double quotes, LF/CRLF inside quoted cells, TSV, CSV and custom delimiters. A header remains visible and counts as one row |
| Stack traces | Groups common Java, Python and .NET continuations using indentation and exception markers |
| Record prefix | Starts a new record at a literal prefix, retaining any preamble |
| XML | Groups complete elements, including multiline siblings. Extracts attributes, element paths, named Data values and CDATA |
| IIS W3C | Uses the applicable #Fields layout, keeps missing placeholders as null and joins UTC date and time |
| Apache / Nginx access | Common and combined requests share a layout. Use this option when the server is unknown |
| Apache | Access and error logs, including module, process, client and error codes |
| Nginx | Access and error logs, including connection, request and upstream context |
| Syslog | Traditional headers and RFC 5424 v1 structured data. Yearless timestamps stay unplaced |
| Mixed lines | Classifies single-line events individually, includes JSONL, delimited and text records and chooses a timestamp per record |

Discovery considers up to 128 opening records within 64 KiB, including a header. It reports populated counts, observed types, distinct values and compatible patterns. An alias contributes 35 points or a pattern-only suggestion starts at 12. The remaining score uses up to 40 for compatible values (18 for name-only roles), 10 for coverage, 5 for consistent types and 10 for sample size. Fewer than three populated examples cap the score at 64. Contradictory patterns cap it at 39. Numeric timestamp suggestions without a supporting name cap at 49. These are heuristics, not probabilities. A field discovered late can still be shown without an inferred role.

The parser handles UTF-8 with LF and CRLF. Replacement characters may appear for invalid bytes. A source uses one framing policy. Check ambiguous formats manually. Parsed previews are limited to 16 KiB per record, 64 fields and 12 nesting levels. Oversized records retain a raw preview and a diagnostic. For runaway groups the scanner recovers at a physical line boundary after 1 MiB or 4,096 lines. Diagnostics on viewed records and warnings in the opening sample are not a full-file validation count. Timestamps remain original strings or numbers. Timeline interpretations are separate from the parser output.

## Search and analyze

Use **Find** for immediate case-sensitive literal search, including long lines. After indexing, choose **Search & analyze** or press Ctrl+Shift+F to work with logical records. Leave the filters blank for an overview. Select one file or all sources and combine up to eight conditions with **Match all** or **Match any**.

| Goal | Field | Operator | Value |
| --- | --- | --- | --- |
| Find a transaction in raw records | Leave blank | contains | `TX-88492` |
| Match mapped severity across formats | `@Severity` | regex | `^(ERROR\|FATAL\|CRITICAL)$` |
| Find slow requests | `@Duration` | >= | `1000` |
| Inspect a nested property | `context.requestId` | equals | `R-42` |
| Find records without an identifier | `@Request ID` | missing | Leave blank |

- Type an exact field name or use a role suggestion beginning with @. Role filters honor explicit **Parser** mappings first, followed by discovery and aliases. `@timestamp` remains a literal field name. Ignore case applies to text values. Contains, equals and regex accept any matching non-null value. Excludes requires at least one value and rejects the row if any contains the supplied text. Null counts as absent. Numeric comparisons require finite numbers. Use **@Duration** for numeric comparisons in milliseconds across unit formats.
- Regex uses bundled RE2JS 2.13.0 with no surrounding slashes. For instance `(?s)timeout.*rollback` can span a grouped record. Backreferences and lookahead are unsupported. Patterns are capped at 256 characters, 24 capture groups and 1,024 compiled instructions. Invalid patterns fail before scanning. No user pattern runs through the native JavaScript RegExp engine.
- The separate query worker streams up to 4 MiB per read. A case-sensitive literal in Match all can skip impossible rows before parsing. Escaped JSON and numeric representations receive additional checks. With dedicated server, XML and mixed parsers, only raw text literals can skip parsing. Decoded and derived fields may have different spellings on disk. The scan excludes recognized headers and XML wrappers, framing errors and records over 16 KiB. Parsing warnings suppress structured values. Original record text remains searchable for successfully framed rows within the limit. Counts represent records, regardless of the number of occurrences.
- During scanning the first match appears in file order. After the scan, navigate in pages of 40 or type a one-based result number and press Enter. In file order the worker retains up to 32,768 sparse result checkpoints and replays a bounded number of matches from the nearest checkpoint for later pages. The physical bytes between sparse hits may be large. Select any result or group example to return to the original source. Cancelling, editing a filter or closing the dialog terminates the query worker and releases results. Indexes and bookmarks stay available.
- **Save in tab** retains up to 50 named filter sets until forgotten or reloaded. Saving under the same name replaces it. **Export query** stores the filter values and UTC boundaries in a version 1 JSON file. Review sensitive values before sharing. **Import query** accepts up to 64 KiB, validates the fields and waits for you to run it. Source selection, parser mappings and clock settings are separate.

## Order entire files by time

After indexing, choose **Timeline → Order entire files** to start with all sources and empty filters. Alternatively select **UTC across files** in **Search & analyze** to order a filtered result. Run the analysis. The final list uses original UTC down to nanoseconds with ties broken by source order and original row. Unresolved records follow the timed records in source order. A UTC range excludes them. Review date and zone choices in Timeline first. Clock corrections, inferred ranges, drift detection and transitive tracing stay in the interactive windows.

Up to 262,144 matches can be ordered in memory. For more, check **Allow temporary disk index** before running. The estimate assumes every row matches. Larger queries write 32 bytes per match plus browser overhead to a temporary IndexedDB database associated with this origin. This includes timestamps, source numbers, row numbers, byte offsets and lengths. These positions can be sensitive. No original messages, file names or filter values are stored. File order never requires this index. If permission is off, storage creation or writing fails, or more than 1,024 runs are needed, the scan retains its analysis and shows a file-order warning.

The worker sorts runs of 262,144 positions, waits for writes between chunks and keeps one lower bound for each block of 512 positions. A jump loads the blocks that can intersect the requested ranks and reads short previews from the source files. The directory grows with the number of blocks, up to 524,288 blocks. There is no second full-size merge file. Keep the original files available while browsing.

Closing results, changing filters or cancelling requests deletion. If the tab or browser stops unexpectedly, reopen the same app in the same browser profile and use **Clear temporary indexes**. This requests removal of Log Meridian time indexes on that origin. Open indexes can block deletion until other tabs close. Browser storage restrictions can prevent cleanup. In that case use the browser's site storage controls.

## Read the analysis

**Analysis** summarizes only matching records. Start times are inclusive and end times exclusive. Times use the original normalized UTC values to millisecond precision, using the Timeline date order, timezone and repeated-hour choices. Clock adjustments are excluded. An optional UTC split assigns earlier events to Before and all remaining timed records to After. Without a range, unplaced events count toward All only.

- Frequency bars start at one second and double in width as needed to fit at most 96 UTC buckets. Select a bar for its count. A spike is at least three times the median occupied bucket, with five or more occupied buckets.
- Error counts use the first Severity value, recognizing error, err, fatal, critical, severe and panic. If severity is unavailable, a text heuristic looks for whole words such as error or fatal and can give false positives.
- Latency uses the first Duration value. Values can carry ns, us, µs, ms or s. Unitless numbers normally mean milliseconds. Field suffixes `_ns`, `_us` and `_seconds` override that default. Nearest-rank percentiles use exact frequencies while a period contains at most 16,384 distinct durations. Beyond that the report marks the estimate and uses a deterministic reservoir of 16,384 observations maintained from the first value.
- Error clusters and singleton patterns use the first 512 characters of Message or record text. They normalize common leading dates, numbers, long hexadecimal identifiers and whitespace, then group by the first 180 characters. Treat unusual patterns as leads. Different events can share a signature.
- Duplicates require identical decoded record text across the selected sources, excluding the final line ending. Each group table tracks up to 2,048 distinct keys. Duplicate keys also share a budget of 1,048,576 UTF-16 code units. Existing groups continue counting after a limit, with a partial-coverage warning. The report lists up to 20 examples per section.
- **Export JSON** defaults to aggregate-only reporting. It omits filter values, source names, message samples and example locations. Counts, UTC buckets, numeric source identifiers and timing statistics remain. Turning off redaction adds filters, file names and grouped examples, which may contain private data.

## Reconstruct a transaction

Select a record in the viewer, then open **Timeline → Trace selected**. Try the initial checkout timeout. Its transaction ID matches the payment reference in the CSV. The payment also carries an activity ID that leads to the JSON ledger. Map the ledger's `operation` to **Correlation ID** in Parser to include its timeout. Choose **Unplaced** for events without confirmed UTC times. Select any result to inspect the original and press B to bookmark it.

- **Verified ID** means the same case-sensitive parsed value under the same transaction, request or correlation role. An alias or explicit mapping assigns each role. Equality alone cannot establish causation or guarantee that IDs are unique across systems.
- **Inferred** includes paths through intermediate identifiers. The explanation shows the parent source and row, field names, mapping origins and value. The first breadth-first path wins. Exploration stops after four ID edges. Keys occurring over 100 times in a window are treated as weak evidence and stop expansion. Conflicting transaction IDs on the seed or adjacent records block links.
- Session IDs and manually mapped **Shared value** fields supply context only. Use this role on both sides of a vendor-specific join. **Nearby ± ms** adds candidates from other sources around the selected instant. Zero disables proximity. The clock adjustment switch affects proximity. Neither context nor proximity expands a trace further.
- **Include inferred** controls the window view. The span runs from the earliest to latest visible timed event in the trace before filtering by source. It need not equal transaction latency. Review the individual observations before drawing conclusions.

For a single-key lookup after indexing, select one key under **Link by** and choose **Scan files for key** to search beyond the displayed windows. This separate pass checks field equality across parsed files. It does not follow additional IDs, apply proximity or suppress conflicts with other keys. It stops at 10,000 matching records. Cancel between reads or choose **End trace** to return to the windows. Select a distant result to start another investigation there.

The worker reads up to 4 MiB at a time with a bounded overlap and reuses logical record framing. A byte prefilter skips impossible candidates when safe. Matching requires parsed evidence, so message substrings alone cannot join records. Raw mode, clipped or flagged records, empty and placeholder values and conflicting repeated text fields cannot supply keys. Each row retains at most eight eligible fields of up to 160 UTF-16 code units each. Values compare as text, so numeric 42 can match the string 42. The scan skip count covers encountered oversize records and rejected candidates, not all malformed records.

### Trace all files

1. Select an event with a mapped identifier and open **Timeline → Trace selected**. The first view uses the loaded windows. Once all sources finish indexing, choose **Trace all files**. Leave **Link by** at **All identifiers**, or select one field to constrain the first link. A source that was unavailable when the timeline opened requires reopening the timeline.
2. Follow the progress for each pass. The worker searches all parsed sources for the current identifiers together. It revisits earlier files when a later event supplies another identifier. An exact first match can lead to an inferred second link, such as a transaction ID in checkout connecting to a request ID in payments and then to the same request in a ledger. The worker can make up to four passes. Cancel to discard the in-progress trace and keep the window view.
3. Read the evidence under each event. It includes the matching role, value, field names, alias or manual mapping, parent file and original row. A transaction ID established on a path remains a constraint through records lacking that field. **Include inferred** changes visibility. Clock adjustments change ordering. **Nearby** applies only to windows. Session and shared values on the starting record can supply context but cannot extend a path.
4. Expand **Coverage by source** to check pass counts, exclusions, skipped visits and linked rows before display filters. Select an event to open its original row, including an **Unplaced** event. **End trace** restores the timeline windows.

**Coverage limits.** An identifier on more than 100 distinct records is weak evidence. Its matches are inferred and stop there. Headers are excluded. The coverage summary identifies raw or unavailable sources. The trace retains at most 10,000 distinct candidates including the starting row and conflicting candidates. If another candidate is found, the scan stops and reports partial coverage. A match from the interrupted pass is inferred and cannot recruit further records. A four-link warning means another identifier was present at that boundary. A skip counts an encountered oversized, framing-damaged or flagged candidate visit, so a record can count more than once. A zero skip count does not certify every source record.

**How the viewer skips work.** On line-based sources of at least 8 MiB, the existing block summaries can rule out regions that cannot contain any requested identifier. Both exact key scans and whole-file traces check the parsed field role and complete value on surviving candidates. A message containing the same characters does not establish a link. Progress includes regions ruled out by the summaries.

On **Mixed lines**, the shortcut applies to at most eight distinct simple ASCII IDs per pass using built-in mappings. The viewer keeps blocks where JSON Unicode escapes, XML numeric references, comments, processing instructions, CDATA or nested markup could hide the value. Short, numeric or non-ASCII IDs, custom mixed mappings and grouped records can require a full read. An older saved mixed index still opens. Rebuild it once to enable skipping on mixed logs.

The filter budget stays at 16 MiB per source plus bounded metadata. A fresh mixed index adds one flag per eligible block, up to 4,096 blocks. Oversized rows and any tail beyond the directory stay in the scan. The viewer stores no list of transaction values in the index.

## Compare source clocks

Open **Timeline**. Each lane shows a source, its covered row range, and counts of events without a reliable instant. Select a source name to edit settings. **Selected row** jumps to the current record in either list. Select an event to return to its original row, then press B to bookmark it.

1. Review the timestamp field. Auto uses one explicit Timestamp mapping or a unique suggestion scoring at least 50. Multiple candidates require a choice. Choose both date and time columns for split records. Use Parser to map fields outside the opening sample.
2. Check **Unplaced**. Ambiguous day/month dates show both interpretations. Select day first or month first only when the convention is known. Year-first dates remain year-first. A date without a time stays unplaced. Ten and thirteen digit Unix values suggest seconds and milliseconds respectively. Override the units for other lengths.
3. Supply an IANA name such as `Australia/Sydney`, UTC or a numeric offset such as `+05:30` for zone-less times. Explicit offsets and named zones in a timestamp take precedence. Repeated hours require an earlier or later choice unless the record includes a resolving offset. Skipped local times stay unplaced. Zone rules come from the browser through the bundled Temporal polyfill. Calendar timestamps support up to nine fractional digits.
4. Compare a shared event in two sources. Enter a signed whole-millisecond adjustment for one source, then toggle **Apply clock adjustments** to compare order. The adjusted entry also shows its original UTC and recorded value. A constant correction cannot model changing drift. Source settings last until a parser is applied, the source is closed or the tab is reloaded. They are separate from version 1 parser exports.
5. Try the examples with UTC for checkout and day-first UTC for payments. Compare `AC-991` across payments and ledger. A two-millisecond difference alone cannot distinguish clock skew from processing delay.

Bars show 24 equal time intervals on a common UTC axis, scaled to the busiest interval in each lane. Select a bar to browse that source starting at the interval. Equal instants retain source and record order. Missing times between two nondecreasing observed neighbors can show a conditional inferred range. They stay outside the sorted list. Raw mode, clipped records and parser warnings keep their evidence without assigning an instant.

The worker reads windows on demand from the existing sparse index. The timeline starts in the window containing each source's selected row, up to 1,000 rows per source and 10,000 total. Source arrows move by a window. Enter an exact start row in source settings or use **Refresh** after indexing advances. Sorting and missing-time ranges cover only these windows. Unseen rows can precede, follow or fall between displayed events. Recognized headers and XML wrappers are excluded.

## Detect clock differences

Open **Timeline → Compare clocks**, select a reference and comparison source, then choose an identifier role. The comparison uses the source windows independently of the trace and ignores manual clock adjustments. Only distinct one-to-one key matches with usable UTC timestamps and no conflicting transaction IDs qualify. Click either side of an observation to check the original event.

The median difference is comparison time minus reference time. Positive values indicate a later reading. At least five distinct reference times over at least 60 seconds are needed for a drift estimate. The Theil–Sen estimate uses pairwise slopes from up to 96 evenly spaced observations in chronological order. Residuals are measured against a median intercept using all pairs. A possible drift requires at least 1 ms of fitted change and at least six times the median absolute residual. A rising offset produces positive parts per million (ppm).

Treat this as an investigation aid. Reused IDs outside the window, clock steps, coarse timestamps, changing queue delays and different stages of a transaction can mislead the estimate. Check shared events and repeat on another interval. No clocks or source data are changed.

## Prepare an investigation report

1. Bookmark records across logs with **B**. Use **N** to attach notes. To try it with the example files, open the viewer and press **R**.
2. Choose **Report** beside **Bookmarks** or press **R**. Check the records to include, then choose **Build preview**. Bookmarks are selected initially. You can also include the current record without bookmarking it. Finish indexing each source first. If a bookmark appears as a byte link after regrouping, open it to locate its record.
3. Add an optional title and investigator summary. The report lists evidence in source and record order. Describe your interpretation separately from observed events. Record numbers start at one. Byte positions start at zero. Grouped records include their physical line range.
4. Review the time evidence. **Original UTC** comes from the timeline parser. **Adjusted UTC** appears only when a configured correction is enabled and the timestamp resolves. For ambiguous or missing timestamps the report shows **Unresolved**. Enable **Recorded times and clock details** for the original value, field selection, clock settings and parser explanation.
5. Choose which values to disclose. Filenames, notes, clock details and log excerpts start off. UTC times, corrections and positions start on. Each excerpt starts at the beginning of the record and is limited to 2,048 UTF-16 code units. Longer previews are marked as truncated.
6. In **Mask exact text**, enter up to 20 case-sensitive literal values, one per line, each up to 128 characters. Check the redaction preview, including the title and summary. Review the actual fields you intend to share. Text in an included excerpt or note can repeat data you excluded elsewhere.
7. Switch between **HTML** and **Markdown** and download the displayed format. The HTML file opens independently offline and can be printed. Markdown displays imported data as indented code. Changing which records are selected clears the old preview and requires a rebuild. Closing the dialog discards the report draft.

A report is a readable extract. To reopen an investigation with its original files and settings, use a workspace. For aggregate statistics, use the JSON export in **Search & analyze**.

## Save and restore an investigation

1. Open your own logs. Adjust parsers, mappings and source clocks as needed. Press **B** to bookmark a record or **N** to add a note. Saving a note also adds a bookmark. **Remove note** keeps the bookmark. Removing an annotated bookmark asks for confirmation.
2. Once indexing finishes, choose **Workspace → Save current** and name the investigation. Filenames are off by default. Notes are on by default. Review both before choosing **Download JSON** or **Save in browser**. Save again to capture later changes. There is no autosave.
3. To resume, use **Workspace → Restore → Open workspace JSON** or **Show browser saves → Review**. Review the source list. Choose **Link all logs** in any order, or **Link** each source separately if samples are ambiguous. You can leave the notes out when restoring.
4. Choose **Restore workspace**. The viewer verifies and reuses any selected local indexes or rebuilds them, checks record counts and resolves bookmark byte offsets before replacing the open session. Cancelling or failing verification leaves the original session in place. During this step the previous index can coexist with the new one. Close unneeded sources first if memory is tight.

The snapshot keeps the active source, each source's selection and scroll position, applied parser profile, field mappings, clock choices and corrections, the clock adjustment toggle, and up to 500 bookmark positions across 32 sources. Each note can contain up to 2,000 characters. The version 1 JSON limit is 8 MiB. Viewport size can affect the restored scroll position. After a grouping change, a bookmark may appear as a byte position until opened or restored.

Snapshots are **unencrypted**. They exclude log bodies, handles, indexes, results and search history. Names, notes, profile settings, sizes, positions and sample digests may still reveal sensitive details. Ordinary linking samples selected ranges, so changes elsewhere can go undetected. The default index verification also checks every byte. Keep original files unchanged and use trusted snapshots. See [security and local data](../SECURITY.md).

Browser saves depend on browser profile, storage policy and origin. Moving the HTML file, clearing site data or ending private browsing can make them unavailable. Keep a JSON download for portability. Use **Show browser saves → Delete** or **Delete all browser saves** to remove local snapshots. This leaves downloaded files and open logs alone.

## Browser libraries

**Save in tab** is temporary. Use a browser library to reuse settings after a reload. Opening a library accesses IndexedDB. Only an explicit save or confirmed import stores settings. The two libraries are independent of workspaces and temporary indexes.

1. In **Search & analyze**, configure the filters and UTC range and choose **Query library**. For parser settings, open **Parser & field mapping**, set the format and mappings and choose **Profile library**.
2. Enter a name and choose **Save in browser**. Confirm before replacing a matching name. Each browser library holds up to 50 queries or 32 profiles. Tab entries are separate. To persist an existing tab entry, select it in its editor first.
3. After reopening, choose **Load** in the corresponding library. Check filters and the selected source before running a query. Check the parser preview before choosing **Apply to source**. Loading alone never starts a scan or reindexes a file.
4. Use **Export library** for one collection and **Import library** to merge a backup of that kind. Review the counts and matching names before confirming. A cancelled or invalid import leaves all entries intact. If another tab changes a library, reopen it before retrying. Existing single-item JSON files still use **Import query** or the parser's **Import JSON** control.
5. Use **Delete** for one entry or **Clear library** for the whole collection. You can also manage either library under **Workspace → Restore → Browser libraries** without opening the original logs. Removal leaves the current editor, tab saves, workspaces, other library and downloads intact.

Version 1 library JSON contains `version`, `kind` (`queries` or `profiles`) and an `entries` array of name/value pairs. Each import is limited to 4 MiB. Unknown versions, invalid settings, duplicate names within a file and batches exceeding the combined limit are rejected. Profile entries retain their own version check. Regex and numeric predicates are checked at execution by the query worker.

**Privacy.** Browser saves and exported JSON are unencrypted. Queries retain filter values, match options and UTC boundaries. Profiles retain parser settings, literal prefixes and explicit mappings. Neither library copies source files, results, notes, file handles or indexes. Settings themselves can contain sensitive data. Use a trusted device, check exports before sharing and keep backups if browser data may be cleared. If IndexedDB is unavailable, use tab saves and individual JSON files.

## Reuse local indexes

1. Finish indexing your own logs. Choose **Workspace → Save current**, enter a name and check **Save reusable indexes in this browser**. This checkbox starts off each time the dialog opens. Choose **Save in browser**. By default an additional read of each source records a fingerprint of the entire file. You can cancel while it runs. The final storage transaction replaces the snapshot and indexes together.
2. After reloading the viewer, choose **Workspace → Restore → Show browser saves**. Choose **Review** for a workspace marked **Saved with indexes**. Review the stored size, link the original files and leave **Verify and reuse saved indexes** checked. Restore verifies the original bytes in bounded chunks. It recreates sampled field information and any changing IIS column layouts from the files.
3. Check how many indexes were reused. Missing, incompatible or corrupt cache entries trigger ordinary indexing for those sources. If a valid cache shows different file content, the viewer stops before replacing the open session. Use the original file. To deliberately rebuild all sources with the usual sample, row-count and bookmark checks, uncheck reuse.

**Fast checks for immutable logs only** is a separate opt-in at save time. It checks modification time and up to 64 evenly spaced 64 KiB windows, including both ends. Files up to 4 MiB are sampled in full. The viewer also checks bookmark samples and reads saved IIS header locations to reconstruct column names. When reviewing a fast save, explicitly check **Verify and reuse saved indexes** to use it. The default for this kind of save is to rebuild. A different modification time blocks fast reuse even if a copy is identical.

Fast checks can miss edits between samples with a preserved timestamp. Stale positions or search filters could then produce incorrect results. Choose full verification for evidence that could change. To switch a fast session to full verification, restore without reuse before saving again.

**Storage and cleanup.** Reusable indexes live in IndexedDB with the browser save. Downloaded JSON is still version 1 and contains no indexes. Block summaries can disclose information about the original content. Check [security and local data](../SECURITY.md) before enabling storage. On a quota error, clear unneeded indexes or save without them. Local saves may be evicted by the browser.

Use **Show browser saves → Clear indexes** on one save, or **Clear all saved indexes**. Both leave the workspace snapshots, open logs and downloaded files intact. Deleting a browser workspace also removes its indexes. Replacing a workspace with the option off removes its old indexes after confirmation. Temporary UTC sorting indexes have separate controls.

## Browser and hardware support

| Environment | Verification |
| --- | --- |
| Windows 10.0.26300, Chrome 159.0.8154.113 | Offline workflow, guided case, profile import, search, scratch cleanup and 10 GiB benchmark |
| Same Windows host, Edge 159.0.4402.78 | Offline workflow, guided case, profile import, search and scratch cleanup |
| Other browsers, operating systems and mobile devices | Unverified. Narrow layouts were exercised in desktop browsers |

The test machine used an Intel Core i7-11800H and 15.75 GiB RAM. Minimum requirements have yet to be established. The browser must allow local files, Blob workers and modern JavaScript including BigInt. Large UTC indexes also need sufficient IndexedDB quota. Keep the source files accessible and unchanged during an investigation. The single-file viewer uses session memory by default. See [security and local data](../SECURITY.md) before handling confidential records.

## Known limitations

- The 10 GiB tests cover specific synthetic fixtures. Actual storage speed, record length, browser quotas, timestamp formats and query selectivity affect performance. Exhaustive analysis can take minutes.
- Use UTF-8 with LF or CRLF. Mixed lines classifies one physical line at a time. Choose the dedicated parser for a multiline source. Custom web templates, unknown XML containers and ambiguous text may require manual selection.
- Structured analysis skips damaged framing and records over 16 KiB. The viewer retains raw previews. Literal search can locate text beyond the preview.
- Interactive tracing and clock comparisons start with bounded windows. Whole-file tracing follows at most four identifier links and retains up to 10,000 candidates. Duplicate and pattern counts can be partial. Check the warnings before drawing conclusions.
- Workspace snapshots include the profiles applied to sources. Query and profile libraries have separate storage and exports. Aggregate analysis exports JSON. Selected evidence exports HTML or Markdown. The optional temporary index uses IndexedDB. OPFS acceleration is unavailable.
