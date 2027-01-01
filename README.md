# Mongolian Olympiad Judge · MOJ

[Open MOJ](https://surenjamts.github.io/moj/) · [Deployment guide](docs/operations.md)

The Pages build displays a read-only archive until the repository variable `MOJ_API_URL` points to a live backend. The full build enables accounts, timed contests and judging.

MOJ is an MIT-licensed bilingual archive and C++ programming judge. Mongolian is the default. The repository contains **six original demonstrations** and two practice contests. It makes no claims about historical Mongolian events or official results.

## Windows quick start

Install 64-bit Node.js 24 with npm. Run the following in PowerShell in the repository root. The first install needs internet access.

```powershell
npm.cmd ci
npm.cmd run setup
npm.cmd run dev
```

Open [localhost:5173](http://localhost:5173/). Vite proxies `/api` to the loopback API on port 4000. The default mock mode works without Docker or a compiler. The development helper runs PostgreSQL 17 from npm, binds it to `127.0.0.1:55432`, generates a random password in `backend/.env`, and keeps database files under `.local/data`. Both paths are ignored. Keep the credential file and data directory together. The local role owns the cluster and is only for development.

After a reboot use `npm.cmd run db:start` then `npm.cmd run dev`. Stop the development servers with Ctrl+C and the local database with `npm.cmd run db:stop`. For an existing PostgreSQL instance skip `setup`, copy `.env.example` to `backend/.env`, set `DATABASE_URL`, then run `npm.cmd run db:migrate` and optionally `npm.cmd run db:seed`. Seeding skips existing demo IDs.

### Compile C++17 and C++20 locally

Start Docker Desktop in Linux container mode. Run `npm.cmd run judge:build` once from the repository root. In `backend/.env`, change the existing provider line and set the image name. Preserve your database URL.

```dotenv
JUDGE_PROVIDER=docker
DOCKER_JUDGE_IMAGE=moj-judge:1
```

An existing compatible `cms-practice-judge:1` image also works. Set its name as `DOCKER_JUDGE_IMAGE` to skip building. Restart `npm.cmd run dev`, refresh the browser and check for **Docker · GCC** in the compiler selector. Run `npm.cmd run test:docker` for an isolated upload, compilation and scoring test. This uses the local Docker daemon and a temporary database schema. No hosted judge key is required.

Open [MOJ001](http://localhost:5173/#/problems/MOJ001), load [the reference source](archive/MOJ001.cpp) through the C++ file picker and submit. An old mock practice submission can be sent as a new submission with **Resubmit with Docker**. See [Docker operation and limits](docs/operations.md#local-docker-judge).

### Try the workflow in mock mode

1. Select **Нэвтрэх → Шинээр бүртгүүлэх** to register a pseudonym. The globe menu switches to English.
2. Open **Олимпиадууд**, choose practice I and start a virtual run. Select MOJ001 from the contest.
3. Click **Жишээ шийдлийг оруулах** (Load reference solution) then **Илгээх** (Submit). Check the score, subtask breakdown and virtual scoreboard. The editor saves drafts on this device. Use a private browser profile on shared machines.
4. The offline adapter simulates exact bundled reference solutions and simple literal outputs such as `#include <iostream>` followed by `int main() { std::cout << 42; }`. It cannot compile C++. Unsupported source is rejected before a submission or job is created and consumes no quota. Mock results are labeled and excluded from live standings. Switching providers requires a backend restart. Use a separate database for live data.

### Create an administrator

Choose a unique handle. This command creates an admin or **resets the named account's password and promotes it**. Run it from a trusted terminal. The password must be 10–128 characters.

```powershell
$env:ADMIN_HANDLE = Read-Host "Administrator handle"
$secure = Read-Host "Administrator password" -AsSecureString
$env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new("", $secure).Password
try { npm.cmd run admin } finally {
  Remove-Item Env:ADMIN_HANDLE, Env:ADMIN_PASSWORD
  $secure.Dispose()
}
```

Sign in again. **Удирдлага** appears for moderators and admins. Moderators edit content, upload tests, publish problems, maintain contests and inspect queue usage. Admins also delete unreferenced problems, manage roles and rejudge from individual submission pages. Referenced problems can be unpublished to preserve history.

To import problems, open [Administration → Problems](http://localhost:5173/#/admin) and use **New → Import ZIPs**. Select up to eight intact CMS ZIPs together. MOJ creates one draft per ZIP and groups tests by prefixes like `s1_` and `s2_`. Include a matching `mapping.json` or configure `CMS_MAPPING_FILE` for exact points. Review the scores, complete the [Mongolian statement](frontend/public/statement.mn.md) and publish when ready. See the [upload guide](docs/archive.md#curating-problems).

## Build and verify

```powershell
npm.cmd run build
npm.cmd test
npm.cmd run test:browser -w backend
```

`npm.cmd run check` runs all three. The browser test uses installed Chrome or the executable specified by `CHROME_PATH` and expects the default local frontend build. Tests need an available **development** PostgreSQL database with CREATE SCHEMA privilege. They migrate randomly named temporary schemas, exercise the hosted adapter with intercepted HTTP and the offline adapter with Chrome, then remove only those schemas. They make no paid submissions. Use the [live checklist](docs/operations.md#live-judge0-check) to test real execution.

## Project map

| Path | Purpose |
| --- | --- |
| `frontend/` | React, Vite, Tailwind, hash routes, local Monaco workers, Markdown and KaTeX |
| `backend/src/` | Express API, role checks, validation, Docker, Judge0 and mock adapters, PostgreSQL worker |
| `judge/` | Debian GCC image and single-use container runner |
| `backend/prisma/` | Schema and versioned SQL migrations |
| `packages/shared/` | TypeScript API types |
| `archive/` | Public original Markdown fields in JSON and reference C++ solutions |
| `docs/` | [Archive and scoring](docs/archive.md) · [Operations and deployment](docs/operations.md) |
| `.github/workflows/` | CI and GitHub Pages deployment |

Read [CONTRIBUTING.md](CONTRIBUTING.md) before adding historical material. The [MIT license](LICENSE) covers MOJ software and the original demo archive. Third-party materials retain their own terms.
