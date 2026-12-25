# Write a parser profile

A profile tells Log Meridian how to group lines into records and which fields represent timestamps, messages and identifiers. Set time zones and date order separately in **Timeline**.

## Try the gateway example

1. Open [Log-Meridian.html](../Log-Meridian.html), select **Try investigation**, choose a Gateway event and select **Inspect in viewer**.
2. Select **gateway.csv**. Open **Parser → Import JSON** and choose [gateway.meridian.json](gateway.meridian.json). Review the columns and mappings, then choose **Apply to source**.
3. Open record 7. In **Fields**, check that `payment_ref` is **Transaction ID** (`TX-88492`) and `activity` is **Correlation ID** (`AC-991`).
4. In **Search & analyze**, select only **gateway.csv**. Set `@Transaction ID` to **equals** and enter `TX-88492`. Expect **two matches**.
5. Applying a profile resets that source’s clock settings. In **Timeline**, select the gateway lane and choose `event_time`, **Day first** and **UTC**. For your own logs, confirm the source’s date convention first.

## Write your own profile

Copy this example into a UTF-8 JSON file or edit it in **Parser**. Rename it, choose a format and replace the keys in `mappings` with your field names.

```json
{
  "version": 1,
  "name": "Gateway CSV",
  "format": "delimited",
  "delimiter": ",",
  "header": true,
  "prefix": "",
  "mappings": {
    "event_time": "Timestamp",
    "priority": "Severity",
    "payment_ref": "Transaction ID",
    "activity": "Correlation ID",
    "request_id": "Request ID",
    "description": "Message"
  }
}
```

## Version 1 contract

Keep all seven properties and stay within 64 KiB. Set the [JSON Schema](parser-profile-v1.schema.json) in your editor. Extra properties such as `$schema` will fail import.

| Property | What to write |
| --- | --- |
| `version` | The number `1`. |
| `name` | A short, nonblank name without control characters. See [length limits](IMPLEMENTATION.md#profile-validation). |
| `format` | One of the [format values below](#choose-record-boundaries). |
| `delimiter` | One printable ASCII character except a double quote. Use `"\t"` for tabs or `","` when unused. |
| `header` | `true` if the first row names the columns, otherwise `false`. Headers remain visible but are excluded from event queries. |
| `prefix` | For `prefix` mode, enter the exact text that starts each record, such as `"START "`. It is case-sensitive and must fit on one line within 192 UTF-8 bytes. Otherwise use `""`. |
| `mappings` | Up to 128 field names paired with roles. Use `{}` to start with automatic suggestions. |

## Choose record boundaries

| `format` | Choose it for |
| --- | --- |
| `raw` | One line at a time without extracting fields |
| `text` | Single-line messages and `key=value` pairs |
| `jsonl` / `json` | One JSON value per line / multiline documents. A top-level array is one record. |
| `delimited` | CSV, TSV or custom tables, including quoted multiline cells |
| `trace` | Stack traces and indented continuations |
| `prefix` | Multiline records that start with the same literal text |
| `xml` | XML events, including adjacent and multiline elements |
| `iis` | IIS W3C logs with `#Fields:` directives |
| `apache` / `nginx` | Access and error logs from the specified server |
| `access` | Common or combined access logs from an unknown server |
| `syslog` | Traditional or RFC 5424 version 1 messages |
| `mixed` | Interleaved single-line formats, even if only one appears in the opening sample |

## Map fields to roles

Copy exact names from **Fields**, including paths such as `context.requestId` and `items[0].id`. Preserve escapes for literal dots or brackets. If a field appears only later, select a record containing it and reopen **Parser**.

Use the exact role spelling below. An explicit mapping overrides the viewer’s suggestion.

| Purpose | Roles |
| --- | --- |
| Read events | `Timestamp`, `Severity`, `Message`, `Duration`, `Status` |
| Follow identifiers | `Transaction ID`, `Request ID`, `Correlation ID` |
| Add context | `User`, `Session ID`, `Application`, `Host`, `Shared value` |
| Hide a field from **Fields** and automatic role assignment | `Ignore` |

For a trace, give equivalent identifiers the same role across sources. For example, map both the gateway’s `activity` and the ledger’s `operation` to `Correlation ID`. A username belongs under `User` because one person can have many transactions.

**Ignore** leaves the raw content and exact field-name searches available. It provides no redaction.

## Check a dedicated parser

- **XML** — Map attributes such as `@host` and nested fields by their displayed paths. For `<requestId>A&amp;B</requestId>`, search the field for `A&B` or use **Find** for the original spelling.
- **IIS W3C** — Check rows after each `#Fields:` change. Look for the combined UTC `timestamp`, `sc-status` as Status and `time-taken` as Duration in milliseconds.
- **Apache and Nginx** — Check `client`, `method`, `uri`, `status`, `bytes`, `referer` and `userAgent`. Set the source zone for local error times. Try Text or Delimited for custom layouts.
- **Syslog** — Look for paths such as `sd.trace@123.requestId`. A timestamp like `Oct 11 22:14:15` stays unplaced because it lacks a year.
- **Mixed lines** — Filter on `logFormat` equals `syslog` or `access` to check one format. Set the delimiter for tabular rows. Explicit mappings apply across the whole file.

## Test and save

1. If you edited a file, load it with **Parser → Import JSON**. Choose **Preview settings** and review the suggestions under **Field evidence**. Importing a profile leaves the source unchanged until you choose **Apply to source**.
2. After applying, wait for indexing. Compare **Raw** with **Fields** on early and later records. Check boundaries and warnings. Changing record boundaries can change row numbers. Test one known match and one unrelated record. Use **Find** for oversized records.
3. Choose **Save in tab** for temporary reuse, **Profile library → Save in browser** for later sessions or **Export JSON** for one portable profile. Review names, field paths and prefixes before sharing.

See [browser libraries](USER-GUIDE.md#browser-libraries) for collection backups and [profile validation](IMPLEMENTATION.md#profile-validation) for exact limits and parser behavior.
