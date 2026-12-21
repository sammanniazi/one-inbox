import { type Department, DEPARTMENT_NAMES } from './enums.js';

type Json = Record<string, unknown>;
const asObject = (value: unknown): Json => (value !== null && typeof value === 'object' ? (value as Json) : {});
const pkr = (value: unknown) => `Rs ${Number(value).toLocaleString('en-PK')}`;

/** Plain-English names for the agent's tool calls, so staff can follow what it checked. */
export function stepLabel(tool: string, rawInput: unknown): string {
  const input = asObject(rawInput);
  const by = (...keys: string[]) => keys.map((key) => input[key]).find((value) => typeof value === 'string');
  switch (tool) {
    case 'find_plot':
      return input.code ? `Look up plot ${String(input.code)}` : `Search Block ${String(input.block ?? '?')} plots`;
    case 'find_owner':
      return `Check the owner${by('name') ? `, ${by('name')}` : ''}`;
    case 'find_dealer':
      return `Check the dealer${by('agency_name', 'agent_name') ? `, ${by('agency_name', 'agent_name')}` : ''}`;
    case 'find_customer':
      return `Check for an existing customer${by('name') ? `, ${by('name')}` : ''}`;
    case 'get_dues':
      return 'Check what is due';
    case 'get_payments':
      return 'Check payments received';
    case 'create_draft': {
      const department = asObject(input.record).department as Department | undefined;
      return department && DEPARTMENT_NAMES[department] ? `Draft for ${DEPARTMENT_NAMES[department]}` : 'Draft a record';
    }
    default:
      return tool.replaceAll('_', ' ');
  }
}

/** One short line saying what a tool call found. */
export function stepDetail({ tool, output: rawOutput, error }: { tool: string; output?: unknown; error?: string }): string | null {
  if (error) return 'Did not work, trying again';
  const output = asObject(rawOutput);
  const first = (key: string) => asObject((output[key] as unknown[] | undefined)?.[0]);
  if (output.result === 'not_found') return 'No match';
  if (output.result === 'ambiguous') return `${String(output.total_matches)} possible matches`;
  switch (tool) {
    case 'find_plot': {
      const plot = first('plots');
      return plot.code ? `${String(plot.size_marla)} marla, ${String(plot.status).toLowerCase()}, ${pkr(plot.price_pkr)}` : null;
    }
    case 'find_owner':
      return nullable(first('owners').name);
    case 'find_dealer':
      return nullable(first('dealers').agency_name);
    case 'find_customer':
      return nullable(first('customers').name);
    case 'get_dues':
      if (output.result === 'due') return `${pkr(output.total_outstanding_pkr)} outstanding`;
      return output.result === 'clear' ? 'Nothing due' : 'No installment plan';
    case 'get_payments':
      return output.result === 'found' ? `${String(output.total_matches)} on record` : 'None on record';
    case 'create_draft':
      if (output.result !== 'created') return 'Needs a fix, trying again';
      return output.status === 'NEEDS_INFO' ? 'Has a question for the sender' : 'Ready for review';
    default:
      return null;
  }
}

const nullable = (value: unknown): string | null => (typeof value === 'string' ? value : null);
