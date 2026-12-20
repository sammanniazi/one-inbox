import { FindDealerInput, FindDealerOutput } from '@one-inbox/shared';
import { sql } from 'drizzle-orm';
import { dealers } from '../db/schema/index.js';
import { byName, byPhone, preferExact, toResult } from './matching.js';
import { defineTool } from './tool.js';

export const findDealer = defineTool({
  name: 'find_dealer',
  description:
    'Look up a property dealer. Uses the first key given, in this order: phone, agency_name, agent_name. ' +
    'For "Rehmat Estate - Imran" pass both names, then check that the returned agent_name matches. ' +
    'name_match "similar" means the spelling differs. ' +
    'result "ambiguous" means several dealers match: ask the sender, never pick one yourself. ' +
    '"not_found" means the dealer is not registered: leave dealer_id null.',
  inputSchema: FindDealerInput,
  outputSchema: FindDealerOutput,
  readOnly: true,
  async execute({ db }, { phone, agency_name, agent_name }) {
    const match =
      phone !== null ? byPhone(dealers.phone, phone)
      : agency_name !== null ? byName(dealers.agencyName, agency_name)
      // The schema guarantees an agent name when there is no other key.
      : byName(dealers.agentName, agent_name!);
    const rows = await db
      .select({
        dealer_id: dealers.id,
        agency_name: dealers.agencyName,
        agent_name: dealers.agentName,
        phone_last4: sql<string>`right(${dealers.phone}, 4)`,
        name_match: match.nameMatch,
      })
      .from(dealers)
      .where(match.where)
      .orderBy(match.orderBy, dealers.id);
    const { summary, shown } = toResult(preferExact(rows));
    return { ...summary, dealers: shown };
  },
});
