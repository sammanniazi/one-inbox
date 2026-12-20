import { sql } from 'drizzle-orm';
import { bigint, check, timestamp, type AnyPgColumn } from 'drizzle-orm/pg-core';

export const id = () => bigint({ mode: 'number' }).primaryKey().generatedAlwaysAsIdentity();
/** Foreign-key column type matching `id()`. */
export const ref = (name: string) => bigint(name, { mode: 'number' });
/** Integer rupees. bigint because a few crore-sized totals overflow int4. */
export const pkr = (name: string) => bigint(name, { mode: 'number' });
export const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const phoneFormat = (name: string, column: AnyPgColumn) =>
  check(`${name}_phone_format`, sql`${column} ~ '^03[0-9]{2}-[0-9]{7}$'`);
