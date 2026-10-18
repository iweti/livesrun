import {
  pgTable,
  text,
  timestamp,
  boolean,
  integer,
  doublePrecision,
  primaryKey,
  index,
  jsonb,
  uniqueIndex,
  bigint,
} from 'drizzle-orm/pg-core';
import type { ActiveInterval } from '@livesrun/core';
export const user = pgTable('users', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean().notNull().default(false),
  image: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
export const session = pgTable(
  'sessions',
  {
    id: text().primaryKey(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    token: text().notNull().unique(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    ipAddress: text(),
    userAgent: text(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (t) => [index('sessions_user_idx').on(t.userId)],
);
export const account = pgTable('accounts', {
  id: text().primaryKey(),
  accountId: text().notNull(),
  providerId: text().notNull(),
  userId: text()
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text(),
  refreshToken: text(),
  idToken: text(),
  accessTokenExpiresAt: timestamp({ withTimezone: true }),
  refreshTokenExpiresAt: timestamp({ withTimezone: true }),
  scope: text(),
  password: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
export const verification = pgTable('verifications', {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
export const profiles = pgTable('profiles', {
  userId: text()
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  handle: text().notNull().unique(),
  bio: text().notNull().default(''),
  role: text({ enum: ['athlete', 'admin'] })
    .notNull()
    .default('athlete'),
  suspended: boolean().notNull().default(false),
  adultAcceptedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  termsVersion: text().notNull().default('2026-10-17'),
});
export const invites = pgTable('invites', {
  hash: text().primaryKey(),
  email: text().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  consumedAt: timestamp({ withTimezone: true }),
  claimedBy: text(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
export const activities = pgTable(
  'activities',
  {
    id: text().primaryKey(),
    ownerId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    sport: text({ enum: ['run', 'walk'] }).notNull(),
    startedAt: timestamp({ withTimezone: true }).notNull(),
    endedAt: timestamp({ withTimezone: true }),
    status: text({ enum: ['recording', 'finished'] })
      .notNull()
      .default('recording'),
    visibility: text({ enum: ['private', 'followers', 'community'] })
      .notNull()
      .default('private'),
    caption: text().notNull().default(''),
    distanceMeters: integer().notNull().default(0),
    durationSeconds: integer().notNull().default(0),
    paceSecondsPerKm: integer(),
    speedKmh: doublePrecision(),
    hasGaps: boolean().notNull().default(false),
    intervals: jsonb().$type<ActiveInterval[]>().notNull().default([]),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('activity_owner_time_idx').on(t.ownerId, t.startedAt),
    index('activity_feed_idx').on(t.startedAt, t.id),
  ],
);
export const trackPoints = pgTable(
  'track_points',
  {
    activityId: text()
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),
    seq: integer().notNull(),
    segment: integer().notNull(),
    latitude: doublePrecision().notNull(),
    longitude: doublePrecision().notNull(),
    timestamp: doublePrecision().notNull(),
    accuracy: doublePrecision().notNull(),
  },
  (t) => [primaryKey({ columns: [t.activityId, t.seq] })],
);
export const follows = pgTable(
  'follows',
  {
    followerId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    followingId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    status: text({ enum: ['pending', 'approved'] })
      .notNull()
      .default('pending'),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.followerId, t.followingId] })],
);
export const likes = pgTable(
  'likes',
  {
    activityId: text()
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.activityId, t.userId] })],
);
export const comments = pgTable(
  'comments',
  {
    id: text().primaryKey(),
    activityId: text()
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    body: text().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('comment_activity_idx').on(t.activityId, t.createdAt)],
);
export const blocks = pgTable(
  'blocks',
  {
    blockerId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    blockedId: text()
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] })],
);
export const reports = pgTable('reports', {
  id: text().primaryKey(),
  reporterId: text()
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  targetType: text({ enum: ['activity', 'comment', 'profile'] }).notNull(),
  targetId: text().notNull(),
  reason: text().notNull(),
  status: text({ enum: ['open', 'resolved'] })
    .notNull()
    .default('open'),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
export const audit = pgTable('audit', {
  id: text().primaryKey(),
  actorId: text().references(() => user.id, { onDelete: 'set null' }),
  action: text().notNull(),
  targetId: text().notNull(),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});
export const rateLimits = pgTable('rate_limits', {
  key: text().primaryKey(),
  count: integer().notNull(),
  resetAt: timestamp({ withTimezone: true }).notNull(),
});

export const rateLimit = pgTable('auth_rate_limits', {
  id: text().primaryKey(),
  key: text().notNull().unique(),
  count: integer().notNull(),
  lastRequest: bigint({ mode: 'number' }).notNull(),
});
