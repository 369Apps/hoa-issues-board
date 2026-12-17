# Contributing

Thanks for helping. This project should stay easy for a neighbor to host, and it should not collect more than it needs.

## Local setup

You need Node.js 22 or newer.

```bash
npm install
npx playwright install chromium
cp .dev.vars.example .dev.vars
```

Put your own long random strings in `.dev.vars`. Then:

```bash
npm run db:reset
npm run dev
```

The board is at http://127.0.0.1:8788 and admin is at http://127.0.0.1:8788/admin/.

`npm test` resets the local database, starts `wrangler pages dev`, and runs the checks. It does not deploy anything. If you already have a `.dev.vars` file, the test run moves it aside and puts it back.

## Layout

- `site.config.json`: site name, streets, footer, and the two feature flags.
- `public/`: the board (`/`) and the admin page (`/admin/`). No build step.
- `functions/`: Pages Functions. Files under `functions/_shared/` are helpers, not routes.
- `functions/api/issues/`: the public list, votes, suggestions, and admin.
- `functions/api/auth/`: optional email codes and sessions.
- `migrations/`: D1 schema, then example issues. Example rows are marked `is_example = 1`.
- `test/`: API and browser checks against the local server.
- `docs/`: phone and desktop screenshots.

The D1 binding is `DB`. Secrets are `ADMIN_TOKEN` and `IP_SALT`. Do not commit real values.

## Expectations

- Keep the copy short and plain. Do not use em dashes or en dashes in pages, API messages, or docs.
- Do not add real neighborhood names, street names, people, emails, phone numbers, or company names. Sample data should look like a sample (`Maple Street`, titles that start with `Example:`).
- Do not put secrets in source, in `wrangler.jsonc`, or in screenshots.
- Public responses must not include home keys, email addresses, or who voted. The admin response may include the home. It must not include the email address.
- One home, one vote per issue, even when several emails link to that home.
- New suggestions stay hidden until an admin approves them.
- "Other street" votes do not count until an admin approves the address.
- Store a salted hash of an IP, never the IP itself. Store a hash of an email and a hash of a sign-in code, never the raw code.

## Before you open a pull request

```bash
npm test
```

That command also checks the source for em dashes and for a list of old sample names that must not come back. All tests should pass.
