# Architecture

## Overview

A minimal MyOS-like service that guarantees **deterministic Document Session processing**: given the same Blue Document and the same set of Timeline Entries, every session in a document group always converges to the same final state — regardless of concurrent writes, retries, or partial failures.

```
┌─────────────┐     POST /timelines/:id/entries
│   Client    │──────────────────────────────────────────┐
└──────┬──────┘                                          │
       │  WebSocket (socket.io)                          ▼
       │  session:updated                    ┌────────────────────────┐
       │  session:log-entry                  │      Express API       │
       └─────────────────────────────────────│                        │
                                             │  TimelineService       │
                                             │    appendEntry()       │
                                             │    processSessionsFor  │
                                             │    DocumentGroups()    │
                                             └──────────┬─────────────┘
                                                        │
                                                        ▼
                                             ┌────────────────────────┐
                                             │      PostgreSQL        │
                                             │                        │
                                             │  users                 │
                                             │  timelines             │
                                             │  timeline_entries      │
                                             │  document_group_       │
                                             │    timelines           │
                                             │  document_sessions     │
                                             │  session_processing_   │
                                             │    log                 │
                                             └────────────────────────┘
```

---

## Data Model

### `timelines`
Append-only event stream owned by a user.

### `timeline_entries`
One row per event. `sequence_number` is per-timeline monotonic, assigned inside a transaction that locks the parent `timelines` row before computing `MAX(sequence_number) + 1`. This prevents gaps under concurrent writes.

```
UNIQUE(timeline_id, sequence_number)
```

### `document_group_timelines`
Maps a document group to all timelines it references. Created when sessions are started. Used to fan out processing when any timeline in the group receives a new entry.

```
PRIMARY KEY(document_group_id, timeline_id)
```

`ON DELETE CASCADE` — when a timeline is deleted, its routing rows are removed automatically. The application queries this table *before* the delete to find affected sessions and mark them as error.

### `document_sessions`
One row per channel in a Blue Document. Tracks processing state.

| Column | Purpose |
|---|---|
| `document_group_id` | Groups sessions that share the same document |
| `channel_name` | The name of the contract (e.g. `aliceFeed`) |
| `timeline_id` | The channel's own timeline. Nullable — set to null when the timeline is deleted |
| `current_epoch` | Step counter: total entries processed across all timelines |
| `processed_epochs` | JSONB map `{ timelineId: lastProcessedSeqNum }` — per-timeline cursor |
| `lock_version` | Incremented on every committed state update |
| `status` | `initialized` → `idle` → `error` |

### `session_processing_log`
Immutable audit trail. One row per processed entry, recording state before and after.

```
UNIQUE(session_id, epoch)  ← exactly-once processing invariant
```

---

## Deterministic Processing

### Canonical ordering

All sessions in a document group read from **all timelines** referenced by the document. Entries are merged and sorted by:

```
(created_at ASC, timeline_id ASC, sequence_number ASC)
```

- `created_at` is set by PostgreSQL at insert time — consistent, not client-controlled
- `timeline_id` UUID breaks ties for entries inserted in the same microsecond
- `sequence_number` is the final tiebreaker within a single timeline

Every session applies the same sort and feeds entries into the same pure function — so they always reach identical state.

### Pessimistic locking

Before processing, the session row is exclusively locked:

```sql
SELECT ... FROM document_sessions WHERE id = $1 FOR UPDATE
```

Concurrent `processSession` calls for the same session queue here. When the second call acquires the lock, `processed_epochs` has already advanced — it finds nothing pending and exits. No double-apply, no coordination needed outside the DB.

### Per-timeline epoch cursor

`processed_epochs` tracks the last-processed sequence number per timeline:

```json
{ "alice-timeline-id": 3, "bob-timeline-id": 7 }
```

Processing fetches only entries newer than each cursor:

```sql
SELECT * FROM timeline_entries
WHERE timeline_id = $1 AND sequence_number > $2
```

The cursor and the new document state are committed in the **same transaction**. On rollback, `processed_epochs` stays unchanged — the next call re-processes from the same point and produces the same result.

### Pure function

`documentProcessor.processDocument(doc, event)` is deterministic:

```
f(stateN, entryN+1) → stateN+1   always
```

Same document state + same event = same output. No randomness, no external I/O. This is what makes the other three guarantees meaningful.

---

## Flow

### Starting sessions

```
POST /sessions/start { documentYaml }
  │
  ├─ Parse YAML → extract MyOS Timeline Channel contracts
  ├─ Verify all referenced timelines exist
  ├─ documentProcessor.initializeDocument() → epoch 0 state
  ├─ INSERT document_group_timelines (one row per channel)
  └─ INSERT document_sessions × channels
       └─ INSERT session_processing_log (epoch 0, init record)
```

### Processing on new entry

```
POST /timelines/:id/entries { entryYaml }
  │
  ├─ Lock timeline row (FOR UPDATE)
  ├─ SELECT MAX(sequence_number) + 1
  ├─ INSERT timeline_entries
  └─ processSessionsForDocumentGroups(timelineId)
       │
       ├─ SELECT sessions JOIN document_group_timelines
       │    WHERE timeline_id = ? AND status != 'error'
       └─ for each session:
            processSession(sessionId)
              │
              ├─ BEGIN TRANSACTION
              ├─ SELECT session FOR UPDATE
              ├─ SELECT timelines for this document group
              ├─ For each timeline: SELECT entries WHERE seq > processed_epochs[id]
              ├─ Merge + sort by (created_at, timeline_id, sequence_number)
              ├─ For each entry:
              │    deserialize → resolve → processDocument()
              │    INSERT session_processing_log
              ├─ UPDATE document_sessions (epoch++, processed_epochs, state, lock_version++)
              └─ COMMIT
                   └─ emit session:updated + session:log-entry via socket.io
```

---

## Failure Modes

| Scenario | Behaviour |
|---|---|
| **Crash mid-processing** | Transaction rolls back. `processed_epochs` unchanged. Next trigger re-processes from same point. Idempotent. |
| **Two concurrent workers, same session** | Second `FOR UPDATE` blocks. When unblocked, cursor has advanced — no entries pending, exits immediately. No double-apply. |
| **Timeline deleted mid-session** | `invalidateSessionsForTimeline` marks all sessions in affected groups as `error` before the delete. Processing skips errored sessions. |
| **Concurrent catch block vs. successful commit** | Error update uses `WHERE status != 'idle'` — won't overwrite a session that committed successfully between the rollback and the catch block. |
| **Entry on T2 must advance session owned by T1** | Fan-out queries `document_group_timelines` to find all groups containing T2, then processes all non-errored sessions in those groups. |

---

## Multi-User Session Flow

```mermaid
sequenceDiagram
    participant Alice
    participant API
    participant DB as PostgreSQL
    participant ProcA as processSession(A)
    participant ProcB as processSession(B)
    participant Bob

    Note over Alice,Bob: 1. Start sessions from shared document

    Alice->>API: POST /sessions/start { channelA: T1, channelB: T2 }
    API->>DB: Verify T1, T2 exist
    API->>DB: documentProcessor.initializeDocument() → epoch 0
    API->>DB: INSERT document_group_timelines (T1, T2)
    API->>DB: INSERT session A (owner: Alice, channel: T1)
    API->>DB: INSERT session B (owner: Bob, channel: T2)

    Note over Alice,Bob: 2. Alice writes an entry to her timeline

    Alice->>API: POST /timelines/T1/entries { entryYaml }
    API->>DB: SELECT T1 FOR UPDATE
    API->>DB: INSERT entry (seq=1)
    API->>DB: Find sessions in groups containing T1 → [A, B]

    par Process session A
        API->>ProcA: processSession(A)
        ProcA->>DB: SELECT session A FOR UPDATE
        ProcA->>DB: SELECT entries WHERE seq > 0 (from T1, T2)
        ProcA->>DB: Sort by (created_at, timeline_id, seq)
        ProcA->>DB: processDocument(state, entry) → new state
        ProcA->>DB: INSERT processing_log (epoch=1)
        ProcA->>DB: UPDATE session A (epoch=1, cursor={T1:1})
        ProcA->>DB: COMMIT
    and Process session B
        API->>ProcB: processSession(B)
        ProcB->>DB: SELECT session B FOR UPDATE
        ProcB->>DB: SELECT entries WHERE seq > 0 (from T1, T2)
        ProcB->>DB: processDocument(state, entry) → new state
        ProcB->>DB: INSERT processing_log (epoch=1)
        ProcB->>DB: UPDATE session B (epoch=1, cursor={T1:1})
        ProcB->>DB: COMMIT
    end

    Note over Alice,Bob: Both sessions at epoch 1, identical state ✓

    Note over Alice,Bob: 3. Bob writes an entry concurrently

    Bob->>API: POST /timelines/T2/entries { entryYaml }
    API->>DB: SELECT T2 FOR UPDATE
    API->>DB: INSERT entry (seq=1)
    API->>DB: Find sessions → [A, B], trigger processing

    Note over ProcA,ProcB: Each session picks up the new T2 entry,<br/>merges with existing T1 entries via canonical sort,<br/>processes only entries past its per-timeline cursor,<br/>and converges to the same final state.
```

---

## Rejected Alternatives

### Why not event sourcing?

Event sourcing stores every state change as an immutable event and reconstructs current state by replaying the full log. The Blue Document processor already provides `f(state, entry) → state` — combining this with event sourcing would mean two layers of event replay with no clear benefit. The processing log already serves as an immutable audit trail and the epoch cursor provides replay safety. Full event sourcing would add complexity (snapshots, compaction, projection rebuilds) without solving a problem we actually have.

### Why not CQRS?

Command Query Responsibility Segregation separates write and read models. Our system has one write path (append entry → process sessions) and one read path (get session state + log). The read and write shapes are nearly identical — the session row *is* the read model. CQRS would require maintaining a separate read projection, adding eventual consistency concerns and operational overhead for a domain that doesn't have different read/write scaling characteristics.

### Why not optimistic concurrency with retry?

Optimistic concurrency (read version → process → write if version unchanged → retry on conflict) avoids holding locks during processing. We considered this but rejected it because:

1. **Wasted work on retry**: if the document processor is slow, a conflicting commit means re-reading state, re-fetching entries, and re-processing — all thrown away. With pessimistic locking, the second caller waits briefly, then finds nothing pending and exits immediately. No wasted computation.
2. **Retry storms**: under high contention (many entries arriving for the same session), optimistic retries can cascade — each retry re-processes an ever-growing batch while new entries keep arriving. Pessimistic locking is self-regulating: contention means waiting, not retrying.
3. **Simpler correctness reasoning**: with `FOR UPDATE`, the invariant is straightforward — at most one transaction modifies a session at any time. With optimistic retries, correctness depends on the retry logic being exactly right (max retries, backoff, idempotency of side effects).

### Why PostgreSQL `created_at` as primary ordering key?

Timeline entries from different timelines need a total order. The options considered:

| Approach | Pros | Cons |
|---|---|---|
| **Client timestamp** | Reflects user's perceived time | Untrustworthy — clock skew, manipulation, timezone issues. Two clients can disagree by seconds or more |
| **PostgreSQL `now()` at insert** | Consistent within a single PG instance, monotonic within a transaction, microsecond precision | Not monotonic across PG nodes in a cluster |
| **Global sequence (single counter)** | Perfect total order | Serialisation bottleneck — every entry across all timelines must go through one counter |

We chose **PostgreSQL `now()`** with `(created_at, timeline_id, sequence_number)` as the composite sort key. The rationale:

- **Single-node consistency**: with one PostgreSQL instance, `now()` is monotonically non-decreasing within a session. Two concurrent transactions can see the same `now()` value, but the `timeline_id` UUID and `sequence_number` tiebreakers make the composite key a strict total order.
- **No contention**: unlike a global sequence, each timeline's `sequence_number` is independent. `created_at` provides cross-timeline ordering without any shared counter.
- **Microsecond precision is sufficient**: at our scale, entries arriving within the same microsecond are rare. When they do, the tiebreakers produce a deterministic (if arbitrary) order — and since all sessions use the same sort, they still converge.

**When this breaks**: in a multi-node PostgreSQL setup (e.g., logical replication), `now()` on node A and node B can diverge. At that point, you'd need either (a) a centralized timestamp service, (b) a hybrid logical clock, or (c) routing all writes for a document group to the same node. This is documented as a known limitation of the single-node architecture.

---

## Trade-offs

### Synchronous processing vs. message queue

Processing runs synchronously inside the HTTP request that appends the entry. Simple and sufficient at challenge scale. In production, replacing the synchronous call with **SQS FIFO messages** (`MessageGroupId = sessionId`) would decouple write latency from processing time. The determinism guarantee lives entirely in the database — the delivery mechanism is interchangeable.

### Pessimistic locking vs. optimistic concurrency

`FOR UPDATE` blocks concurrent workers for the same session. This prioritises correctness over throughput — a session processes one batch at a time. At higher write rates, sharding sessions across dedicated workers (one worker owns one session) would eliminate lock contention without changing the correctness model.

### Sequence number via MAX+1 vs. SEQUENCE

Assigning `sequence_number` via `MAX + 1` inside a locked transaction is slightly slower than a PostgreSQL `SEQUENCE`. The trade-off: `SEQUENCE` can produce gaps on rollback. Gaps would break the epoch cursor — a gap looks like a pending entry that never arrives. `MAX + 1` is gap-free by construction.
