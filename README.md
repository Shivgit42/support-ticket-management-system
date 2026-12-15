# Relay Support

Relay is a support ticket system for requesters and administrators. Requesters can submit tickets, update or delete their open requests, follow progress, and reply. Administrators manage the shared queue, adjust status and priority, and review the conversation and activity for each ticket.

## Run with Docker

Requirements are Docker with Compose and Node.js 24 LTS for generating secrets. Copy `.env.example` to `.env` (`Copy-Item .env.example .env` in PowerShell or `cp .env.example .env` in a POSIX shell). Run the command below twice and use different values for `POSTGRES_PASSWORD` and `JWT_SECRET`. Keep the local origin at `http://localhost:3000` and the loopback preview flag enabled.

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
docker compose up --build -d
docker compose ps
```

Open [http://localhost:3000](http://localhost:3000). The migration service applies the checked-in Prisma migration before Express starts. PostgreSQL and Express stay on the private Compose network. The requester role is available through public registration.

### Create the administrator

Set `ADMIN_NAME` and `ADMIN_EMAIL` for the account you want to create, and generate a unique `ADMIN_PASSWORD` of at least 12 characters and at most 72 UTF-8 bytes. Supply all three in the invoking shell or through a secret manager. Keep the values out of shared shell commands and Git.

```sh
docker compose run --rm -e ADMIN_NAME -e ADMIN_EMAIL -e ADMIN_PASSWORD api node dist/seed.js admin
```

The command is safe to rerun for the same admin. It refuses to promote a registered requester or overwrite an existing password. Sign in through the same sign-in form to open the admin workspace.

## Run natively

Use Node.js 24 LTS, npm, and PostgreSQL. Create a local database and set the corresponding `DATABASE_URL` in `.env`. Supply a generated `JWT_SECRET`, use `APP_ORIGIN=http://localhost:3000`, and set `API_ORIGIN=http://127.0.0.1:4000`. When running natively, the Compose password setting is unused. Before running `npm run db:admin`, set the same administrator variables in your shell or in the ignored root `.env` file. Use that same localhost origin in the browser, since the API verifies the origin on writes.

```sh
npm ci
npm run db:generate
npm run db:migrate
npm run db:admin
npm run dev
```

The native admin command reads the same variables from the environment or the ignored root `.env`. To add four example tickets in development, set a dedicated `DEMO_EMAIL` and `DEMO_PASSWORD`, then run `npm run db:demo`. The seed uses the same ticket services as the API. It avoids adding duplicates once the demo requester has tickets and is disabled in production.

## Verify

```sh
npm run db:generate
npm run format:check
npm run lint
npm run typecheck
npm run build
npm test
```

`npm test` runs domain tests and enables the integration suite when `TEST_DATABASE_URL` is set. For integration and browser tests, create a separate PostgreSQL database whose name ends in `_test`. Set both `TEST_DATABASE_URL` and, for the migration command, `DATABASE_URL` to that disposable database. The integration suite inserts fixtures, exercises a temporary constraint to verify transactional rollback, and cleans up its own accounts and tickets. Browser runs create separate test accounts and retain their fixtures in the disposable database.

```sh
npm run db:migrate
npm test
npx playwright install chromium
npm run test:e2e
```

Playwright starts isolated servers on ports 3100 and 4100. Set `PLAYWRIGHT_CHANNEL=chrome` to use an existing Chrome installation, or leave it unset to use Playwright Chromium. GitHub Actions provisions PostgreSQL, runs the checks and tests, and builds and smoke-tests the Compose stack.

The production web build uses Webpack because the Turbopack CSS worker failed to start on the Windows development host. Next.js still uses its default dev bundler.

## Architecture

```text
apps/
  api/           Express REST, auth, ticket services, event handling, Prisma and tests
  web/           Next.js App Router, components, React Hook Form and TanStack Query
packages/
  contracts/     Shared Zod schemas, response types and ticket status transitions
e2e/             Desktop and mobile browser workflows using the real API and database
deploy/          Optional Caddy HTTPS ingress
```

The browser calls relative `/api` URLs. Next.js forwards them to Express during local development and the Compose loopback preview. The production Caddy ingress routes them straight to the Express service. Express owns validation, authentication, role checks, ownership, and writes. Next.js route handlers are unnecessary. The frontend uses Tailwind CSS and repository-owned shadcn/ui-style Button, Input, and Dialog components with Radix for composition and modal focus management.

### Authentication and authorization

Registration normalizes email and always creates a requester. Bcrypt hashes passwords at cost 12. After a successful login or registration, Express stores a session row and issues an HS256 JWT with an issuer, audience, user ID, session ID, and a 12-hour expiry. It sets an HTTP-only, SameSite=Lax cookie. HTTPS uses a Secure, host-only `__Host-` cookie. The browser sends the cookie automatically on the same origin.

Express verifies the signature and claims, then reads the live session and account. Logout removes the session row and clears the cookie. Roles come from PostgreSQL, so changing an account’s role or revoking its session takes effect on its next request. Mutations require the exact configured `Origin` header, and sign-in and registration have a shared per-process rate limiter. Requesters see a 404 for another requester’s ticket and a 403 for an administrator-only endpoint.

### Tickets and events

Requesters own their tickets and can edit or delete them while Open. Deletion hides the ticket while retaining its conversation and activity rows. Administrators can update status and priority across requesters. Both roles can reply to tickets they can view, including resolved or closed ones.

| Current status | Admin can set         |
| -------------- | --------------------- |
| Open           | In progress, Resolved |
| In progress    | Open, Resolved        |
| Resolved       | Open, Closed          |
| Closed         | Open                  |

Priorities are Low, Medium, High, and Urgent. Categories are Account, Billing, Technical, Feature request, and Other. Mutations lock the target ticket before checking its current state. Repeating an identical update does not add duplicate history.

Each significant action emits a typed event inside the PostgreSQL transaction. Eligible events also write an email outbox row in that transaction. If activity or outbox storage fails, the whole change rolls back. Marking a ticket Resolved records the status change and the resolution milestone and queues at most one email.

### Email notifications

Requesters receive an email when an administrator replies or changes their ticket status. An optional support inbox receives an email when someone submits a ticket or adds a requester reply. The message contains the ticket reference and a link that requires sign-in. Descriptions and reply text stay in Relay.

To enable email, verify a sending domain in Resend and set `RESEND_API_KEY` and `EMAIL_FROM` in the API environment. Set `SUPPORT_NOTIFICATION_EMAIL` to opt in the support inbox. Apply the Prisma migration before starting the updated API. Leaving all three variables empty keeps email off. [Resend sending domains](https://resend.com/docs/dashboard/domains/introduction)

The API worker drains the outbox at startup and after ticket changes. It schedules retries without polling an empty queue. Local integration tests exercise delivery against a loopback HTTP provider. See the [deployment guide](docs/deployment.md) for configuration and the [database design](docs/database.md) for retry and recovery behavior.

See [REST API](docs/api.md), [database design](docs/database.md), [deployment](docs/deployment.md), and [assessment coverage](docs/coverage.md).
