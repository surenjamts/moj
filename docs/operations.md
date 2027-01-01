# Deployment and operations

## Architecture

The browser sends C++ and a UUID to Express. The API checks a seven-day, revocable opaque session, reads the current database role, validates the problem and contest window, then writes a submission and job atomically. The same user and UUID return the existing submission. PostgreSQL advisory locks serialize admission, configuration changes and short worker decisions. The worker delegates compilation and execution to Docker containers or a configured hosted provider. Expected answers stay with MOJ. Local checker code compares the returned output and scoring runs before a single result transaction commits.

The hosted adapter uses [Judge0 CE's submission, language and batch APIs](https://ce.judge0.com/). Source, standard input and returned text streams use Base64. It requests network isolation, CPU, wall, memory and file limits. The configured instance must honor these settings. Check the provider's configuration, billing, data retention and authorization to process private tests before enabling production traffic. No key or provider job token belongs in a frontend variable, URL in the browser, or public log.

There is one active job lease per provider and database. Drain the queue before changing providers or compiler versions. Jobs stay assigned to their original provider. With Judge0 each dispatch contains at most the configured batch width. With batching off, dispatch is serial. The worker fetches only the current batch of tests and polls at increasing intervals from 300 ms up to 5 seconds. A 45-second lease and a random ownership value fence expired workers. Database checkpoints preserve provider tokens, poll deadline and completed results. On restart the worker resumes polling known tokens. If a crash left a create request in doubt, the job becomes IE for manual review. There is no automatic retry of a paid POST. Provider failures can pause dispatch for a minute. Unknown program metrics remain null. Only the owner receives code, custom output and compiler messages. Runtime stderr is discarded.

The administration dashboard counts **reserved executions**. A rejected or ambiguous POST may consume a local reservation. The count is conservative and is independent of the provider invoice. A batch of ten tests reserves ten executions. Polling and compiler discovery may incur additional request charges on a metered plan. Compare the dashboard to the provider's counters. At the UTC daily maximum, new submissions are blocked and unfinished jobs wait for the budget to reset. An administrator can also set the daily budget to zero and restart to pause new dispatch. Let in-flight calls settle before maintenance.

## Configuration

Set variables in the cloud service's secret manager or in `backend/.env` locally. See [the example](../.env.example). Restart the backend after changes.

| Variable | Meaning |
| --- | --- |
| `DATABASE_URL` | Required PostgreSQL connection URI. Use TLS and provider-approved certificate verification in production. URL-encode credentials. |
| `NODE_ENV` | `production` enforces HTTPS for the application API and rejects mock mode. |
| `PORT`, `FRONTEND_ORIGIN` | Defaults are `4000` and `http://localhost:5173`. Set the exact frontend origin, without its path or trailing slash. |
| `TRUST_PROXY_HOPS` | Default 0. Use the number of trusted reverse proxies. Restrict direct access to the service and ensure the last proxy overwrites forwarding headers. See [Express proxy settings](https://expressjs.com/en/guide/behind-proxies/). |
| `JUDGE_PROVIDER` | `mock` for simulations, `docker` for local GCC or `judge0` for hosted execution. Use separate development and production databases. |
| `DOCKER_JUDGE_IMAGE` | Trusted local image with the MOJ runner. Defaults to `moj-judge:1`. |
| `JUDGE0_BASE_URL` | Hosted HTTPS API root without `/submissions`. |
| `JUDGE0_AUTH_MODE`, `JUDGE0_API_KEY` | `standard` uses X-Auth-Token. `rapidapi` uses X-RapidAPI-Key. Keep the key server-side. |
| `JUDGE0_RAPIDAPI_HOST` | Required with RapidAPI. Copy the host from the subscribed endpoint. |
| `JUDGE0_CPP_LANGUAGE_ID`, `JUDGE0_CPP20_LANGUAGE_ID` | Choose IDs from the actual catalog. Explicitly named C++17/20 entries are also discovered automatically. For generic C++ backends configure an ID only after checking flag support. The adapter supplies `-std=c++17` or `-std=c++20` on those entries. Leave the optional C++20 ID blank if unsupported. |
| `JUDGE0_BATCH` | Default false. Enable only if both batch creation and batch retrieval are supported. |
| `JUDGE0_MAX_CONCURRENT_EXECUTIONS` | Maximum batch width 1–20, default 2. Respect the provider limit. |
| `JUDGE0_TIMEOUT_SECONDS` | Poll deadline per dispatch, default 90. Each HTTP call has a 10-second timeout. |
| `DAILY_EXECUTIONS`, `DAILY_SUBMISSIONS` | Global dispatch budget and per-user submission cap, defaults 500 and 40. Custom runs count. Choose values below the plan limits. |
| `COOLDOWN_SECONDS` | Default 5. The API additionally limits requests by IP, with a stricter authentication limit. |
| `MAX_SOURCE_BYTES`, `MAX_TEST_BYTES` | Defaults 65,536 and 1,048,576 bytes. The latter also caps custom input. |
| `CMS_MAPPING_FILE` | Optional server-side path to a private CMS scoring map. See [CMS ZIP imports](archive.md#import-cms-zips). |
| `ADMIN_HANDLE`, `ADMIN_PASSWORD` | Temporary values only for `npm run admin`. Unset immediately after use. |

## Local Docker judge

Follow the [local setup](../README.md#compile-c17-and-c20-locally). The backend process needs the Docker CLI and access to a Linux container engine. Use a trusted local Docker context. Build with `npm run judge:build` or select an existing compatible image. The worker resolves the local image ID and reads the installed GCC version. It uses that ID for compilation and every test of a submission. It never pulls images while judging. Check `npm run judge:languages -w backend` and `npm run test:docker` before use.

The worker compiles once with GCC, C++17 or C++20, and `-O2 -pipe`. Compilation has a 15-second wall limit, 768 MiB of container memory and a 16 MiB binary limit. The executable stays in worker memory. Each test starts a fresh container with one standard input. The checker receives at most 1 MiB of stdout. Containers use one CPU, a non-root user, no network, no host mounts, a read-only root, a temporary work directory, dropped capabilities and process limits. The runner measures elapsed wall time and peak child RSS. A run exceeding the configured peak RSS or reporting a container OOM receives MLE. The container memory ceiling includes 24 MiB of additional space for the supervisor and temporary files. RSS includes launch overhead, so use realistic limits.

Docker jobs run serially with a 75-second renewable lease. The worker checkpoints the reservation and completed verdicts between tests. If interrupted, it recompiles on recovery and retries the unfinished test using the same reservation. Docker and Judge0 share the live daily budget. Check **Administration → Queue** for errors, confirm the engine and image are available, then retry. An administrator can rejudge a completed submission using the same compiler. A new Docker submission from an old mock practice run preserves the original result.

Keep the local development server on loopback. For a public site, use an independently protected judging environment on dedicated infrastructure and an HTTPS API with a persistent database. Keep the Docker socket private and out of submission containers. The Render starter below is configured for Judge0. The GitHub Pages frontend has no Docker daemon or private database.

## Live Judge0 check

This procedure can incur charges. Use a small budget and an authorized test instance.

1. Start a separate staging PostgreSQL database. Apply the migration and seed the demos. Set `JUDGE_PROVIDER=judge0` and your base URL, authentication mode and credentials. Start with batching disabled, `DAILY_EXECUTIONS=12` and concurrency 1.
2. Run `npm run judge:languages -w backend`. This issues a read-only language lookup. Choose the actual C++ entries. Confirm the compiler's standards, permitted flags, network controls and resource caps with the provider. Restart MOJ. The language selector should show the catalog compiler name.
3. Register a student, open MOJ001 and upload [its reference](../archive/MOJ001.cpp). Run custom input `17 25`. Expect EXECUTED and output `42`. Submit for scoring and expect AC, 100/100 and two full subtasks. The example uses five tests. Custom input uses one additional execution.
4. Confirm the submission appears in history. Start a virtual contest before opening its problem if testing its board. Verify the admin queue and provider accounting. Rejudging that submission adds another five executions. A second student's account must not see the source or compiler output.
5. On IE inspect the admin reason, provider configuration and billing console before rejudging. Check the actual maximum CPU, memory, wall time, file size and compiler option settings. Do not turn off isolation to work around a provider rejection.

## PostgreSQL and migrations

Create an empty database with a dedicated owner and a separate application role in production. Use a direct connection for migrations. Give the application access to the MOJ schema, its tables and sequences. Keep migration rights away from the public-facing runtime. From the repository root run `npm run db:migrate` as a release step. The demo seed is optional. For schema development run `npx prisma migrate dev --name change_name` inside `backend/` on a development database with shadow database permissions. Commit the SQL and schema together. Never edit previously applied migrations. Stop local Node processes before regenerating Prisma on Windows to release native DLL locks. `npm ci` generates the client automatically.

## Backend deployment

Use a persistent Node.js 24 web service with outbound HTTPS and private access to PostgreSQL. Deploy from the monorepo root, including `archive/` and the workspace packages. A sleeping instance or short-lived function stalls the worker. Use one instance initially. In-memory IP limits are per process. Add an upstream distributed rate limit before scaling horizontally.

| Phase | Command |
| --- | --- |
| Install and build | `npm ci --include=dev && npm run build -w backend` |
| Release | `npm run db:migrate` |
| Start | `npm run start -w backend` |
| Liveness | `GET /health` |

Set `NODE_ENV=production`, live Judge0 settings, the database URL and frontend origin. Put a TLS-terminating reverse proxy in front of the service and configure the exact trusted hop count. Allow multipart requests large enough for the configured private uploads. Avoid logging request bodies, bearer tokens and provider query strings. Create the administrator with the [one-time CLI](../README.md#create-an-administrator). Validate role access, queue drainage, database backups and execution budgets in staging.

## Render starter deployment

The [Render blueprint](../render.yaml) is configured for the original GitHub Pages origin and Judge0 CE on RapidAPI. Forks should change the origin. The service runs migrations and the idempotent demo seed on startup. To serve only curated content remove the seed step. Keep all credentials in the host's secret store.

1. Use [Render Blueprints](https://dashboard.render.com/blueprint/new?repo=https://github.com/surenjamts/moj) to connect the repository. Review the selected account, service regions and plans. The starter settings use free services. The [free database expires after 30 days and free web services sleep](https://render.com/docs/free). Move to persistent hosting before running a real contest.
2. After provisioning, add `JUDGE0_API_KEY` on the Render service's Environment page and redeploy. Until then the queue remains paused and the API does not accept code. The server discovers explicitly named C++17 entries or selects the highest advertised generic GCC version (9 or newer) and passes the C++17 flag. Use `JUDGE0_CPP_LANGUAGE_ID` to select a specific provider ID. Verify compiler option support. Start with a low execution budget. Keep live keys out of the frontend.
3. Verify the Render service's `/health` and `/api/settings` endpoints, then test a public sample. The optional `npm run judge:smoke -w backend` command requests one live C++17 execution using the configured provider. The manual GitHub Actions workflow uses a separate Actions secret and repository variables for its own test only. Never use a live secret with an untrusted API URL.
4. Set `MOJ_API_URL` to the verified service URL ending in `/api` and rerun the Pages workflow on main. Verify the live site in a fresh browser session.

## GitHub Pages

In the GitHub repository choose **Settings → Pages → GitHub Actions**. Configure repository variables in **Settings → Secrets and variables → Actions → Variables**. The [workflow](../.github/workflows/ci.yml) verifies changes with isolated PostgreSQL and Chrome. Deployment runs only from main and uploads only `frontend/dist`. With no `MOJ_API_URL`, it exports the public demo catalog in read-only mode without connecting to a database. See [GitHub's Pages workflow documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

- `MOJ_API_URL` is the public API prefix, e.g. `https://judge.example.org/api` without a trailing slash.
- `MOJ_BASE_PATH` defaults to the repository path, e.g. `/moj/`. Set `/` for a custom domain or user site.
- The workflow passes these public values to `VITE_API_URL` and `VITE_BASE_PATH`. Hash routes such as `/#/problems/MOJ001` survive static-host refreshes. Only public configuration belongs in Vite.
- Set the backend `FRONTEND_ORIGIN` to the Pages origin, e.g. `https://owner.github.io`. Prefer a dedicated origin for production so unrelated projects cannot access drafts and session storage. Verify HTTPS, the console, assets, login and a hard refresh on a nested route.

## Backup and recovery

Use encrypted provider snapshots plus scheduled PostgreSQL logical dumps, stored away from the repository. The database contains private tests, submission source, session hashes and judge checkpoints. Restrict backup access and define retention before collecting student data. With PostgreSQL client tools and protected connection settings supplied through `PGSERVICE` and a password file, an example backup is `pg_dump -Fc -f /secure-backups/moj.dump`. Test restores into an empty, isolated database with `pg_restore --exit-on-error --no-owner --dbname=moj_restore /secure-backups/moj.dump`. Use an appropriately secured location on Windows.

Stop API and worker processes before switching databases. Restore and check schema versions, row counts, foreign keys and the last known usage before restarting. Invalidate restored sessions. A snapshot may predate paid dispatches. Set the execution budget to zero and review outstanding jobs against the provider before re-enabling judging. Preserve known tokens. Mark unresolved dispatches for manual review instead of submitting them again. Account for reservations after the snapshot and reduce the remaining budget accordingly. Apply migrations, verify health and a test login, then resume with a conservative quota. Rehearse this procedure regularly.
