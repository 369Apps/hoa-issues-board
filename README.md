# HOA issues board

A small website any homeowners association can run for itself. Neighbors see a list of issues, vote up or down, and suggest new ones. Each home gets one vote on each issue. The issue with the highest net score (up votes minus down votes) rises to the top.

It is built for the Cloudflare free tier: Pages, Pages Functions, and D1. This is a neighbor-run page, not an official HOA vote.

![Phone view of the example issues board](docs/phone.png)

![Desktop view of the example issues board](docs/desktop.png)

The pictures show the example board after a few sample votes, so you can see the ranking. A fresh database starts with those example issues and no votes. Nothing in the sample is a real street, person, or neighborhood.

## What neighbors can do

- Read the list. No sign-in is required to look.
- Vote up or down. One vote per home per issue. Tapping the same choice again keeps the vote. Tapping the other choice switches it.
- Suggest an issue. It stays hidden until an admin approves it.
- Pick a street from the list you configure. "Other street" is allowed, but those votes do not count until an admin approves the address.

The public list never shows which home voted which way. Only the admin page shows that.

## Put it on the internet

You need Node.js 22 or newer, and a free Cloudflare account.

1. Download this project and open a terminal in its folder.
2. Install the tools:

```bash
npm install
```

3. Log in to Cloudflare:

```bash
npx wrangler login
```

4. Create the database:

```bash
npx wrangler d1 create hoa-issues
```

The command prints a `database_id`. Copy it into `wrangler.jsonc`, replacing `00000000-0000-0000-0000-000000000000`.

5. Edit `site.config.json`. Change the site name, the street list, and the footer if you want different wording. Leave `requireEmail` and `requireHomeApproval` as `false` until you have read the email section below.

6. Create the tables and the example issues in the live database:

```bash
npx wrangler d1 migrations apply hoa-issues --remote
```

7. Create two secrets. The command asks you to paste a value. It is not saved in the project files. Make each one a long random string of your own. Do not use the samples in `.dev.vars.example`.

```bash
node --eval "console.log(require('node:crypto').randomBytes(24).toString('hex'))"
npx wrangler pages secret put ADMIN_TOKEN --project-name hoa-issues-board
npx wrangler pages secret put IP_SALT --project-name hoa-issues-board
```

Run the `node` command twice so the two secrets are different. Keep `IP_SALT` stable. If you change it later, email sign-in links reset. Votes stay with the home.

8. Deploy:

```bash
npx wrangler pages deploy ./public --project-name hoa-issues-board --branch main
```

9. Open the URL it prints. The admin page is at `/admin/` on that same site. Type the admin token there.

After the first deploy, hide or ignore the rows that start with "Example:". They are sample data (`is_example` is set in the database). Add your real issues from the admin page, or let neighbors suggest them.

The binding name in `wrangler.jsonc` is `DB`. Leave that name as it is. The database name `hoa-issues` is what the commands above use.

## Try it on your computer first

```bash
npm install
cp .dev.vars.example .dev.vars
```

Edit `.dev.vars` and replace the two sample secrets with long random strings. Then:

```bash
npm run db:reset
npm run dev
```

Open http://127.0.0.1:8788 for the board and http://127.0.0.1:8788/admin/ for admin. This uses a database on your computer only. It does not touch Cloudflare.

With email sign-in left off, the sign-in code is not used. If you turn email on locally and do not set a Resend key, the code is printed in the terminal running `npm run dev`. That console sender is for your laptop. Do not use it on the public site.

## Configuration

`site.config.json` is the file neighbors who set the site up will edit:

| Field | What it does |
| --- | --- |
| `siteName` | The title at the top of the page. |
| `footer` | The line at the bottom. The default is "Neighbor-run page, not an official HOA site". |
| `streets` | The streets in the dropdown. `key` is the stored form, such as `maple st`. `label` is what people see, such as `Maple Street`. `names` is the short name used when someone types that street under "Other street". |
| `requireEmail` | Optional email sign-in. Default `false`. |
| `requireHomeApproval` | When `true`, every new home waits for admin approval before votes count. Default `false`. |

An environment variable overrides the file when you set one: `SITE_NAME`, `FOOTER_TEXT`, `REQUIRE_EMAIL`, `REQUIRE_HOME_APPROVAL`, `STREETS_JSON`. You can set those in the Cloudflare dashboard or with `wrangler pages secret put`. Most people should just edit the file and deploy again.

Secrets, set only with `wrangler pages secret put` or in `.dev.vars` on your computer:

| Secret | Required | What it does |
| --- | --- | --- |
| `ADMIN_TOKEN` | Yes | Password for `/admin/`. At least 16 characters. Never put it in the web page or in git. |
| `IP_SALT` | Yes | Secret salt for IP hashes, email hashes, and sign-in code hashes. At least 16 characters. |
| `RESEND_API_KEY` | Only for real email | API key from [Resend](https://resend.com). |
| `EMAIL_FROM` | Only for real email | The From address Resend should use, such as `Example Community Issues <issues@example.com>`. |

`EMAIL_SENDER` chooses how codes are sent:

- Unset, and no Resend key: print the code in the server log (local development).
- `console`: same, always print the code in the log.
- `noop`: accept the request and send nothing. Useful if you only want to click through the form.
- `resend`: send with Resend. You can also leave `EMAIL_SENDER` unset and set `RESEND_API_KEY` plus `EMAIL_FROM`. The board will use Resend on its own.

`CODE_TTL_SECONDS` is optional. The default is 600 (10 minutes). Allowed range is 60 to 3600.

`DEV_EXPOSE_CODES=1` is for automated tests. Together with the console sender, the sign-in response includes the code, and a test helper can expire codes. Never set this on a public site.

The pages ask search engines not to list them (`noindex`). If you want the board to be findable, remove the robots line in `public/index.html` and `public/admin/index.html`.

## How voting stays fair, and where it does not

The board's rule is one vote per home per issue. A home is a house number plus a street. `12`, `012`, and ` 12 ` on `Maple Street` are the same home. A home can change its vote. It cannot add a second one.

That rule has limits:

- An address is not proof that the person lives there. Someone who knows a house number can vote as that home when email sign-in is off.
- When email sign-in is off, the page sends the address back so it can highlight "your" vote. Someone who can guess an address can also see how that home voted. The public list still does not show a name next to each vote. Turn on email sign-in if that matters. Then "your vote" comes only from the signed-in session.
- Typing a known street under "Other street" (including a small spelling difference such as `Maple Road` when the list has `Maple Street`) counts as that listed street. The `names` field in the config is what makes that match.
- A brand new "Other street" does not count until an admin approves it. If `requireHomeApproval` is true, every new home waits, even on a listed street.
- Rate limits slow down a script from one network. They do not stop someone who has many networks. Votes are limited to 30 per 10 minutes per network. Suggestions are limited to 5 per hour. Sign-in code requests are limited to 10 per 10 minutes per network and 5 per hour per email. Each code allows 5 wrong tries.
- The admin token is a shared password. Anyone who has it can approve, hide, and remove votes.

Email sign-in, which is off unless you turn it on, closes some of that gap. The person proves they can read a mailbox. On the first sign-in they link a home. Several emails can share one home, and that home still has only one vote. An email does not prove the person lives at the address. Admin approval of the home is the extra check. Turn on `requireHomeApproval` when you want that.

## Email sign-in

Leave this off until you want it. Browsing stays open either way. Voting and suggesting require the code only when `requireEmail` is true.

1. Set `"requireEmail": true` in `site.config.json`. Set `"requireHomeApproval": true` as well if you want to approve each new home.
2. Create a free Resend account, verify a domain, and create an API key.
3. Save the secrets:

```bash
npx wrangler pages secret put RESEND_API_KEY --project-name hoa-issues-board
npx wrangler pages secret put EMAIL_FROM --project-name hoa-issues-board
```

4. Deploy again with the same `pages deploy` command as above.

The code is 6 digits, expires in about 10 minutes, and is stored only as a hash. After a correct code, the browser keeps a session cookie for 30 days. The cookie is `HttpOnly`. On a public `https` site it is also marked `Secure`.

## Privacy

- The public pages do not show who voted or who suggested an issue.
- The admin page shows the home (house number and street) behind a vote or a suggestion. It does not show a person's name, and it does not show email addresses.
- Email addresses are hashed with `IP_SALT` before they are stored. The database does not keep the raw address.
- If you use Resend, Resend receives the email address in order to deliver the code.
- The console sender prints the email and the code in the local server log. Use it only on your computer.
- IP addresses are not stored. A salted hash is stored for a short time so the rate limit can count requests. Query strings are marked to be removed from Cloudflare logs (`redact_query_string`), because address mode puts a house number in the link the browser uses to highlight your own votes.
- When email sign-in is off, the address is saved in the browser's local storage on that phone or computer so the person does not have to type it every time.
- The admin token is kept in the browser tab (session storage) after a successful login. It is not written into the page source.

## Tests

```bash
npm install
npx playwright install chromium
npm test
```

The tests start a local `wrangler pages dev` server, apply the migrations to a local D1 database, and never call Cloudflare. They cover sorting, one vote per home (including address variants), switching a vote, suggestions and admin approval, admin access denied, rate limits, "Other street" approval, and the email code flow with the console sender (code issued, wrong code rejected, expiry, lockout, and a working session). They also check that the pages do not contain em dashes.

GitHub Actions runs the same command on every push and pull request.

## License

MIT. See [LICENSE](LICENSE).
