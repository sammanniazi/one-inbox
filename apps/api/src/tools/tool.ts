import type { z } from 'zod';
import type { Database } from '../db/database.js';

/** Trusted values supplied by our code, never by the model. */
export interface ToolContext {
  readonly db: Database;
  /** Today in Pakistan, `YYYY-MM-DD`. Passed in so evals can fix the date. */
  readonly today: string;
  /** The message being processed. Null when a tool is called outside one, e.g. over MCP. */
  readonly messageId: number | null;
}

/** One definition per tool, consumed by both the agent loop and the MCP server. */
export interface AgentTool<Output extends z.ZodObject = z.ZodObject> {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: z.ZodObject;
  readonly outputSchema: Output;
  /** Only `create_draft` may be false. */
  readonly readOnly: boolean;
  /** Validates the untrusted input and the result, so every caller gets the same checks. */
  run(context: ToolContext, rawInput: unknown): Promise<z.infer<Output>>;
}

export function defineTool<Input extends z.ZodObject, Output extends z.ZodObject>(
  definition: Omit<AgentTool<Output>, 'inputSchema' | 'run'> & {
    inputSchema: Input;
    execute: (context: ToolContext, input: z.infer<Input>) => Promise<z.input<Output>>;
  },
): AgentTool<Output> {
  const { execute, ...tool } = definition;
  return {
    ...tool,
    async run(context, rawInput) {
      const input = tool.inputSchema.parse(rawInput);
      return tool.outputSchema.parse(await execute(context, input));
    },
  };
}
