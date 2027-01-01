import { pgTable, serial, text, timestamp, varchar } from "drizzle-orm/pg-core";
import { users } from "./auth.js";

export const projects = pgTable("projects", {
	id: serial("id").primaryKey(),
	name: varchar("name", { length: 255 }).notNull().unique("projects_name_key"),
	description: text("description").notNull(),
	// Who made it. None for a row from before the column.
	createdBy: text("created_by").references(() => users.id, { onDelete: "restrict" }),
	createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
