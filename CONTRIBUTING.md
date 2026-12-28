# Contributing to MOJ

Start with the [local setup](README.md) and [archive rules](docs/archive.md). Use a branch and a focused pull request. Describe the user-visible change, migrations and tests. Include Mongolian and English interface strings. Test light and dark themes and narrow layouts.

Run `npm run check` with a development database and Chrome, then `npm audit`. Format edited TypeScript with Prettier. Add regression coverage when changing permissions, scoring, provider mapping, queues or imports.

For historical material, identify the event, academic year, organizer, original URL, translation and author credits, plus the permission or license for each published file. Label uncertainty. Omit unpublished results, student identities without permission and material whose redistribution rights are unclear.

Never commit private tests, database dumps, source submissions, API keys, session material, or real student data. Keep private uploads in the backend. Use synthetic fixtures generated at test time. Do not run submitted code or custom checkers on the host. Report security concerns privately to the maintainers and omit credentials and student data from reports.
