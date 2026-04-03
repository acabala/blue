# Blue Challenge

A minimal MyOS-like service demonstrating **deterministic multi-timeline Document Session processing** — given the same Blue Document and the same set of Timeline Entries, every session in a document group always converges to the same final state, regardless of which user wrote the entries or when.

## Quick Start

**Prerequisites:** Node.js 20, pnpm, Docker

```bash
# 1. Install dependencies
pnpm install

# 2. Start PostgreSQL
docker compose up -d

# 3. Run database migrations
cd packages/server && pnpm db:migrate && cd ../..

# 4. Start the server  (http://localhost:3000)
cd packages/server && pnpm dev

# 5. Start the frontend  (http://localhost:5173)
cd packages/client && pnpm dev
```

## Running Tests

```bash
# Unit tests (fast, no DB)
cd packages/server && pnpm test:unit

# Integration tests (real PostgreSQL via Testcontainers — requires Docker)
cd packages/server && pnpm test:integration
```

## How It Works

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full design.

### The short version

A **Blue Document** declares one or more `MyOS/MyOS Timeline Channel` contracts. Starting a session creates one `document_session` per channel. All sessions in the group read from **all timelines** referenced by the document and apply entries in a deterministic order — so they always converge to identical state.

Four things make this deterministic:

1. **Canonical ordering** — entries are merged across timelines and sorted by `(created_at, timeline_id, sequence_number)`. Every session uses the same sort, so they process the same events in the same order.
2. **Pessimistic locking** — `SELECT … FOR UPDATE` on the session row means only one worker processes a session at a time.
3. **Per-timeline epoch cursor** — `processed_epochs` is a JSONB map of `{ timelineId: lastProcessedSeqNum }`. Updated atomically with the new state. On rollback it stays unchanged, so a retry re-processes from the same point.
4. **Pure function** — `documentProcessor.processDocument(doc, event)` is deterministic. Same inputs always produce the same output.

## API

All endpoints except `/api/auth/*` require `Authorization: Bearer <token>`.

```
POST   /api/auth/signup                 Create account       { email, password }
POST   /api/auth/signin                 Sign in              { email, password }

GET    /api/timelines                   List your timelines
POST   /api/timelines                   Create timeline      { name, description? }
GET    /api/timelines/:id               Get timeline
PUT    /api/timelines/:id               Update timeline      { name?, description? }
DELETE /api/timelines/:id               Delete timeline (transitions all linked sessions to error)
GET    /api/timelines/:id/entries       List entries
POST   /api/timelines/:id/entries       Add entry            { entryYaml: string }

POST   /api/sessions/start              Start sessions       { documentYaml: string }
GET    /api/sessions/:id                Session + processing log
GET    /api/sessions/group/:groupId     All sessions for a document group
POST   /api/sessions/:id/process        Manual catch-up trigger
```

## Example: multi-user document

Create one timeline per user, then start a shared session referencing both:

```yaml
type: MyOS/Document Session Bootstrap
contracts:
  aliceFeed:
    type: MyOS/MyOS Timeline Channel
    timelineId: "<alice-timeline-id>"
  bobFeed:
    type: MyOS/MyOS Timeline Channel
    timelineId: "<bob-timeline-id>"
```

This creates two sessions — one per channel. When either Alice or Bob appends an entry to their timeline, **both sessions advance** and converge to identical state. The UI shows a convergence indicator when all sessions in the group reach the same step.

## Real-time Updates

The server emits WebSocket events via socket.io after each processing batch commits:

- `session:updated` — new status and current state
- `session:log-entry` — each processed entry with state before/after

The frontend subscribes per document group and patches the TanStack Query cache directly — no polling.

## Project Structure

```
packages/
  server/   Express + Drizzle ORM + PostgreSQL
  client/   React + Vite + TanStack Query + Tailwind
  shared/   Zod schemas shared between server and client
docs/
  ARCHITECTURE.md
```
