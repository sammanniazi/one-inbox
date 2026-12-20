import { timingSafeEqual } from 'node:crypto';
import { All, Controller, Inject, Req, Res } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { eq } from 'drizzle-orm';
import type { Request, Response } from 'express';
import { z, ZodError } from 'zod';
import { RateLimiter } from '../common/rate-limit.js';
import { pakistanToday } from '../agent/agent.js';
import type { Database } from '../db/database.js';
import { draftRecords, inboundMessages } from '../db/schema/index.js';
import { InboxService } from '../inbox/inbox.service.js';
import { TOOLS } from '../tools/registry.js';

const SubmitInput = z.strictObject({
  text: z.string().min(1).max(10_000).describe('The message exactly as received (WhatsApp, SMS, email body or transcript).'),
  sender: z.string().max(200).nullable().describe('Phone or email of the sender, if known.'),
});

function tokenMatches(header: string | undefined, expected: string): boolean {
  const given = Buffer.from(header?.match(/^Bearer\s+(.+)$/i)?.[1] ?? '');
  const want = Buffer.from(expected);
  return given.length === want.length && timingSafeEqual(given, want);
}

/**
 * The agent's tools as an MCP server (Streamable HTTP, stateless). The lookup tools are the
 * exact definitions the agent uses. Writes go only through submit_message, which runs the
 * full agent and leaves drafts for staff review: nothing here can approve.
 */
@Controller('mcp')
export class McpController {
  // submit_message runs the paid model, so even a valid token gets a budget.
  private readonly limiter = new RateLimiter(60, 60_000);

  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(InboxService) private readonly inbox: InboxService,
  ) {}

  @All()
  async handle(@Req() req: Request, @Res() res: Response) {
    const expected = process.env.MCP_TOKEN?.trim();
    if (!expected) return res.status(503).json({ error: 'MCP is disabled: set MCP_TOKEN' });
    if (!tokenMatches(req.headers.authorization, expected)) return res.status(401).json({ error: 'Bad or missing bearer token' });
    this.limiter.check(`mcp:${req.ip}`);

    const server = this.buildServer();
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  }

  buildServer(): McpServer {
    const server = new McpServer({ name: 'one-inbox', version: '1.0.0' });
    const context = { db: this.db, today: pakistanToday(), messageId: null };

    for (const tool of TOOLS.filter((t) => t.readOnly)) {
      server.registerTool(
        tool.name,
        { description: tool.description, inputSchema: tool.inputSchema, annotations: { readOnlyHint: true } },
        async (args: unknown) => {
          try {
            const output = await tool.run(context, args);
            return { content: [{ type: 'text' as const, text: JSON.stringify(output, null, 2) }] };
          } catch (error) {
            // Argument errors help the caller fix the call; anything else stays in the server log.
            const text = error instanceof ZodError ? `Invalid arguments: ${error.message}` : 'The tool failed. Try again later.';
            if (!(error instanceof ZodError)) console.error('MCP tool error', error);
            return { isError: true, content: [{ type: 'text' as const, text }] };
          }
        },
      );
    }

    server.registerTool(
      'submit_message',
      {
        description:
          'Send an inbound message (WhatsApp, SMS, email text) to the One Inbox agent. It looks up plots, owners, dealers and dues, ' +
          'then creates DRAFT records for staff to review. Returns the drafts. Nothing is approved or saved as final.',
        inputSchema: SubmitInput,
        annotations: { readOnlyHint: false, destructiveHint: false },
      },
      async (args: z.infer<typeof SubmitInput>) => {
        const { id } = await this.inbox.create({ channel: 'TEXT', sender: args.sender, senderName: null, text: args.text });
        const deadline = Date.now() + 90_000;
        let status = 'QUEUED';
        while (Date.now() < deadline) {
          const [row] = await this.db.select({ status: inboundMessages.status, note: inboundMessages.agentNote }).from(inboundMessages).where(eq(inboundMessages.id, id));
          status = row.status;
          if (!['QUEUED', 'PROCESSING'].includes(status)) break;
          await new Promise((r) => setTimeout(r, 1000));
        }
        const drafts = await this.db
          .select({ id: draftRecords.id, department: draftRecords.department, status: draftRecords.status, summary: draftRecords.summary, followUpQuestion: draftRecords.followUpQuestion, fields: draftRecords.fields, flags: draftRecords.flags })
          .from(draftRecords)
          .where(eq(draftRecords.messageId, id));
        return { content: [{ type: 'text' as const, text: JSON.stringify({ messageId: id, status, drafts }, null, 2) }] };
      },
    );
    return server;
  }
}
