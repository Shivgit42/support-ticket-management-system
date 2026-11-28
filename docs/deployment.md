# Deploy Relay Support

## Recommended assessment deployment

Use Vercel for Next.js, a Render Web Service for Express, and Neon for managed PostgreSQL. The browser calls the frontend host for both pages and `/api/*`. The Next.js rewrite forwards API requests to Render while preserving the same-origin browser session. Deploy Express close to the Neon database region to reduce database round trips. Vercel Hobby is available for personal or non-commercial use under its terms. [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Vercel terms](https://vercel.com/legal/terms) · [External rewrites](https://vercel.com/docs/routing/rewrites) · [Render regions](https://render.com/docs/regions)

Render Free is suitable for a short assessment. Expect roughly a minute to wake the API after 15 idle minutes. For a demo that needs to respond promptly after inactivity, use paid Render compute for Express. Neon Free provides 1 GB of storage and 100 compute-unit hours per project each month. Its compute sleeps when idle and wakes on a query. Render's free PostgreSQL database expires after 30 days, which makes Neon a better fit for a submission link that may be reviewed later. [Render Free](https://render.com/docs/free) · [Render pricing](https://render.com/pricing) · [Neon pricing and limits](https://neon.com/pricing)

### Hosted setup after publication approval

1. Inspect the configured GitHub destination's history and access settings before publishing the local `main` branch. Give reviewers the requested repository access. Keep the environment files and local demo credentials outside Git.
2. Create a Neon project in the same or nearest region to the Render service. Get the pooled TLS connection URL for the API and the direct TLS connection URL for migrations. With the direct URL set as `DATABASE_URL` in an authorized shell, run `npm ci`, `npm run db:generate`, and `npm run db:migrate`. Render's pre-deploy command is available on paid services. On the free plan, apply migrations separately before releasing the API. [Neon connection pooling](https://neon.com/docs/connect/connection-pooling) · [Render deploy commands](https://render.com/docs/deploys)
3. Create a Render **Node Web Service** from the repository root on `main`. Use `npm ci --include=dev && npm run build -w @relay/api` for the build and `npm run start -w @relay/api` to start it. Use Node 24 LTS and the environment below. Render supplies `PORT` and requires the process to listen on `0.0.0.0`. Keep Render's default TCP health check with Neon Free. Use the database-backed `/api/health` for rollout checks, since frequent polling would keep Neon compute active. [Render Web Services](https://render.com/docs/web-services) · [Render health checks](https://render.com/docs/health-checks)
4. Create a Vercel **Next.js** project from `apps/web` on `main`. Enable access to source files outside the root directory so Vercel includes `packages/contracts` and the workspace lockfile. Use Node 24 and `npm run build`. Set `API_ORIGIN` to the Render HTTPS host and use the frontend's stable HTTPS URL as the API's `APP_ORIGIN`. Rebuild the frontend when changing `API_ORIGIN`. [Vercel monorepo setup](https://vercel.com/docs/monorepos/monorepo-faq)
5. Provision the administrator once from a trusted shell with `npm run db:admin`, the production configuration and the temporary `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD` variables. Clear the bootstrap variables after provisioning. Open the stable frontend URL and check `/api/health`, the Secure cookie, requester registration, admin sign-in, a ticket with replies and resolution, and logout.

### Hosted environment variables

| Where                 | Variable                                                                                  | Value                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Render API            | `DATABASE_URL`                                                                            | Neon pooled PostgreSQL URL with TLS, stored as a secret                                       |
| Render API            | `JWT_SECRET`                                                                              | A separate generated secret of at least 32 characters                                         |
| Render API            | `APP_ORIGIN`                                                                              | Exact public frontend origin, for example `https://relay-support.vercel.app`                  |
| Render API            | `HOST`                                                                                    | `0.0.0.0`                                                                                     |
| Render API            | `NODE_ENV`, `NODE_VERSION`                                                                | `production` and `24.x`                                                                       |
| Render API            | `PORT`                                                                                    | Provided by Render                                                                            |
| Render API            | `ALLOW_INSECURE_HTTP`, `TRUST_PROXY`                                                      | `false` and `0` initially. Verify the actual proxy chain before trusting forwarded client IPs |
| Vercel frontend       | `API_ORIGIN`                                                                              | Render HTTPS origin, for example `https://relay-api.onrender.com`, as a build variable        |
| Migration shell       | `DATABASE_URL`                                                                            | Direct Neon PostgreSQL URL with TLS, injected for the migration                               |
| Admin bootstrap shell | `DATABASE_URL`, `JWT_SECRET`, `APP_ORIGIN`, `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Production configuration and one-time account provisioning secrets                            |

Use the stable frontend origin for the assessment. Each preview URL needs a matching API origin policy before browser mutations can work there.

### Enable email delivery

Apply the email-outbox migration before starting the updated API. Verify a sending domain with Resend and create a sending API key. Set the following values on Render or in the protected Compose environment file. Resend uses HTTPS, which works with the standard SMTP ports blocked on Render Free. [Resend send API](https://resend.com/docs/api-reference/emails/send-email) · [Render Free restrictions](https://render.com/docs/free)

| Variable                     | Value                                                           |
| ---------------------------- | --------------------------------------------------------------- |
| `RESEND_API_KEY`             | Server-side sending key stored as a secret                      |
| `EMAIL_FROM`                 | Bare email address on the verified sending domain               |
| `SUPPORT_NOTIFICATION_EMAIL` | Optional inbox for new-ticket and requester-reply notifications |

Leave all three empty to disable email. After configuring a real sender, verify one admin reply and one status change with a controlled test requester address. Configure any provider quota alerts in Resend. Monitor exhausted jobs through `EmailNotification.failedAt` and `lastError` or the API logs.

## Self-host with Compose and Caddy

The checked-in Compose stack can run on a Linux host with Docker, a DNS name, and inbound HTTP and HTTPS. It includes a private PostgreSQL volume, a migration job, separate web and API services, and an optional Caddy HTTPS ingress.

## Configure the host

1. Point the intended DNS record at the host. Open ports 80 and 443 for Caddy. Keep PostgreSQL and Express on the Compose network.
2. Copy `.env.example` to the ignored `.env` and protect its file permissions. Generate strong, separate values for `POSTGRES_PASSWORD` and `JWT_SECRET`. Use URL-safe characters in the database password because Compose interpolates the value into a connection URL.
3. Set `SITE_HOST` to the DNS name and set `APP_ORIGIN` to its exact HTTPS origin with no path. Set `ALLOW_INSECURE_HTTP=false` and `TRUST_PROXY=1` for the single Caddy hop. Recalculate trusted hops if changing the ingress topology, and keep the API reachable only from the trusted proxy or application network.
4. Start the private stack, provision the initial administrator, then enable HTTPS ingress.

```sh
docker compose up --build -d
# Provision the administrator as described in the README.
docker compose --profile edge up -d
docker compose --profile edge ps
docker compose logs migrate
```

Remove any bootstrap environment variables after provisioning. For the assessment submission, provide read access to the GitHub repository and include the public HTTPS URL. Verify `/api/health`, requester registration, admin sign-in, and a complete ticket flow from outside the host.

## Operate the deployment

- Back up the PostgreSQL database and test restores before relying on it for live support. Keep the read/write database endpoint private.
- Run `prisma migrate deploy` before releasing a build with schema changes. Review PostgreSQL logs and `X-Request-Id` when investigating server errors.
- Invalidate all sessions by rotating `JWT_SECRET`. Revoke an individual session by removing its row from PostgreSQL.
- Plan a scheduled deletion of expired session rows for long-running deployments. Login prunes expired sessions for the signing-in account. There is no background janitor in the stack.
- The rate limiter lives in one Express process. Use ingress-level or shared rate limiting before operating multiple API replicas.
- This deployment profile keeps web and API same-origin. When using another platform, preserve that routing contract and set the web build’s `API_ORIGIN` to the internal Express origin.
