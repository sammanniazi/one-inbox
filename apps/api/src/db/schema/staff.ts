import { sql } from 'drizzle-orm';
import { check, pgTable, text } from 'drizzle-orm/pg-core';
import { createdAt, id } from './columns.js';
import { department, staffRole } from './enums.js';

export const staffUsers = pgTable(
  'staff_users',
  {
    id: id(),
    email: text().notNull().unique(),
    name: text().notNull(),
    passwordHash: text('password_hash').notNull(),
    role: staffRole().notNull(),
    /** Null only for the clerk (role ADMIN), who gathers details for every department. */
    department: department(),
    createdAt: createdAt(),
  },
  (t) => [
    check('staff_users_department_matches_role', sql`(${t.role} = 'ADMIN') = (${t.department} is null)`),
  ],
);
