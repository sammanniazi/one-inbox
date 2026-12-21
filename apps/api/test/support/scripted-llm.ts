import { RECORD_SCHEMAS, type Department } from '@one-inbox/shared';
import type { ChatMessage, ChatOptions, LlmClient, LlmResponse, ToolCall } from '../../src/agent/llm.js';

export type Step = (history: readonly ChatMessage[]) => LlmResponse;

/** A fake model that plays back a script; each step can read earlier tool results. */
export function scripted(steps: Step[]): LlmClient & { calls: number } {
  const llm = {
    model: 'scripted-test-model',
    calls: 0,
    async chat(history: readonly ChatMessage[], _tools?: unknown, options?: ChatOptions) {
      const step = steps[llm.calls++];
      if (!step) throw new Error('script exhausted');
      const response = step(history);
      if (response.content) options?.onText?.(response.content);
      return response;
    },
  };
  return llm;
}

let callId = 0;
export const call = (name: string, args: object): ToolCall => ({ id: `call_${++callId}`, name, arguments: JSON.stringify(args) });
export const reply = (...toolCalls: ToolCall[]): Step => () => ({ content: null, toolCalls, usage: { inputTokens: 10, outputTokens: 5 } });
export const text = (content: string): Step => () => ({ content, toolCalls: [], usage: { inputTokens: 1, outputTokens: 1 } });
/** Last JSON tool result in the conversation. */
export const lastResult = (history: readonly ChatMessage[]) => {
  const tool = [...history].reverse().find((m) => m.role === 'tool');
  return JSON.parse((tool as { content: string }).content);
};
export const blank = (department: Department) =>
  Object.fromEntries(Object.keys(RECORD_SCHEMAS[department].shape).map((key) => [key, null]));
export const draftArgs = (department: Department, fields: object, rest: object = {}) => ({
  record: { department, fields: { ...blank(department), ...fields } },
  plot_id: null, owner_id: null, dealer_id: null, customer_id: null,
  summary: 'Test', confidence: 0.9, follow_up_question: null, question_reason: null, flags: [], ...rest,
});
