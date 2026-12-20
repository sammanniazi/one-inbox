import { z } from 'zod';
import { TOOLS } from './registry.js';

type JsonSchema = { [key: string]: unknown };

/** Every nested schema, so the checks cover create_draft's per-department fields too. */
function* nestedSchemas(node: unknown): Generator<JsonSchema> {
  if (Array.isArray(node)) {
    for (const item of node) yield* nestedSchemas(item);
  } else if (node && typeof node === 'object') {
    yield node as JsonSchema;
    for (const child of Object.values(node)) yield* nestedSchemas(child);
  }
}

describe('TOOLS', () => {
  it('registers each tool once, with a description', () => {
    expect(TOOLS.map((tool) => tool.name)).toEqual([
      'find_plot', 'find_owner', 'find_dealer', 'find_customer', 'get_dues', 'get_payments', 'create_draft',
    ]);
    for (const tool of TOOLS) expect(tool.description.length).toBeGreaterThan(40);
  });

  it('allows only create_draft to write', () => {
    expect(TOOLS.filter((tool) => !tool.readOnly).map((tool) => tool.name)).toEqual(['create_draft']);
  });

  it.each(['find_owner', 'find_dealer', 'find_customer'])('%s asks for names in English letters, as stored', (name) => {
    const tool = TOOLS.find((t) => t.name === name);
    const keys = Object.entries(tool?.inputSchema.shape ?? {}).filter(([key]) => key.endsWith('name'));
    expect(keys.length).toBeGreaterThan(0);
    for (const [, schema] of keys) expect((schema as z.ZodType).description).toMatch(/English letters/);
  });

  it.each(TOOLS.map((tool) => [tool.name, tool] as const))(
    '%s has an input schema OpenAI strict mode accepts', (_name, tool) => {
      const schema = z.toJSONSchema(tool.inputSchema, { io: 'input' });
      expect(schema.type).toBe('object');
      for (const node of nestedSchemas(schema)) {
        // Not supported by strict mode; length limits are checked by Zod only.
        for (const keyword of ['oneOf', 'minLength', 'maxLength']) expect(node).not.toHaveProperty(keyword);
        if (node.type !== 'object') continue;
        expect(node.additionalProperties).toBe(false);
        expect(new Set(node.required as string[])).toEqual(new Set(Object.keys(node.properties as object)));
      }
    },
  );
});
