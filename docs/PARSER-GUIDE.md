# Author a parser profile

A profile tells Log Meridian where records end, which fields to extract and how to interpret their names. Use one profile per source. Clock settings remain separate because two applications can use the same layout in different time zones.

## Try the gateway example

1. Open **Log-Meridian.html**, select **Try investigation** and choose a Gateway event. Select **Inspect in viewer** to load the three fictional files.
2. In **gateway.csv**, open **Parser → Import JSON** and select [gateway.meridian.json](gateway.meridian.json). Review the sample, delimiter, header and mappings before choosing **Apply to source**. Import alone does not change a live source.
3. Select record 7. **Fields** should show `TX-88492` as Transaction ID and `AC-991` as Correlation ID. In **Search & analyze**, try `@Transaction ID` equals `TX-88492` with only the gateway selected. Expect two matches.
4. Applying a profile clears that source's clock choices. In **Timeline** select the gateway lane, choose `event_time`, **Day first** and **UTC**. Inspect the original and normalized times. A known vendor convention is required for ambiguous dates.
5. Choose **Save in tab** for temporary reuse, **Profile library → Save in browser** for local persistence or **Export JSON** for one portable profile. Use **Export library** inside the [profile library](USER-GUIDE.md#browser-libraries) to back up all browser profiles. Review names and prefixes before sharing.

## Choose record boundaries

| Format value | Use for | How records end |
| --- | --- | --- |
| `raw` | Inspecting unfamiliar files | One physical line, without field extraction |
| `text` | Messages and key=value pairs | One physical line |
| `jsonl` | One JSON value per line | LF or CRLF |
| `json` | Multiline JSON | Balanced object or array outside strings. A top-level array is one record |
| `delimited` | CSV, TSV and vendor tables | Line ending outside a quoted field. Doubled quotes escape a quote |
| `trace` | Stack traces and indented continuations | Next line outside the recognized continuation rules |
| `prefix` | Custom multiline messages | Next line starting with the literal prefix. A preamble remains visible |
| `xml` | XML events, including multiline and adjacent elements | End of an element outside a recognized document wrapper |
| `iis` | IIS W3C extended logs with #Fields directives | One physical line |
| `apache` | Common or combined access and Apache error logs | One physical line |
| `nginx` | Common or combined access and Nginx error logs | One physical line |
| `access` | Common or combined access where the server is unknown | One physical line |
| `syslog` | Traditional and RFC 5424 version 1 messages | One physical line |
| `mixed` | Interleaved single-line formats | One physical line, classified individually |

A source uses one framing policy. Use **Preview settings** to check boundaries against the raw records. Check later rows as well as the opening sample. A framing change rebuilds that source's index and can change row numbers.

## Check a dedicated parser

- **XML** extracts attributes with an `@` prefix, nested element paths and named `Data` values. For example, `<event host="db"><requestId>A&amp;B</requestId></event>` yields `@host` and `requestId`. Search the field for `A&B` or use Find for the original spelling. Repeated elements keep separate values. Comments, CDATA and quoted attributes do not split a record. The scanner treats outer `logs`, `events`, `entries`, `records`, `root`, `eventset` and `logentries` tags as wrappers, including prefixed names. Unknown containers stay grouped. This is record extraction without schema or document validation. DTDs and custom entities are disabled.
- **IIS W3C** reads the latest `#Fields:` line before each record, preserving the source column names. A dash represents a missing value. Date and time produce a UTC `timestamp` alongside the originals. `sc-status` maps to Status and `time-taken` to Duration in milliseconds. Headers support 62 distinct columns and up to 4,096 characters. Invalid layouts clear the mapping. After 1,024 layout changes, subsequent rows have no trusted layout. Review warnings in Raw and Fields.
- **Apache and Nginx** share common and combined access syntax. Check `client`, `method`, `uri`, `status`, `bytes`, `referer` and `userAgent`. The filename can suggest the server. Error records use separate signatures and supply process and context fields when present. Configure a source zone for local error times. Custom server log templates can require Text or Delimited.
- **Syslog** exposes priority, numeric facility, severity, host, application and message when available. RFC 5424 structured data uses paths such as `sd.trace@123.requestId`. A traditional timestamp such as `Oct 11 22:14:15` stays unplaced because it lacks a year.
- **Mixed lines** exposes `logFormat` as a reserved field. Try `logFormat` equals `syslog` in Search & analyze. Shared web access rows use `access`. Other values include `xml`, `iis`, `apache`, `nginx`, `jsonl`, `delimited` and `text`. Set the delimiter and select Header only when the first physical row contains column names. Mixed IIS rows need a matching layout and a recognizable date, time or status. Unrecognized lines fall back to text. Auto time selection looks for a unique timestamp on each record and prefers the combined IIS timestamp. An explicit field mapping applies across the source.

Detection checks up to 32 opening lines. If a format switch occurs later, select Mixed lines manually. For multiline XML, JSON, stacks or quoted CSV, choose the corresponding dedicated mode. Recognized wrappers, directives and column headers remain available to Find and are excluded from event analysis.

## Version 1 contract

The [JSON Schema](parser-profile-v1.schema.json) is an editor and tooling reference. The application validates locally and never downloads the schema. All seven properties are required. Keep unused values, such as an empty prefix for CSV. Extra properties and unknown versions are rejected. Configure the schema in your editor outside the profile.

| Property | Accepted value |
| --- | --- |
| `version` | Number 1 |
| `name` | Nonblank, no ASCII control characters, at most 80 UTF-16 units |
| `format` | One of the 14 values above |
| `delimiter` | One printable ASCII character except double quote, or tab written as `\t` in a JSON string |
| `header` | Boolean. A header is visible but excluded from event queries |
| `prefix` | Literal, case-sensitive text with no line breaks. Up to 192 UTF-8 bytes and nonempty in prefix mode |
| `mappings` | Object of up to 128 exact field names and role strings from the schema. Each name is 1–256 UTF-16 units. Reserved names `constructor`, `prototype` and `__proto__` are rejected |

The import file and compact serialized profile must each fit in 64 KiB. The runtime also checks UTF-8 byte and UTF-16 unit limits that JSON Schema character counts cannot exactly express.

Nested fields use paths such as `context.requestId` and `items[0].id`. Copy the exact displayed path, including escapes for literal dots or brackets. For late fields, select a row containing the field and reopen **Parser**. A manual choice overrides discovery. **Ignore** hides an extracted field from Fields and semantic assignment. It does not erase raw content or prevent an exact field-name search.

For cross-source joins, map equivalent identifiers to the same role. In the sample, `activity` and `operation` are Correlation IDs. Avoid mapping a username to Transaction ID. Inspect a known positive pair and an unrelated record before trusting a trace.

Discovery checks at most 128 opening records within 64 KiB. Parsed previews are limited to 16 KiB, 64 fields and 12 nesting levels. Review diagnostics and use raw literal search for oversized records. Treat a confidence score as a heuristic. No profile contains executable code.
