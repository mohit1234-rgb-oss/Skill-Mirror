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

export const industryIntelCache = pgTable('industry_intel_cache', {
  careerId: text('career_id').primaryKey(),
  careerTitle: text('career_title').notNull(),
  locationScope: text('location_scope').notNull().default('Global'),
  reportJson: text('report_json').notNull(),
  sourceMode: text('source_mode').notNull(),
  fetchedAt: timestamp('fetched_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const jobListingsCache = pgTable('job_listings_cache', {
  id: text('id').primaryKey(),
  sourceName: text('source_name').notNull(),
  employer: text('employer').notNull(),
  roleTitle: text('role_title').notNull(),
  location: text('location').notNull(),
  jobType: text('job_type').notNull(),
  applyUrl: text('apply_url').notNull(),
  postedAt: text('posted_at').notNull(),
  expiresAt: text('expires_at').notNull(),
  isExpired: integer('is_expired').notNull().default(0),
  lastVerifiedAt: text('last_verified_at').notNull(),
  rawJson: text('raw_json').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

