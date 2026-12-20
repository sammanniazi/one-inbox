import { FindCustomerInput, FindCustomerOutput } from '@one-inbox/shared';
import { sql } from 'drizzle-orm';
import { customers } from '../db/schema/index.js';
import { byName, byPhone, preferExact, toResult } from './matching.js';
import { defineTool } from './tool.js';

export const findCustomer = defineTool({
  name: 'find_customer',
  description:
    'Look up an existing lead or customer who does not own a plot, by phone, or by name when no phone was given. ' +
    'result "not_found" is normal and means a new lead: continue with customer_id null, do not ask the sender. ' +
    '"ambiguous" means several customers match: leave customer_id null unless another detail settles it.',
  inputSchema: FindCustomerInput,
  outputSchema: FindCustomerOutput,
  readOnly: true,
  async execute({ db }, { phone, name }) {
    // The schema guarantees a name when there is no phone.
    const match = phone !== null ? byPhone(customers.phone, phone) : byName(customers.name, name!);
    const rows = await db
      .select({
        customer_id: customers.id,
        name: customers.name,
        kind: customers.kind,
        phone_last4: sql<string | null>`right(${customers.phone}, 4)`,
        name_match: match.nameMatch,
      })
      .from(customers)
      .where(match.where)
      .orderBy(match.orderBy, customers.id);
    const { summary, shown } = toResult(preferExact(rows));
    return { ...summary, customers: shown };
  },
});
