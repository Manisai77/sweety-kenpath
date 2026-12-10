# Sweety

A private glucose journal: record up to four readings per day and review daily, month-to-date, and previous-month statistics. Built with React, Express, PostgreSQL, and bcrypt. Sample data is synthetic. Sweety is a coding assessment, not a clinical tool; don't enter real patient data into the demo.

## Run locally

Requirements: Node.js 22.12+ and either Docker Desktop (simplest) or a local PostgreSQL server. Run commands in the project folder.

1. Copy the environment example: `Copy-Item .env.example .env` in PowerShell, or `cp .env.example .env` in macOS/Linux.
2. Start PostgreSQL: `docker compose up -d --wait db`. If using PostgreSQL directly, create empty `sweety` and `sweety_test` databases and update both URLs in `.env`.
3. Run:

   ```sh
   npm ci
   npm run db:init
   npm run db:seed
   npm run build
   npm start
   ```

4. Open **http://localhost:3001**. Create an account or use the local demo:
   **demo@example.test** / **sweety-demo-2026**. The seed adds entries for today, yesterday, and the previous month.

Keep the terminal running while using the app. Use `Ctrl+C` to stop it and `docker compose stop` to stop the database while preserving data. The demo credentials in this README are intentionally public; don't use them on a shared or public deployment.

For hot reload, run `npm run api` and `npm run dev` in separate terminals and open the Vite URL shown. If you change the API port, update the proxy in `vite.config.js`.

## Use it

- Pick a **Viewing date** to see that day's four slots and their reports.
- Fill in **Reading date**, **Time slot**, and **Glucose (mg/dL)**. The valid range is 40–600 inclusive, whole numbers only. The same slot cannot be recorded twice on the same day. Future readings are rejected.
- Use **Edit** to correct the date, time slot, or value, or **Delete** and confirm to remove a reading.
- **Daily** summarizes the selected date. **Month to date** includes the first day of the selected month through the selection. **Previous month** covers the entire month before the selected date. Each shows count, low, high and the average to one decimal. Empty periods don't show misleading zeros.

## Test it

- `npm test` runs four domain tests and a full HTTP API test using an in-memory PostgreSQL engine (PGlite). No local database or .env is needed.
- `npm run test:integration` runs the HTTP suite against PostgreSQL if `TEST_DATABASE_URL` is set in `.env`. It creates and removes a temporary schema, so use a database where that account can create schemas.
- `npm run build` builds the production frontend.

The API suite covers auth, bcrypt storage, reading creation/edit/deletion, invalid values and future dates, duplicate slots and concurrent duplicate requests, the daily cap, cross-account isolation, report math and date ranges, and logout.

## Structure

| Folder | What it does |
|---|---|
| `client/` | React views, form state, validation feedback, and styling |
| `server/app.js` | Express routes, sessions, ownership checks, and report query |
| `server/domain.js` | Shared date, slot, and reading validation |
| `server/schema.sql` | PostgreSQL tables and constraints |
| `server/seed.js` | Repeatable local-only demo data |
| `test/` | Domain tests and HTTP/database integration tests |

### Design notes

- The four valid slots plus a PostgreSQL uniqueness constraint on account, date, and slot enforce the daily limit without relying on a frontend count or a pre-insert race-prone check.
- Every reading mutation and report query is scoped to the session's account. Passwords are bcrypt hashes. The browser has an HttpOnly, SameSite session cookie; the database stores a hash of the random session token, not the token itself.
- Logged days are calendar dates. The server uses `APP_TIME_ZONE` (default Asia/Kolkata) to decide what counts as today. Report calculations are inclusive and don’t shift with the browser’s timezone.
- This is intentionally a local assessment app. Before hosting for actual users, add HTTPS and secure cookies, an appropriate privacy and retention policy, account recovery, and shared rate limiting if using multiple server instances. Next iteration: replace the two-step inline delete with a well-tested dialog, plus automated mobile UI tests and a report trend chart.

## Demo walkthrough (about two minutes)

1. Sign in with the seeded demo account and point out the daily, month-to-date, and previous-month cards.
2. Pick today's unused **After dinner** slot, enter **127**, and save. Show the daily count and updated average.
3. Try the same slot again, then try a decimal glucose value. Show the validation messages.
4. Edit the saved reading to **124** and delete it. The reports should update after each change.
5. Sign out, register with a fresh test account, and show the empty journal as an isolation example.

Use only demo values. For a hiring submission, review and run the code yourself, follow the employer's AI-use rules, and be clear about assistance if asked.

## Source archive and Git history

The delivered ZIP can be extracted and run directly. It also contains
`Sweety-history.bundle`. To keep the version history in a Git checkout,
open a terminal in the extracted folder and run:

```sh
git clone Sweety-history.bundle sweety-repo
cd sweety-repo
git log --oneline
```

Do your own review and changes in that checkout before publishing. No public
repository or employer submission is created by these steps.

### Screenshots

[Desktop dashboard](docs/dashboard.png) · [Mobile dashboard](docs/mobile.png)

Captured from the running app against PostgreSQL with synthetic demo data.
