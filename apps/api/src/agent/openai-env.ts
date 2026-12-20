import type { ReasoningEffort } from 'openai/resources/shared';
import { createOpenAiClients } from './openai-llm.js';

/** Builds the OpenAI clients from environment variables, failing with a clear message. */
export function openAiFromEnv(env: NodeJS.ProcessEnv = process.env) {
  const apiKey = env.OPENAI_API_KEY?.trim();
  const model = env.OPENAI_MODEL?.trim();
  if (!apiKey) {
    throw new Error(
      'No OpenAI API key is set on this server, so the agent cannot read messages. ' +
        'Add OPENAI_API_KEY to .env (local) or to the host environment, then retry the message from All messages. See the README.',
    );
  }
  if (!model) throw new Error('OPENAI_MODEL is not set. Add a tool-calling, vision-capable model to .env.');
  const effort = (env.OPENAI_REASONING_EFFORT?.trim() || 'off') as ReasoningEffort | 'off';
  return createOpenAiClients({
    apiKey,
    model,
    sttModel: env.OPENAI_STT_MODEL?.trim() || 'gpt-4o-transcribe',
    // Off by default: gpt-5.4-mini rejects reasoning_effort together with function tools on Chat Completions.
    reasoningEffort: effort === 'off' ? null : effort,
  });
}
