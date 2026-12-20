import { sql } from 'drizzle-orm';
import { check, index, numeric, pgTable, text } from 'drizzle-orm/pg-core';
import { createdAt, id, phoneFormat, pkr, ref } from './columns.js';
import { customerKind, plotStatus } from './enums.js';

export const blocks = pgTable('blocks', {
  id: id(),
  code: text().notNull().unique(),
  name: text().notNull(),
});

export const owners = pgTable(
  'owners',
  {
    id: id(),
    membershipNo: text('membership_no').notNull().unique(),
    name: text().notNull(),
    phone: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('owners_name_trgm_idx').using('gin', t.name.op('gin_trgm_ops')),
    index('owners_phone_idx').on(t.phone),
    phoneFormat('owners', t.phone),
  ],
);

export const dealers = pgTable(
  'dealers',
  {
    id: id(),
    agencyName: text('agency_name').notNull().unique(),
    agentName: text('agent_name').notNull(),
    phone: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('dealers_agency_name_trgm_idx').using('gin', t.agencyName.op('gin_trgm_ops')),
    index('dealers_agent_name_trgm_idx').using('gin', t.agentName.op('gin_trgm_ops')),
    index('dealers_phone_idx').on(t.phone),
    phoneFormat('dealers', t.phone),
  ],
);

/** Leads and customers who do not (yet) own a plot. */
export const customers = pgTable(
  'customers',
  {
    id: id(),
    kind: customerKind().notNull().default('LEAD'),
    name: text().notNull(),
    phone: text().unique(),
    email: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index('customers_name_trgm_idx').using('gin', t.name.op('gin_trgm_ops')),
    phoneFormat('customers', t.phone),
  ],
);

export const plots = pgTable(
  'plots',
  {
    id: id(),
    code: text().notNull().unique(),
    blockId: ref('block_id').notNull().references(() => blocks.id),
    sizeMarla: numeric('size_marla', { mode: 'number' }).notNull(),
    pricePkr: pkr('price_pkr').notNull(),
    status: plotStatus().notNull().default('AVAILABLE'),
    ownerId: ref('owner_id').references(() => owners.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('plots_block_size_status_idx').on(t.blockId, t.sizeMarla, t.status),
    index('plots_owner_idx').on(t.ownerId),
    check('plots_positive_values', sql`${t.sizeMarla} > 0 and ${t.pricePkr} > 0`),
  ],
);
