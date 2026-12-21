/** Provider-neutral chat interface, so tests and evals can script the model. */

export interface ToolSpec {
  readonly name: string;
  readonly description: string;
  /** JSON Schema of the arguments (OpenAI strict-mode compatible). */
  readonly parameters: Record<string, unknown>;
}

export interface ToolCall {
  readonly id: string;
  readonly name: string;
  /** Raw JSON text from the model: untrusted until a tool's schema has parsed it. */
  readonly arguments: string;
}

export type ImagePart = { readonly type: 'image'; readonly dataUrl: string };
export type TextPart = { readonly type: 'text'; readonly text: string };

export type ChatMessage =
  | { readonly role: 'system'; readonly content: string }
  | { readonly role: 'user'; readonly content: string | readonly (TextPart | ImagePart)[] }
  | { readonly role: 'assistant'; readonly content: string | null; readonly toolCalls: readonly ToolCall[] }
  | { readonly role: 'tool'; readonly toolCallId: string; readonly content: string };

export interface LlmUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface LlmResponse {
  readonly content: string | null;
  readonly toolCalls: readonly ToolCall[];
  readonly usage: LlmUsage;
}

export interface ChatOptions {
  /** Called with each piece of assistant text as it is written. */
  readonly onText?: (delta: string) => void;
  /** Stops the request, e.g. when the user presses stop. */
  readonly signal?: AbortSignal;
}

export interface LlmClient {
  readonly model: string;
  chat(messages: readonly ChatMessage[], tools: readonly ToolSpec[], options?: ChatOptions): Promise<LlmResponse>;
}

export interface SttClient {
  readonly model: string;
  /** Returns the transcript in the language spoken (Urdu, Roman Urdu or English). */
  transcribe(audio: Buffer, fileName: string, mimeType: string): Promise<string>;
}

export interface VisionClient {
  /** Reads all text and key figures from a receipt, deposit slip or screenshot. */
  readImage(dataUrl: string): Promise<string>;
}
