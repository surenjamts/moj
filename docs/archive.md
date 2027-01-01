# Archive operations

## Curating problems

1. Verify the source, publication permission and attribution. Keep a record of authorization. Omit restricted files and personal information. The demo JSON in `archive/` illustrates the public statement fields.
2. Open Administration → Problems → New. Choose a stable ID using letters, digits, underscores and hyphens. Enter the rating, score, attribution, source contest, time in milliseconds and memory in MB. Keep it unpublished during preparation.
3. Type the Mongolian statement or choose **Import Markdown**. Start with **Download template** ([Mongolian](../frontend/public/statement.mn.md) or [optional English](../frontend/public/statement.en.md)). Use UTF-8 up to 1 MiB. The first line is `# Title`, followed by the statement and the headings `## Оролт`, `## Гаралт`, `## Хязгаарлалт` in that order. The English headings Input, Output and Constraints also work. Import fills the fields for that language. Preview inline `$x$` or block `$$x$$` math. Raw HTML and external images are disabled. Add public samples and the editorial separately. Keep hidden tests out of the Markdown.
4. Add subtasks in dependency order and save. For a simple 100-point problem, add one subtask worth 100 with the ALL rule. Every dependency must be an earlier subtask. Unique names and point totals are validated. Leave the list empty for an archive-only problem. The judge accepts submissions only when every group has tests.
5. Select an input and output file together to add or replace one pair, or choose one ZIP to **replace the entire selected group**. Uploads take effect immediately. Save other configuration changes separately. Test names are private. Administrators see counts. The API provides no test export.
6. Verify test counts, limits, checker, sample answers and rights. Select **Publish** and **Save problem**. This publishes to the connected database. A local upload stays on the local server. The static Pages archive is built separately. Check with trusted solutions through the configured provider. Editing tests or changing scoring does not rewrite old results. Rejudge every affected submission if results must be recomputed. Changes to a problem are blocked while jobs for it are outstanding.

Use UTF-8 text without NUL bytes and matching case-sensitive names. The ZIP can use a flat root or one `tests/` directory.

```text
tests/
  01.in
  01.out
  02.in
  02.out
```

Each stem is 1–80 ASCII letters, numbers, underscores or hyphens. The importer reads in memory without extracting to disk. It rejects traversal, extra folders, symlinks, encrypted entries, duplicate or unpaired files, invalid UTF-8, CRC failures and oversize data. Per-file uploads are limited to 8 MiB. ZIP expansion is capped at 16 MiB and 500 pairs per import. `MAX_TEST_BYTES` also applies to each input and output.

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
