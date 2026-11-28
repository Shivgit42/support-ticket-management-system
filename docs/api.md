# REST API

The base path is `/api`. Local browser and API-client examples use `http://localhost:3000/api`. Use the deployed HTTPS origin in production.

## Request and response conventions

- Send JSON as `Content-Type: application/json`. Every POST, PATCH, or DELETE requires an `Origin` equal to `APP_ORIGIN`, including requests from CLI clients.
- Sign in or register first and retain the returned session cookie. The browser uses same-origin cookie transport. The API credentials are never present in the JSON response.
- Successful responses generally return `{ "data": ... }`. Ticket listing also includes `meta`. A successful DELETE or logout returns HTTP 204.
- JSON errors have `{ "error": { "code": "...", "message": "..." } }`. Validation errors also include `issues`, an array of `{ "field": "...", "message": "..." }`.
- `X-Request-Id` ties a response to a server-side error. Authenticated responses are marked `Cache-Control: no-store`.

## Endpoints

| Method and path               | Access         | Body or behavior                                                                 | Success |
| ----------------------------- | -------------- | -------------------------------------------------------------------------------- | ------- |
| GET `/health`                 | Public         | Confirms that Express can query PostgreSQL                                       | 200     |
| POST `/auth/register`         | Public         | `name`, `email`, `password`. Creates a requester account and session             | 201     |
| POST `/auth/login`            | Public         | `email`, `password`. Sets a new session cookie                                   | 200     |
| GET `/auth/me`                | Signed in      | Current `id`, `name`, `email`, and `role`                                        | 200     |
| POST `/auth/logout`           | Public         | Revokes the supplied session when valid and clears its cookie                    | 204     |
| GET `/tickets`                | Signed in      | Requester’s own tickets or all active tickets for admin                          | 200     |
| GET `/tickets/stats`          | Signed in      | `total`, `byStatus`, and `byPriority` counts within the caller’s scope           | 200     |
| POST `/tickets`               | Requester      | `title`, `description`, `category`, `priority`. The server sets owner and status | 201     |
| GET `/tickets/{id}`           | Owner or admin | Ticket with `owner`, chronological `comments`, and `activity`                    | 200     |
| PATCH `/tickets/{id}`         | Owner          | Any of `title`, `description`, `category`, or `priority`. Ticket must be open    | 200     |
| DELETE `/tickets/{id}`        | Owner          | Soft-deletes an open ticket                                                      | 204     |
| POST `/tickets/{id}/comments` | Owner or admin | `body`. Stores the reply and associates the authenticated author                 | 201     |
| PATCH `/admin/tickets/{id}`   | Admin          | `status`, `priority`, or both. Applies the transition rules below                | 200     |

`{id}` is a UUID. Ticket creation returns a `Location` header. Each ticket also has a human-readable sequence number shown as `RLY-0001` in the interface. Ticket and comment timestamps are ISO 8601 strings. A ticket, comment, or activity author has response fields `id`, `name`, and `role`.

### List query

| Parameter  | Values                                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------ |
| `q`        | Up to 100 characters. Searches ticket title, description or exact reference. Admins can also match requester names |
| `status`   | `OPEN`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`                                                                        |
| `priority` | `LOW`, `MEDIUM`, `HIGH`, `URGENT`                                                                                  |
| `category` | `ACCOUNT`, `BILLING`, `TECHNICAL`, `FEATURE_REQUEST`, `OTHER`                                                      |
| `sort`     | `newest` (default), `oldest`, `updated`, `priority`                                                                |
| `page`     | 1–10,000. Defaults to 1                                                                                            |
| `pageSize` | 1–50. Defaults to 10                                                                                               |

`meta` contains `page`, `pageSize`, `total`, and `totalPages`. Filters combine with AND. Search treats percent and underscore as literal characters.

### Validation and status codes

Account names are 2–80 characters. New passwords require at least 12 characters and at most 72 UTF-8 bytes. Ticket subjects are 5–140 characters, descriptions are 10–5,000 characters, and replies are 1–2,000 characters. Text is trimmed except for passwords. Unknown fields, malformed IDs, and empty patches are rejected.

The allowed transitions are `OPEN → IN_PROGRESS | RESOLVED`, `IN_PROGRESS → OPEN | RESOLVED`, `RESOLVED → OPEN | CLOSED`, and `CLOSED → OPEN`. Repeating current values succeeds idempotently.

| Status | Examples                                                                                        |
| ------ | ----------------------------------------------------------------------------------------------- |
| 400    | Invalid fields, malformed JSON, invalid UUIDs                                                   |
| 401    | Invalid credentials, or missing, expired, forged, or revoked session                            |
| 403    | Wrong role or disallowed request origin                                                         |
| 404    | Missing ticket, ticket outside the caller’s scope, or unknown route                             |
| 409    | Duplicate email, disallowed transition, or attempted edit/deletion after the ticket leaves Open |
| 413    | JSON payload exceeds 40 KB                                                                      |
| 415    | Unsupported request encoding or character set                                                   |
| 429    | Too many authentication attempts                                                                |
| 500    | Unexpected server failure                                                                       |
| 503    | Database readiness check failed                                                                 |

### CLI example

The following POSIX shell example reads credentials from a local `credentials.json` file with `email` and `password` fields and creates a private cookie jar. Avoid storing either in Git.

```sh
umask 077
curl -fsS -c cookies.txt http://localhost:3000/api/auth/login \
  -H 'Origin: http://localhost:3000' -H 'Content-Type: application/json' \
  --data-binary @credentials.json
curl -fsS -b cookies.txt 'http://localhost:3000/api/tickets?status=OPEN&sort=priority'
curl -fsS -X POST -b cookies.txt http://localhost:3000/api/auth/logout \
  -H 'Origin: http://localhost:3000'
```
