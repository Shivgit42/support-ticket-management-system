# Implementation checklist

The official assessment is three pages and lists 27 November 2026 as its submission deadline. The workspace was empty on inspection. There was no existing code, dependency configuration, or Git repository to retain.

## Architecture before implementation

- `apps/web` holds the Next.js App Router, user and admin screens, TanStack Query, and reusable form and UI components. Browser traffic uses a same-origin API prefix forwarded to Express.
- `apps/api` owns the REST API. Routes handle HTTP concerns, services implement authorization and business rules, and Prisma owns PostgreSQL access.
- `packages/contracts` holds shared Zod input schemas and the ticket status transition table.
- PostgreSQL stores users, revocable JWT sessions, tickets, comments, and immutable activity rows. A ticket belongs to one user. Comments and activity reference both their ticket and author. Ticket deletion hides the row while preserving its history. Public registration always creates a regular user.
- Activity and eligible email outbox rows share the business change transaction. The email worker makes provider calls after commit.
- User edits and deletion are limited to open tickets. Admins triage across users. The supported transitions are Open → In progress or Resolved, In progress → Open or Resolved, Resolved → Open or Closed, and Closed → Open.

## Requirements and phases

| Phase      | Requirements                                                                               | State                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 1          | Read all assignment pages, inspect repository, map requirements and design the application | Completed                                                                                                                                      |
| 2          | Separate Next.js and Express workspaces, Prisma migration, environment and controlled seed | Completed. Migration applied to PostgreSQL development and test databases                                                                      |
| 3          | Registration, login, JWT, role enforcement and cookie handling                             | Completed. API and browser authentication checks passed                                                                                        |
| 4          | Ticket CRUD, ownership, status tracking, search, sorting, filtering and pagination         | Completed. PostgreSQL API tests exercised permissions, access and queue queries                                                                |
| 5          | Comments, transactional events and persistent timeline                                     | Completed. Tested event order, attribution and rollback when activity storage fails                                                            |
| 6          | Administrator triage across requesters, status/priority updates and dashboard statistics   | Completed. Exercised through API and browser                                                                                                   |
| 7          | Responsive requester and administrator UI, forms and query states                          | Completed. Inspected desktop and mobile layouts after browser tests                                                                            |
| 8          | Unit, PostgreSQL integration, Playwright, security and production build                    | Completed. 17 unit and API tests passed in Linux, with desktop and mobile browser regression coverage                                          |
| 9          | README, REST API, database explanation, containers, deployment setup and coverage          | Completed. Full Compose stack built and ran, the demo seed worked, and Caddy configuration validated                                           |
| Submission | GitHub source repository and public live deployment URL                                    | Source release prepared for the configured GitHub repository. Public hosting is pending approval                                               |
| Optional   | Email notifications                                                                        | Implemented with a transactional outbox and Resend. Verified with PostgreSQL and a loopback HTTP provider. Live sender verification is pending |
| Optional   | In-app notification inbox                                                                  | Not implemented                                                                                                                                |

The assessment evaluates problem solving, architecture, REST and database design, authentication and authorization, security and error handling, documentation, and testing. The README and coverage report will connect those criteria to implementation and test evidence.
