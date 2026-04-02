# Blue Challenge

A minimal MyOS-like service demonstrating **deterministic Document Session processing** — given the same Blue Document and the same sequence of Timeline Entries, every session always converges to the same final state.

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

# Integration tests (spins up a real PostgreSQL via Testcontainers — requires Docker)
cd packages/server && pnpm test:integration
```

## How It Works

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for a full description of the system design, data model, and the four-pillar determinism guarantee.

### The short version

1. **Timeline entries** get a gapless `sequence_number` via `MAX+1` inside a serialised transaction — so all sessions agree on event order.
2. **`SELECT … FOR UPDATE`** on the session row prevents two workers from processing the same session concurrently.
3. **Epoch cursor** (`current_epoch`) tracks the last processed entry. If a transaction rolls back, the epoch stays unchanged — the next call re-processes from the same point and reaches the same state.
4. **`documentProcessor.processDocument(doc, event)`** is a pure function — same inputs always produce the same output.

## API

```
GET    /api/timelines                   List timelines
POST   /api/timelines                   Create timeline
GET    /api/timelines/:id               Get timeline
GET    /api/timelines/:id/entries       List entries
POST   /api/timelines/:id/entries       Add entry  { entryYaml: string }

POST   /api/sessions/start              Start sessions  { documentYaml: string }
GET    /api/sessions/:id                Session + processing history
GET    /api/sessions/group/:gid         All sessions for a document group
POST   /api/sessions/:id/process        Manual catch-up trigger
```

All requests use the header `X-User-Id: <uuid>` to identify the caller. The server defaults to a fixed dev user (`00000000-0000-0000-0000-000000000001`) if the header is omitted.

## Project Structure

```
packages/
  server/   Express + Drizzle ORM + PostgreSQL (Pragmatic DDD)
  client/   React + Vite + TanStack Query + Tailwind
  shared/   Zod schemas shared between server and client
docs/
  ARCHITECTURE.md
```

## Example Document YAML

```yaml
type: MyOS/Document Session Bootstrap
contracts:
  ownerChannel:
    type: MyOS/MyOS Timeline Channel
    timelineId: "<your-timeline-uuid>"
```

Create timelines first (via the UI or API), then paste their IDs into the document. Starting a session creates one session per channel and begins processing timeline entries automatically.
