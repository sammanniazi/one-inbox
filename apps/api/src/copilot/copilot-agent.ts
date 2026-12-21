import { AbstractAgent, type BaseEvent, EventType, type Message, type RunAgentInput } from '@ag-ui/client';
import { randomUUID } from 'node:crypto';
import { HttpException } from '@nestjs/common';
import { Observable } from 'rxjs';
import { z } from 'zod';
import { describeError, pakistanToday, safeJson } from '../agent/agent.js';
import type { ChatMessage, LlmClient, ToolSpec } from '../agent/llm.js';
import type { SessionUser } from '../auth/session.js';
import { COPILOT_PROMPT, renderWorkspace } from './copilot-prompt.js';
import { COPILOT_TOOLS, type CopilotContext, type CopilotServices, type CopilotTool, describeRecord } from './copilot-tools.js';
import { type ChatUpload, readUpload } from './upload-token.js';
import { WorkspaceSession } from './workspace-session.js';

const MAX_STEPS = 8;
/** Older turns are dropped; the screen state carries what still matters. */
const MAX_USER_TURNS = 10;

const toolSpec = ({ name, description, inputSchema }: CopilotTool): ToolSpec => {
  const { $schema: _ignored, ...parameters } = z.toJSONSchema(inputSchema, { io: 'input' });
  return { name, description, parameters };
};
const SPECS = COPILOT_TOOLS.map(toolSpec);
const TOOL_BY_NAME = new Map(COPILOT_TOOLS.map((tool) => [tool.name, tool]));

export interface CopilotAgentDeps extends CopilotServices {
  readonly llm: LlmClient;
}

/** The chat copilot as an AG-UI agent: our own tool loop, streamed as events. Bound to one signed-in user. */
export class CopilotAgent extends AbstractAgent {
  constructor(
    private deps: CopilotAgentDeps,
    private user: SessionUser,
  ) {
    super({ description: 'Files messages, finds records and fills in the open record' });
  }

  /** The runtime clones the agent for every run. */
  override clone(): this {
    const copy = super.clone() as this;
    copy.deps = this.deps;
    copy.user = this.user;
    return copy;
  }

  override run(input: RunAgentInput): Observable<BaseEvent> {
    return new Observable((subscriber) => {
      const stop = new AbortController();
      const emit = (event: BaseEvent) => {
        if (!stop.signal.aborted) subscriber.next(event);
      };
      const ids = { threadId: input.threadId, runId: input.runId };
      emit({ type: EventType.RUN_STARTED, ...ids } as BaseEvent);
      this.answer(input, emit, stop.signal)
        .then(() => emit({ type: EventType.RUN_FINISHED, ...ids } as BaseEvent))
        .catch((error: unknown) => emit({ type: EventType.RUN_ERROR, message: describeError(error) } as BaseEvent))
        .finally(() => subscriber.complete());
      return () => stop.abort();
    });
  }

  private async answer(input: RunAgentInput, emit: (event: BaseEvent) => void, signal: AbortSignal): Promise<void> {
    const { llm, ...services } = this.deps;
    const session = new WorkspaceSession(input.state, (delta) => emit({ type: EventType.STATE_DELTA, delta } as BaseEvent));
    const context: CopilotContext = {
      ...services,
      user: this.user,
      today: pakistanToday(),
      session,
      userTexts: input.messages.filter((message) => message.role === 'user').map(textOf),
      uploads: await this.uploadsOf(input.messages.at(-1)),
    };
    const history: ChatMessage[] = [
      { role: 'system', content: COPILOT_PROMPT },
      { role: 'system', content: await this.renderScreen(context) },
      ...toHistory(input.messages),
    ];

    for (let step = 0; step < MAX_STEPS && !signal.aborted; step += 1) {
      const text = textStream(emit);
      const response = await llm.chat(history, SPECS, { onText: text.write, signal });
      text.end();
      history.push({ role: 'assistant', content: response.content, toolCalls: response.toolCalls });
      if (response.toolCalls.length === 0) return;

      let answered = false;
      // One at a time: a later call may depend on what an earlier one put on the screen.
      for (const call of response.toolCalls) {
        const ref = { toolCallId: call.id };
        emit({ type: EventType.TOOL_CALL_START, ...ref, toolCallName: call.name, ...(text.id && { parentMessageId: text.id }) } as BaseEvent);
        emit({ type: EventType.TOOL_CALL_ARGS, ...ref, delta: call.arguments } as BaseEvent);
        emit({ type: EventType.TOOL_CALL_END, ...ref } as BaseEvent);
        const result = await runTool(context, call.name, call.arguments);
        // The card it puts in the chat is the whole answer; the next word is the user's.
        answered = call.name === 'propose_decision' && !isError(result);
        const content = JSON.stringify(result);
        emit({ type: EventType.TOOL_CALL_RESULT, messageId: randomUUID(), ...ref, role: 'tool', content } as BaseEvent);
        history.push({ role: 'tool', toolCallId: call.id, content });
      }
      if (answered) return;
    }
    if (signal.aborted) return;
    const text = textStream(emit);
    text.write('I stopped here because this needed too many steps. Tell me which part to continue with.');
    text.end();
  }

  /** The open record is read again on every run, so edits made by staff or colleagues are never stale. */
  private async renderScreen(context: CopilotContext): Promise<string> {
    const { recordId, view } = context.session.state;
    const open = recordId === null ? null : await describeRecord(context, recordId).catch(() => null);
    return renderWorkspace(this.user, context.today, view, open);
  }

  private async uploadsOf(message: Message | undefined): Promise<ChatUpload[]> {
    if (message?.role !== 'user' || typeof message.content === 'string') return [];
    const urls = message.content.flatMap((part) => ('source' in part && part.source?.type === 'url' ? [part.source.value] : []));
    const uploads = await Promise.all(urls.map((url) => readUpload(url, this.user.id)));
    if (uploads.includes(null)) throw new Error('An attachment has expired. Please attach it again.');
    return uploads.filter((upload) => upload !== null);
  }
}

const isError = (result: unknown) => result !== null && typeof result === 'object' && 'error' in result;

async function runTool(context: CopilotContext, name: string, rawArguments: string): Promise<unknown> {
  const tool = TOOL_BY_NAME.get(name);
  if (!tool) return { error: `Unknown tool "${name}"` };
  try {
    return await tool.run(context, safeJson(rawArguments));
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof HttpException) return { error: describeError(error) };
    console.error(`Copilot tool ${name} failed`, error);
    return { error: 'The tool failed. Tell the user it did not work.' };
  }
}

/** Opens a text message on the first delta, so a step with only tool calls adds no empty bubble. */
function textStream(emit: (event: BaseEvent) => void) {
  let id: string | null = null;
  return {
    get id() {
      return id;
    },
    write(delta: string) {
      if (!delta) return;
      if (id === null) {
        id = randomUUID();
        emit({ type: EventType.TEXT_MESSAGE_START, messageId: id, role: 'assistant' } as BaseEvent);
      }
      emit({ type: EventType.TEXT_MESSAGE_CONTENT, messageId: id, delta } as BaseEvent);
    },
    end() {
      if (id !== null) emit({ type: EventType.TEXT_MESSAGE_END, messageId: id } as BaseEvent);
    },
  };
}

function textOf(message: Message): string {
  if (message.role !== 'user') return '';
  if (typeof message.content === 'string') return message.content;
  return message.content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n');
}

/** Chat messages from the browser as model history. System and developer messages are dropped: only we write those. */
export function toHistory(messages: readonly Message[]): ChatMessage[] {
  const userTurns = messages.flatMap((message, index) => (message.role === 'user' ? [index] : []));
  const recent = messages.slice(userTurns.at(-MAX_USER_TURNS) ?? 0);
  const answered = new Set(recent.flatMap((message) => (message.role === 'tool' ? [message.toolCallId] : [])));
  const called = new Set<string>();
  return recent.flatMap((message): ChatMessage[] => {
    switch (message.role) {
      case 'user': {
        const files = typeof message.content === 'string' ? 0 : message.content.filter((part) => part.type !== 'text').length;
        const note = files > 0 ? `[${files} attachment${files > 1 ? 's' : ''}: voice note or photo, read by file_message]` : '';
        return [{ role: 'user', content: [textOf(message), note].filter(Boolean).join('\n') }];
      }
      case 'assistant': {
        // The model API rejects a call without a result, e.g. after the user pressed stop.
        const toolCalls = (message.toolCalls ?? [])
          .filter((call) => answered.has(call.id))
          .map((call) => ({ id: call.id, name: call.function.name, arguments: call.function.arguments }));
        for (const call of toolCalls) called.add(call.id);
        return message.content || toolCalls.length > 0 ? [{ role: 'assistant', content: message.content ?? null, toolCalls }] : [];
      }
      case 'tool':
        return called.has(message.toolCallId)
          ? [{ role: 'tool', toolCallId: message.toolCallId, content: typeof message.content === 'string' ? message.content : JSON.stringify(message.content) }]
          : [];
      default:
        return [];
    }
  });
}
