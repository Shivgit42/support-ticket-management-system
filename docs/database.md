# PostgreSQL design

```mermaid
erDiagram
    USER ||--o{ SESSION : authenticates
    USER ||--o{ TICKET : owns
    USER ||--o{ COMMENT : writes
    USER ||--o{ ACTIVITY : performs
    TICKET ||--o{ COMMENT : contains
    TICKET ||--o{ ACTIVITY : records
    ACTIVITY ||--o| EMAIL_NOTIFICATION : queues
```

| Model              | Design                                                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| User               | UUID identity, unique normalized email, bcrypt hash, constrained User or Admin role                                                                    |
| Session            | UUID referenced by the JWT, user foreign key, creation time and indexed expiry. User deletion cascades to sessions                                     |
| Ticket             | UUID for API routes, unique sequence-backed human reference, category, priority, status, UTC timestamps, owner foreign key and nullable deletion time  |
| Comment            | UUID, ordering sequence, ticket and author foreign keys, text and timestamp                                                                            |
| Activity           | UUID, ordering sequence, constrained event type, ticket and actor foreign keys, JSON details and timestamp                                             |
| Email notification | One outbox row per email-eligible activity, an indexed delivery time, a worker lease, attempt count, and timestamps for acceptance or terminal failure |

Prisma defines PostgreSQL enums, uniqueness, foreign keys, string limits, and indexes in `apps/api/prisma/schema.prisma`. Ticket indexes support owner visibility and filtering by active state, status, priority and category. Per-ticket indexes support chronological replies and deterministic activity order. References intentionally allow gaps because PostgreSQL sequences advance even when transactions fail.

Ticket, comment and activity relations restrict physical deletion of referenced rows. A ticket soft-delete keeps its evidence and adds a deletion event. Ordinary API queries exclude deleted rows. Prisma transactions use a repeatable snapshot for list counts and detail reads. Write transactions acquire a PostgreSQL row lock on the visible ticket before checking the current state, preventing two triage requests from both recording a single transition.

## Event reliability

The service emits `TICKET_CREATED`, `TICKET_UPDATED`, `STATUS_CHANGED`, `COMMENT_ADDED`, `TICKET_RESOLVED`, and `TICKET_DELETED`. The activity handler uses the same Prisma transaction client that made the business change. A failed activity write causes a failed request and rolls back ticket or comment changes. Activity details include changed fields, priority or status transitions, and comment IDs. Keeping comment text in the comment row avoids duplicating customer messages.

Eligible email notifications enter the outbox in the same transaction as their activity. An API worker claims each job with a PostgreSQL row lock and a one-minute lease, then releases the database connection before calling Resend. A crash leaves the job eligible when its lease expires. Logs identify terminal jobs by ID and error code.

Provider errors retry with exponential backoff, up to five attempts. Numeric provider retry delays take precedence when longer. Accepted and exhausted jobs retain their outcome for inspection. Resend's 24-hour idempotency window limits duplicate submissions if Resend accepts a request before the worker can record success. A retry after that window can still duplicate a delivery. The `sentAt` timestamp represents provider acceptance. Inbox delivery and bounce events require separate provider tracking. [PostgreSQL row locking](https://www.postgresql.org/docs/current/sql-select.html) · [Resend idempotency](https://resend.com/docs/dashboard/emails/idempotency-keys)

The worker resumes pending jobs when the API starts and schedules future attempts while it is running. On hosts that sleep, retries wait for the service to wake. An idle queue makes no scheduled database queries. Review failed jobs and reconcile provider records before replaying them.

Search uses parameterized case-insensitive substring matching. Pagination uses an offset with a stable number tie-breaker. A growing queue could benefit from PostgreSQL trigram indexes, cursor pagination, and separate paginated conversation and activity endpoints.
