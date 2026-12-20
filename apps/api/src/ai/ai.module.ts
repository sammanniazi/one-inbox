import { Global, Module } from '@nestjs/common';
import type { LlmClient, SttClient, VisionClient } from '../agent/llm.js';
import { openAiFromEnv } from '../agent/openai-env.js';

export const LLM = Symbol('LLM');
export const STT = Symbol('STT');
export const VISION = Symbol('VISION');

/** Used when OpenAI is not configured: the app still runs, and messages fail with a clear note. */
function notConfigured(reason: string) {
  const fail = async (): Promise<never> => {
    throw new Error(reason);
  };
  const llm: LlmClient = { model: 'not-configured', chat: fail };
  const stt: SttClient = { model: 'not-configured', transcribe: fail };
  const vision: VisionClient = { readImage: fail };
  return { llm, stt, vision };
}

function clients() {
  try {
    return openAiFromEnv();
  } catch (error) {
    return notConfigured(error instanceof Error ? error.message : String(error));
  }
}

@Global()
@Module({
  providers: [
    { provide: 'AI_CLIENTS', useFactory: clients },
    { provide: LLM, inject: ['AI_CLIENTS'], useFactory: (c: ReturnType<typeof clients>) => c.llm },
    { provide: STT, inject: ['AI_CLIENTS'], useFactory: (c: ReturnType<typeof clients>) => c.stt },
    { provide: VISION, inject: ['AI_CLIENTS'], useFactory: (c: ReturnType<typeof clients>) => c.vision },
  ],
  exports: [LLM, STT, VISION],
})
export class AiModule {}
