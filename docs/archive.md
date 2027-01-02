# Archive operations

## Curating problems

### Import CMS ZIPs

Open **Administration → Problems → New → Import ZIPs** (Удирдлага → Бодлогууд → Шинэ → ZIP сонгох). Select one unopened ZIP per problem, up to eight in one selection. Each becomes a private draft. The ID comes from the matching map entry or ZIP filename without its extension. For a custom ID, enter it in a new form before choosing one ZIP. If an ID already exists, a new batch stops without overwriting any problems.

| Files in the ZIP | Result |
| --- | --- |
| `s1_01.in`, `s1_01.out`, `s1_02.in`, `s1_02.out` | Two tests in S1 |
| `s2_01.in`, `s2_01.out` | One test in S2 |
| Plain pairs such as `01.in`, `01.out` throughout | One S1 group |

Keep all pairs at the root or under `tests/`. Use a consistent naming scheme throughout each ZIP. The importer orders groups numerically and defaults to ALL scoring. The upload limit is 32 MiB combined and 48 MiB expanded across the batch. Limits for each ZIP are listed below.

For exact weights, set `CMS_MAPPING_FILE` to the local path of `Teacher/mapping.json` in `backend/.env` and restart the server. Alternatively select a copy named `mapping.json` alongside the ZIPs. Each entry in the JSON array contains `code`, `title`, `seconds`, `cases`, the ZIP's `sha256`, and `groups`. Each group contains `num`, `points`, optional `constraints` and `tests` (the stems without extensions). MOJ verifies file digests and group membership. Keep this map and all tests outside version control.

Without a matching map, MOJ distributes the total as evenly as possible across groups, with extra points going to the earliest groups. Review or edit the scores. Complete the statement before publishing. For an existing problem, **Replace from ZIP** replaces all subtasks and tests after confirmation. It preserves other saved fields. When the same group names and order are reused without a mapping, current weights, rules and dependencies are kept. Save any other changes separately.

### Edit and publish

1. Verify the source, publication permission and attribution. Keep a record of authorization. Omit restricted files and personal information. The demo JSON in `archive/` illustrates the public statement fields.
2. Select the imported draft, or open Administration → Problems → New for manual entry. Choose a stable ID using letters, digits, underscores and hyphens. Review points, time in milliseconds and memory in MB. New problems and ZIP imports default to 1024 MB. Each problem can use a whole number from 8 to 1024 MB. Replacing tests keeps the saved limit.
3. Paste the entire problem into **Бодлогын нөхцөл** (Statement) or import a UTF-8 text or Markdown file up to 1 MiB. Plain text works with no required sections. An optional first line such as `# Хоёр тооны нийлбэр` sets the name in the archive. Without it, MOJ keeps the existing name or uses the problem ID. The editor combines older sections into one document. Use **+ English** to add a translation in the same editor. The [Mongolian](../frontend/public/statement.mn.md) and [English](../frontend/public/statement.en.md) templates are optional. Preview inline `$x$` or block `$$x$$` math. Raw HTML and external images are disabled. Optional samples and the editorial are in a separate collapsible section. Keep hidden tests out of the statement.
4. Review the imported subtasks or add them manually in dependency order and save. For a simple 100-point problem, use one subtask worth 100 with the ALL rule. Every dependency must be an earlier subtask. Unique names and point totals are validated. Leave the list empty for an archive-only problem. The judge accepts submissions only when every group has tests.
5. For individual corrections, select an input and output file together inside a subtask to add or replace one pair. A ZIP chosen inside that subtask **replaces only that group's tests**. Uploads take effect immediately. Test names are private. Administrators see counts. The API provides no test export.
6. Verify test counts, limits, checker, sample answers and rights. Select **Publish** and **Save problem**. This publishes to the connected database. A local upload stays on the local server. The static Pages archive is built separately. Check with trusted solutions through the configured provider. Editing tests or changing scoring does not rewrite old results. Rejudge every affected submission if results must be recomputed. Changes to a problem are blocked while jobs for it are outstanding.

Use UTF-8 text without NUL bytes and matching case-sensitive names. The ZIP can use a flat root or one `tests/` directory.

```text
tests/
  01.in
  01.out
  02.in
  02.out
```

Each stem is 1–80 ASCII letters, numbers, underscores or hyphens. The importer reads in memory without extracting to disk. It rejects traversal, extra folders, symlinks, encrypted entries, duplicate or unpaired files, invalid UTF-8, CRC failures and oversize data. Per-file uploads are limited to 8 MiB. ZIP expansion is capped at 16 MiB and 500 pairs per ZIP. `MAX_TEST_BYTES` also applies to each input and output.

## Scoring

- **ALL** awards the group's points only for a full pass. **PER_TEST** divides its points equally. Each required group must pass completely, including transitive prerequisites. Scores are rounded to six decimals per group. A failed prerequisite awards zero to dependent groups.
- **Binary** gives zero for any failed test. Compilation and provider errors never earn points. Partial credit produces PARTIAL. An ordinary failed run with zero points uses the first failed test in group and filename order.
- **EXACT** compares decoded strings including newlines. **TOKENS** ignores differences in whitespace. **FLOAT** compares decimal tokens with absolute or relative tolerance using `abs(actual − expected) ≤ tolerance × max(1, abs(expected))`. Non-numeric labels must match. The checker registry accepts trusted implementations only. A future executable checker requires its own isolated service.
- **IOI** sums each participant's highest score on each problem. **ICPC** counts only full solves, then minimizes total minutes to first solves plus 20 minutes per earlier wrong attempt. CE, IE, pending jobs and custom runs do not count as attempts for this penalty. Handles break remaining display ties.

## Contests

Create or select a contest in Administration. Enter its academic year (e.g. 2025-2026), round, location, grade, format, source, start and end. Use the seven round choices to classify the archive. Select existing problems in the desired order. A linked upcoming contest hides its problems across the archive until it starts. Use a distinct ID for a problem reused in a future sealed event. Editorials are suppressed until all linked contests end.

The form uses Ulaanbaatar local time (UTC+8). API timestamps are ISO UTC. Live registration closes at the earlier of the contest end and its configured duration from the start. Only registered participants can submit in that window. Practice submissions to active problems are blocked. The freeze hides subsequent results from the live board until the scheduled end. Public submission history and solved counts for frozen contests are withheld during the freeze. Owners can still see their own results.

After the end, an event with ready problems offers one timed virtual entry per account. Its separate board uses elapsed time since registration. A missing duration defaults to the original start-to-end interval. Virtual runs are for practice with public archive material. The scoreboard polls the server every six seconds.

Use authorized HTTP(S) download URLs for original documents. Host those files on storage that serves the correct download headers. Historical results are curated Markdown and appear separately from platform standings. No historical content is supplied as a fact in this release.
