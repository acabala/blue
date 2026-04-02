import { pgTable, uuid, varchar, text, bigint, jsonb, timestamp, uniqueIndex, index, primaryKey } from 'drizzle-orm/pg-core';

// 1. users
export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: varchar('password_hash', { length: 255 }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// 2. timelines - append-only event streams owned by a user
export const timelines = pgTable('timelines', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerId: uuid('owner_id').notNull().references(() => users.id),
  name: varchar('name', { length: 255 }).notNull(),
  description: text('description'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('idx_timelines_owner').on(table.ownerId),
]);

// 3. timeline_entries - events written into timeline (append-only)
// sequence_number is per-timeline monotonic, assigned via MAX+1 in serialized tx
export const timelineEntries = pgTable('timeline_entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  timelineId: uuid('timeline_id').notNull().references(() => timelines.id),
  sequenceNumber: bigint('sequence_number', { mode: 'number' }).notNull(),
  entryData: jsonb('entry_data').notNull(),
  blueId: varchar('blue_id', { length: 128 }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('uq_entries_timeline_seq').on(table.timelineId, table.sequenceNumber),
  index('idx_entries_timeline_seq').on(table.timelineId, table.sequenceNumber),
]);

// 4. document_sessions - Blue Document being processed
// One session per channel in the document. Keyed by sessionId, owned by timeline owner.
export const documentSessions = pgTable('document_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  documentGroupId: varchar('document_group_id', { length: 128 }).notNull(),
  channelName: varchar('channel_name', { length: 255 }).notNull(),
  timelineId: uuid('timeline_id').references(() => timelines.id, { onDelete: 'set null' }),
  ownerId: uuid('owner_id').notNull().references(() => users.id),
  sourceDocument: text('source_document').notNull(),
  currentState: jsonb('current_state').notNull(),
  currentEpoch: bigint('current_epoch', { mode: 'number' }).notNull().default(0),
  processedEpochs: jsonb('processed_epochs').notNull().default({}),
  lockVersion: bigint('lock_version', { mode: 'number' }).notNull().default(0),
  status: varchar('status', { length: 32 }).notNull().default('initialized'),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('idx_sessions_group').on(table.documentGroupId),
  index('idx_sessions_timeline').on(table.timelineId),
  index('idx_sessions_status').on(table.status),
]);

// 5. session_processing_log - audit trail of every state transition
export const sessionProcessingLog = pgTable('session_processing_log', {
  id: uuid('id').defaultRandom().primaryKey(),
  sessionId: uuid('session_id').notNull().references(() => documentSessions.id),
  epoch: bigint('epoch', { mode: 'number' }).notNull(),
  entryId: uuid('entry_id').references(() => timelineEntries.id),
  stateBefore: jsonb('state_before').notNull(),
  stateAfter: jsonb('state_after').notNull(),
  triggeredEvents: jsonb('triggered_events'),
  processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('uq_processing_log_session_epoch').on(table.sessionId, table.epoch),
  index('idx_processing_log_session').on(table.sessionId, table.epoch),
]);

// 6. document_group_timelines — all timelines referenced by a document group
export const documentGroupTimelines = pgTable('document_group_timelines', {
  documentGroupId: varchar('document_group_id', { length: 128 }).notNull(),
  timelineId: uuid('timeline_id').notNull().references(() => timelines.id, { onDelete: 'cascade' }),
  channelName: varchar('channel_name', { length: 255 }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.documentGroupId, table.timelineId] }),
  index('idx_dgt_group').on(table.documentGroupId),
  index('idx_dgt_timeline').on(table.timelineId, table.documentGroupId),
]);
