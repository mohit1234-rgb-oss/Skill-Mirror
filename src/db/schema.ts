import { integer, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  role: text('role').notNull().default('student'),
  college: text('college').notNull().default(''),
  department: text('department').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const aiGuidanceLogs = pgTable('ai_guidance_logs', {
  id: serial('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  assistantMode: text('assistant_mode').notNull(),
  careerId: text('career_id').notNull().default(''),
  prompt: text('prompt').notNull(),
  responseMode: text('response_mode').notNull(),
  modelUsed: text('model_used').notNull(),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const careerMatchSnapshots = pgTable('career_match_snapshots', {
  id: text('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  topCareerId: text('top_career_id').notNull(),
  topScore: integer('top_score').notNull(),
  snapshotJson: text('snapshot_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
