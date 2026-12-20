import { normalizePhone } from '@one-inbox/shared';
import { eq, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

const MAX_MATCHES = 10;
/** Accepts "Zubair Ahmad" for "Zubair Ahmed", but not "Ahmed Raza" for "Asif Raza" (0.40). */
const MIN_SIMILARITY = 0.45;

type NameMatch = 'exact' | 'similar' | null;
interface Match {
  where: SQL;
  nameMatch: SQL<NameMatch>;
  /** Best match first. */
  orderBy: SQL;
}

export function byValue(column: AnyPgColumn, value: string | number): Match {
  return { where: eq(column, value), nameMatch: sql<NameMatch>`null::text`, orderBy: sql`${column}` };
}

/** A number we cannot read matches nothing, rather than falling back to a weaker key. */
export function byPhone(column: AnyPgColumn, phone: string): Match {
  const normalized = normalizePhone(phone);
  const match = byValue(column, normalized ?? '');
  return normalized ? match : { ...match, where: sql`false` };
}

export function byName(column: AnyPgColumn, rawName: string): Match {
  const name = rawName.replace(/\s+/g, ' ');
  const exact = sql`lower(${column}) = lower(${name})`;
  const similarity = sql`similarity(${column}, ${name})`;
  return {
    // `%` lets Postgres use the trigram index; the threshold then narrows the result.
    where: sql`(${exact} or (${column} % ${name} and ${similarity} >= ${MIN_SIMILARITY}))`,
    nameMatch: sql<NameMatch>`case when ${exact} then 'exact' else 'similar' end`,
    orderBy: sql`${similarity} desc`,
  };
}

/** Similar names only matter when nobody has exactly that name. */
export function preferExact<T extends { name_match: NameMatch }>(rows: T[]): T[] {
  const exact = rows.filter((row) => row.name_match === 'exact');
  return exact.length > 0 ? exact : rows;
}

export function toResult<T>(rows: T[]) {
  const total = rows.length;
  const result = total === 0 ? 'not_found' : total === 1 ? 'found' : 'ambiguous';
  return { summary: { result, total_matches: total } as const, shown: rows.slice(0, MAX_MATCHES) };
}
