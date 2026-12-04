export type ExplicitReasoningEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
export type ReasoningEffort = 'default' | ExplicitReasoningEffort;

export const DEFAULT_ANTHROPIC_MAX_TOKENS = 4096;
export const MIN_ANTHROPIC_MAX_TOKENS = 256;
export const MAX_ANTHROPIC_MAX_TOKENS = 65536;

const VALID_EXPLICIT_EFFORTS = new Set<string>(['low', 'medium', 'high', 'xhigh', 'max']);

export interface AnthropicContentBlock {
  type: string;
  text?: string | undefined;
  thinking?: string | undefined;
}

export interface AnthropicMessagesResponse {
  content?: AnthropicContentBlock[] | undefined;
  model?: string | undefined;
  stop_reason?: string | null | undefined;
  usage?: {
    input_tokens?: number | undefined;
    output_tokens?: number | undefined;
  } | undefined;
}

export interface AnthropicPayloadInput {
  model: string;
  system: string;
  userContent: string;
  maxTokens?: number | undefined;
  reasoningEffort?: ReasoningEffort | undefined;
}

export interface AnthropicMessagesPayload {
  model: string;
  max_tokens: number;
  system: string;
  messages: Array<{ role: 'user'; content: string }>;
  output_config?: { effort: ExplicitReasoningEffort };
}

export function normalizeMaxTokens(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_ANTHROPIC_MAX_TOKENS;
  }
  const rounded = Math.round(value);
  if (rounded < MIN_ANTHROPIC_MAX_TOKENS) {
    return MIN_ANTHROPIC_MAX_TOKENS;
  }
  if (rounded > MAX_ANTHROPIC_MAX_TOKENS) {
    return MAX_ANTHROPIC_MAX_TOKENS;
  }
  return rounded;
}

function isExplicitReasoningEffort(value?: string): value is ExplicitReasoningEffort {
  return typeof value === 'string' && VALID_EXPLICIT_EFFORTS.has(value);
}

export function buildAnthropicPayload(input: AnthropicPayloadInput): AnthropicMessagesPayload {
  const payload: AnthropicMessagesPayload = {
    model: input.model,
    max_tokens: normalizeMaxTokens(input.maxTokens),
    system: input.system,
    messages: [{ role: 'user', content: input.userContent }],
  };

  if (isExplicitReasoningEffort(input.reasoningEffort)) {
    payload.output_config = { effort: input.reasoningEffort };
  }

  return payload;
}

export function extractAnthropicText(data: AnthropicMessagesResponse): string {
  if (!Array.isArray(data.content)) {
    return '';
  }
  return data.content
    .filter((block): block is { type: 'text'; text: string } => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join('')
    .trim();
}

export function assertNonEmptyAnthropicText(text: string, stopReason?: string | null): string {
  if (text.length > 0) {
    return text;
  }
  if (stopReason === 'max_tokens') {
    throw new Error(
      'Model reached max_tokens limit before outputting text. Increase Max Tokens or lower Reasoning Effort in Settings.'
    );
  }
  throw new Error('Model returned an empty text response.');
}
