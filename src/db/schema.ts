import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const appUsers = pgTable("app_users", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull().default("Zeitlotse Benutzer"),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  passwordHash: text("password_hash"),
  timezone: text("timezone").notNull().default("Europe/Berlin"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const workSchedules = pgTable("work_schedules", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => appUsers.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  validFrom: date("valid_from", { mode: "string" }).notNull(),
  validUntil: date("valid_until", { mode: "string" }),
  mondayMinutes: integer("monday_minutes").notNull().default(0),
  tuesdayMinutes: integer("tuesday_minutes").notNull().default(0),
  wednesdayMinutes: integer("wednesday_minutes").notNull().default(0),
  thursdayMinutes: integer("thursday_minutes").notNull().default(0),
  fridayMinutes: integer("friday_minutes").notNull().default(0),
  saturdayMinutes: integer("saturday_minutes").notNull().default(0),
  sundayMinutes: integer("sunday_minutes").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("work_schedules_user_valid_from_unique").on(table.userId, table.validFrom),
  index("work_schedules_user_validity_idx").on(table.userId, table.validFrom, table.validUntil),
  check("work_schedules_validity_check", sql`${table.validUntil} IS NULL OR ${table.validUntil} > ${table.validFrom}`),
  check("work_schedules_nonnegative_minutes", sql`${table.mondayMinutes} >= 0 AND ${table.tuesdayMinutes} >= 0 AND ${table.wednesdayMinutes} >= 0 AND ${table.thursdayMinutes} >= 0 AND ${table.fridayMinutes} >= 0 AND ${table.saturdayMinutes} >= 0 AND ${table.sundayMinutes} >= 0`),
]);

export const workdays = pgTable("workdays", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => appUsers.id, { onDelete: "cascade" }),
  localDate: date("local_date", { mode: "string" }).notNull(),
  scheduleId: uuid("schedule_id").references(() => workSchedules.id, { onDelete: "set null" }),
  targetMinutes: integer("target_minutes").notNull(),
  actualMinutes: integer("actual_minutes").notNull().default(0),
  balanceMinutes: integer("balance_minutes").notNull().default(0),
  status: text("status").notNull().default("open"),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("workdays_user_date_unique").on(table.userId, table.localDate),
  uniqueIndex("workdays_id_user_unique").on(table.id, table.userId),
  index("workdays_user_date_idx").on(table.userId, table.localDate),
  check("workdays_minutes_nonnegative", sql`${table.targetMinutes} >= 0 AND ${table.actualMinutes} >= 0`),
  check("workdays_status_closed_at_check", sql`(${table.status} = 'open' AND ${table.closedAt} IS NULL) OR (${table.status} = 'closed' AND ${table.closedAt} IS NOT NULL)`),
]);

export const timeEntries = pgTable("time_entries", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => appUsers.id, { onDelete: "cascade" }),
  workdayId: uuid("workday_id").notNull(),
  entryType: text("entry_type").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  source: text("source").notNull().default("manual"),
  idempotencyKey: uuid("idempotency_key").notNull(),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ columns: [table.workdayId, table.userId], foreignColumns: [workdays.id, workdays.userId], name: "time_entries_workday_user_fk" }).onDelete("cascade"),
  uniqueIndex("time_entries_user_idempotency_unique").on(table.userId, table.idempotencyKey),
  index("time_entries_user_start_idx").on(table.userId, table.startsAt),
  index("time_entries_workday_idx").on(table.workdayId, table.startsAt),
  uniqueIndex("one_open_work_interval_per_user").on(table.userId).where(sql`${table.entryType} = 'work' AND ${table.endsAt} IS NULL`),
  check("time_entries_valid_interval", sql`${table.endsAt} IS NULL OR ${table.endsAt} > ${table.startsAt}`),
]);

export const absences = pgTable("absences", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => appUsers.id, { onDelete: "cascade" }),
  absenceType: text("absence_type").notNull(),
  startsOn: date("starts_on", { mode: "string" }).notNull(),
  endsOn: date("ends_on", { mode: "string" }).notNull(),
  partialCreditMinutes: integer("partial_credit_minutes"),
  status: text("status").notNull().default("confirmed"),
  idempotencyKey: uuid("idempotency_key").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("absences_user_idempotency_unique").on(table.userId, table.idempotencyKey),
  index("absences_user_dates_idx").on(table.userId, table.startsOn, table.endsOn),
  check("absences_valid_dates", sql`${table.endsOn} >= ${table.startsOn}`),
  check("absences_partial_credit_nonnegative", sql`${table.partialCreditMinutes} IS NULL OR ${table.partialCreditMinutes} >= 0`),
]);

export const schoolDayTemplates = pgTable("school_day_templates", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => appUsers.id, { onDelete: "cascade" }),
  weekday: smallint("weekday").notNull(),
  validFrom: date("valid_from", { mode: "string" }).notNull(),
  validUntil: date("valid_until", { mode: "string" }),
  creditMinutes: integer("credit_minutes").notNull().default(480),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("school_day_templates_user_validity_idx").on(table.userId, table.validFrom, table.validUntil),
  check("school_templates_weekday_check", sql`${table.weekday} BETWEEN 1 AND 7`),
  check("school_templates_validity_check", sql`${table.validUntil} IS NULL OR ${table.validUntil} > ${table.validFrom}`),
  check("school_templates_credit_nonnegative", sql`${table.creditMinutes} >= 0`),
]);

export const schoolDays = pgTable("school_days", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => appUsers.id, { onDelete: "cascade" }),
  localDate: date("local_date", { mode: "string" }).notNull(),
  status: text("status").notNull(),
  creditMinutes: integer("credit_minutes").notNull().default(480),
  templateId: uuid("template_id").references(() => schoolDayTemplates.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex("school_days_user_date_unique").on(table.userId, table.localDate),
  check("school_days_status_check", sql`${table.status} IN ('scheduled', 'attended', 'cancelled')`),
  check("school_days_credit_nonnegative", sql`${table.creditMinutes} >= 0`),
  check("school_days_cancelled_zero_credit", sql`${table.status} <> 'cancelled' OR ${table.creditMinutes} = 0`),
]);

export const ledgerEntries = pgTable("ledger_entries", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => appUsers.id, { onDelete: "cascade" }),
  workdayId: uuid("workday_id").notNull(),
  entryType: text("entry_type").notNull(),
  amountMinutes: integer("amount_minutes").notNull(),
  sourceKey: text("source_key").notNull(),
  reversesEntryId: uuid("reverses_entry_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  foreignKey({ columns: [table.workdayId, table.userId], foreignColumns: [workdays.id, workdays.userId], name: "ledger_entries_workday_user_fk" }).onDelete("restrict"),
  foreignKey({ columns: [table.reversesEntryId], foreignColumns: [table.id], name: "ledger_entries_reversal_fk" }).onDelete("restrict"),
  uniqueIndex("ledger_entries_user_source_unique").on(table.userId, table.sourceKey),
  index("ledger_entries_user_created_idx").on(table.userId, table.createdAt),
]);

export const auditEvents = pgTable("audit_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => appUsers.id, { onDelete: "cascade" }),
  actorUserId: uuid("actor_user_id").references(() => appUsers.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id"),
  reason: text("reason"),
  details: jsonb("details").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("audit_events_user_created_idx").on(table.userId, table.createdAt)]);
