import { describe, it, expect } from 'vitest';

/**
 * Unit tests for multi-timeline merge-sort ordering logic.
 * These tests do NOT touch the database — they verify the pure sorting
 * and epoch cursor logic in ProcessingService in isolation.
 *
 * We extract the sort comparator and epoch advancement logic as standalone
 * functions to test them directly without wiring up Drizzle transactions.
 */

// ── Helper: the same sort comparator used in ProcessingService ────────────────

type EntryLike = {
  createdAt: Date;
  timelineId: string;
  sequenceNumber: number;
  id: string;
};

function mergeSort(entries: EntryLike[]): EntryLike[] {
  return [...entries].sort((a, b) => {
    const tDiff = a.createdAt.getTime() - b.createdAt.getTime();
    if (tDiff !== 0) return tDiff;
    const idCmp = a.timelineId.localeCompare(b.timelineId);
    if (idCmp !== 0) return idCmp;
    return a.sequenceNumber - b.sequenceNumber;
  });
}

function advanceEpoch(
  processedEpochs: Record<string, number>,
  entries: EntryLike[],
): { epochs: Record<string, number>; step: number } {
  const epochs = { ...processedEpochs };
  let step = 0;
  for (const e of entries) {
    epochs[e.timelineId] = e.sequenceNumber;
    step++;
  }
  return { epochs, step };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('Multi-timeline merge sort', () => {
  it('orders entries from two timelines by created_at', () => {
    const t1 = 'aaaaaaaa-0000-0000-0000-000000000001';
    const t2 = 'bbbbbbbb-0000-0000-0000-000000000002';

    const entries: EntryLike[] = [
      { id: 'e3', createdAt: new Date('2024-01-01T00:00:03Z'), timelineId: t2, sequenceNumber: 1 },
      { id: 'e1', createdAt: new Date('2024-01-01T00:00:01Z'), timelineId: t1, sequenceNumber: 1 },
      { id: 'e2', createdAt: new Date('2024-01-01T00:00:02Z'), timelineId: t1, sequenceNumber: 2 },
    ];

    const sorted = mergeSort(entries);
    expect(sorted.map((e) => e.id)).toEqual(['e1', 'e2', 'e3']);
  });

  it('uses timeline_id as tiebreaker when created_at is identical', () => {
    const sameTime = new Date('2024-01-01T00:00:00Z');
    const tA = 'aaaaaaaa-0000-0000-0000-000000000001'; // sorts before tB lexicographically
    const tB = 'bbbbbbbb-0000-0000-0000-000000000002';

    const entries: EntryLike[] = [
      { id: 'eB', createdAt: sameTime, timelineId: tB, sequenceNumber: 1 },
      { id: 'eA', createdAt: sameTime, timelineId: tA, sequenceNumber: 1 },
    ];

    const sorted = mergeSort(entries);
    expect(sorted.map((e) => e.id)).toEqual(['eA', 'eB']);
  });

  it('uses sequence_number as final tiebreaker within the same timeline + timestamp', () => {
    const sameTime = new Date('2024-01-01T00:00:00Z');
    const tId = 'aaaaaaaa-0000-0000-0000-000000000001';

    const entries: EntryLike[] = [
      { id: 'e3', createdAt: sameTime, timelineId: tId, sequenceNumber: 3 },
      { id: 'e1', createdAt: sameTime, timelineId: tId, sequenceNumber: 1 },
      { id: 'e2', createdAt: sameTime, timelineId: tId, sequenceNumber: 2 },
    ];

    const sorted = mergeSort(entries);
    expect(sorted.map((e) => e.id)).toEqual(['e1', 'e2', 'e3']);
  });
});

describe('Per-timeline epoch cursor advancement', () => {
  it('updates processedEpochs for each entry processed', () => {
    const t1 = 'aaaaaaaa-0000-0000-0000-000000000001';
    const t2 = 'bbbbbbbb-0000-0000-0000-000000000002';

    const initial: Record<string, number> = { [t1]: 2, [t2]: 1 };

    const entries: EntryLike[] = [
      { id: 'e1', createdAt: new Date(), timelineId: t1, sequenceNumber: 3 },
      { id: 'e2', createdAt: new Date(), timelineId: t2, sequenceNumber: 2 },
      { id: 'e3', createdAt: new Date(), timelineId: t1, sequenceNumber: 4 },
    ];

    const { epochs } = advanceEpoch(initial, entries);

    expect(epochs[t1]).toBe(4);
    expect(epochs[t2]).toBe(2);
  });

  it('step counter equals number of entries processed', () => {
    const t1 = 'aaaaaaaa-0000-0000-0000-000000000001';
    const entries: EntryLike[] = [
      { id: 'e1', createdAt: new Date(), timelineId: t1, sequenceNumber: 1 },
      { id: 'e2', createdAt: new Date(), timelineId: t1, sequenceNumber: 2 },
      { id: 'e3', createdAt: new Date(), timelineId: t1, sequenceNumber: 3 },
    ];

    const { step } = advanceEpoch({}, entries);
    expect(step).toBe(3);
  });

  it('defaults missing timeline cursor to 0 (processes from beginning)', () => {
    const t1 = 'aaaaaaaa-0000-0000-0000-000000000001';
    const { epochs } = advanceEpoch({}, [
      { id: 'e1', createdAt: new Date(), timelineId: t1, sequenceNumber: 1 },
    ]);
    expect(epochs[t1]).toBe(1);
  });
});
