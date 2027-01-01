import {
	boolean,
	index,
	integer,
	pgTable,
	serial,
	text,
	timestamp,
	varchar,
} from "drizzle-orm/pg-core";

// Better Auth's core tables (users, sessions, accounts, verifications) with the
// columns its configuration in packages/auth/src/auth.ts maps to, and the
// access groups an admin gives users.

const createdAt = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).defaultNow().notNull();

export const accessGroups = pgTable("access_groups", {
	id: serial("id").primaryKey(),
	name: varchar("name", { length: 100 }).notNull().unique("access_groups_name_key"),
	// Keys of PERMISSIONS in @repo/domain. One the code no longer has opens nothing.
	permissions: text("permissions").array().notNull(),
	createdAt: createdAt(),
});

export const users = pgTable("users", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	email: text("email").notNull().unique("users_email_key"),
	emailVerified: boolean("email_verified").default(false).notNull(),
	image: text("image"),
	role: text("role").default("user").notNull(),
	// A blocked account keeps its row and history but cannot sign in.
	blocked: boolean("blocked").default(false).notNull(),
	// None opens nothing. A group that has accounts cannot be deleted.
	accessGroupId: integer("access_group_id").references(() => accessGroups.id, {
		onDelete: "restrict",
	}),
	createdAt: createdAt(),
	updatedAt: updatedAt(),
});

export const sessions = pgTable(
	"sessions",
	{
		id: text("id").primaryKey(),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		token: text("token").notNull().unique("sessions_token_key"),
		ipAddress: text("ip_address"),
		userAgent: text("user_agent"),
		userId: text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [index("sessions_user_id_idx").on(table.userId)],
);

export const accounts = pgTable(
	"accounts",
	{
		id: text("id").primaryKey(),
		accountId: text("account_id").notNull(),
		providerId: text("provider_id").notNull(),
		userId: text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		accessToken: text("access_token"),
		refreshToken: text("refresh_token"),
		idToken: text("id_token"),
		accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
		refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
		scope: text("scope"),
		password: text("password"),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [index("accounts_user_id_idx").on(table.userId)],
);

export const verifications = pgTable(
	"verifications",
	{
		id: text("id").primaryKey(),
		identifier: text("identifier").notNull(),
		value: text("value").notNull(),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
	},
	(table) => [index("verifications_identifier_idx").on(table.identifier)],
);

// What a program reaches the REST API with, as the account it belongs to. Only
// the key's SHA-256 is kept: it is 32 random bytes, so there is nothing to guess.
export const apiKeys = pgTable(
	"api_keys",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		name: varchar("name", { length: 80 }).notNull(),
		hash: text("hash").notNull().unique("api_keys_hash_key"),
		// The key's last four characters, to tell keys apart.
		last4: text("last4").notNull(),
		createdAt: createdAt(),
		lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
		// A revoked key keeps its row, so an admin sees what it was and when it was used.
		revokedAt: timestamp("revoked_at", { withTimezone: true }),
	},
	(table) => [index("api_keys_user_id_idx").on(table.userId)],
);
