import { FindOwnerInput, FindOwnerOutput } from '@one-inbox/shared';
import { sql } from 'drizzle-orm';
import { owners } from '../db/schema/index.js';
import { byName, byPhone, byValue, preferExact, toResult } from './matching.js';
import { defineTool } from './tool.js';

export const findOwner = defineTool({
  name: 'find_owner',
  description:
    'Look up a plot owner. Uses the first key given, in this order: owner_id, membership_no, phone, name. ' +
    'Compare the returned owner_id with the owner_id from find_plot to check who owns the plot. ' +
    'name_match "similar" means the spelling differs: accept it only if the plot or another detail confirms it. ' +
    'result "ambiguous" means several owners match: ask the sender, never pick one yourself.',
  inputSchema: FindOwnerInput,
  outputSchema: FindOwnerOutput,
  readOnly: true,
  async execute({ db }, { owner_id, membership_no, phone, name }) {
    const match =
      owner_id !== null ? byValue(owners.id, owner_id)
      : membership_no !== null ? byValue(owners.membershipNo, membership_no.toUpperCase())
      : phone !== null ? byPhone(owners.phone, phone)
      // The schema guarantees a name when there is no other key.
      : byName(owners.name, name!);
    const rows = await db
      .select({
        owner_id: owners.id,
        membership_no: owners.membershipNo,
        name: owners.name,
        phone_last4: sql<string>`right(${owners.phone}, 4)`,
        name_match: match.nameMatch,
      })
      .from(owners)
      .where(match.where)
      .orderBy(match.orderBy, owners.id);
    const { summary, shown } = toResult(preferExact(rows));
    return { ...summary, owners: shown };
  },
});
