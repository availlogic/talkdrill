import { getAnthropicMessagesEndpoint } from '../utils/urlHelper';
import {
  buildAnthropicPayload,
  extractAnthropicText,
  assertNonEmptyAnthropicText,
  type AnthropicMessagesResponse,
  type ReasoningEffort,
} from '../utils/anthropicHelper';

export interface TranslateRequest {
  sourceText: string;
  sourceLang: string;
  targetLang: string;
  apiKey: string;
  baseUrl?: string | undefined;
  model?: string | undefined;
  maxTokens?: number | undefined;
  reasoningEffort?: ReasoningEffort | undefined;
  customPrompt?: string | undefined;
  customPrompts?: Record<string, string> | undefined;
  useProxy?: boolean | undefined;
}

export interface TranslateResponse {
  translatedText: string;
  modelUsed: string;
  inputTokens: number;
  outputTokens: number;
}

export interface ITranslationService {
  translate(request: TranslateRequest): Promise<TranslateResponse>;
  buildSpokenPrompt(
    targetLang: string,
    customPrompt?: string,
    customPrompts?: Record<string, string>
  ): string;
}

export const DEFAULT_PROMPTS: Record<string, string> = {
  'es-ES': 'You are an expert native linguist specializing in Castilian Spanish spoken fluency. Translate the following text into natural, idiomatic European Spanish as spoken in daily life in Spain. Preserve the exact line break and paragraph structure of the source text. Do not use textbook phrasing. Output ONLY the translated foreign spoken text.',
  'ja-JP': 'You are an expert native linguist specializing in natural conversational Japanese. Translate the following text into natural, idiomatic spoken Japanese. Preserve the exact line break and paragraph structure of the source text. Output ONLY the translated foreign spoken text.',
  'fr-FR': 'You are an expert native linguist specializing in colloquial French spoken fluency. Translate the following text into natural, idiomatic everyday spoken French as used in daily life in France. Preserve the exact line break and paragraph structure of the source text. Do not use overly formal or textbook phrasing. Output ONLY the translated foreign spoken text.',
  'de-DE': 'You are an expert native linguist specializing in natural conversational German. Translate the following text into natural, idiomatic everyday spoken German as spoken in daily life in Germany. Preserve the exact line break and paragraph structure of the source text. Do not use stiff textbook phrasing. Output ONLY the translated foreign spoken text.',
  'en-US': 'You are an expert native linguist specializing in natural American English spoken fluency. Translate the following text into natural, idiomatic daily conversational American English. Preserve the exact line break and paragraph structure of the source text. Do not use textbook phrasing. Output ONLY the translated spoken text.',
  'default': 'You are an expert native translator. Translate the text into natural daily spoken foreign language. Preserve the exact line break and paragraph structure of the source text. Output ONLY the translated spoken text.',
};

export class TranslationService implements ITranslationService {
  buildSpokenPrompt(
    targetLang: string,
    customPrompt?: string,
    customPrompts?: Record<string, string>
  ): string {
    const specific = customPrompts?.[targetLang]?.trim();
    if (specific) {
      return specific;
    }
    if (customPrompt && customPrompt.trim().length > 0) {
      return customPrompt.trim();
    }
    const fallbackCustom = customPrompts?.default?.trim();
    if (fallbackCustom) {
      return fallbackCustom;
    }
    return DEFAULT_PROMPTS[targetLang] || DEFAULT_PROMPTS.default;
  }

  resolveFetchConfig(request: TranslateRequest, key: string): { url: string; headers: Record<string, string> } {
    const rawEndpoint = getAnthropicMessagesEndpoint(request.baseUrl);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-api-key': key,
    };

    const isExternalUrl = rawEndpoint.startsWith('http://') || rawEndpoint.startsWith('https://');
    const shouldUseProxy = request.useProxy !== false;

    if (rawEndpoint.startsWith('/api/proxy') || (shouldUseProxy && isExternalUrl)) {
      const proxyUrl = rawEndpoint.startsWith('/api/proxy') ? rawEndpoint : '/api/proxy/anthropic';
      if (!rawEndpoint.startsWith('/api/proxy')) {
        headers['x-target-endpoint'] = rawEndpoint;
      }
      if (rawEndpoint.includes('api.anthropic.com')) {
        headers['anthropic-version'] = '2023-06-01';
      }
      return { url: proxyUrl, headers };
    }

    if (rawEndpoint.includes('api.anthropic.com')) {
      headers['anthropic-version'] = '2023-06-01';
    }
    return { url: rawEndpoint, headers };
  }

  async translate(request: TranslateRequest): Promise<TranslateResponse> {
    const key = (request.apiKey ?? '').trim();
    if (!key) {
      throw new Error('Translation API Key is missing. Please configure it in Settings.');
    }

    const { url, headers } = this.resolveFetchConfig(request, key);
    const model = request.model || 'claude-3-5-sonnet-20241022';
    const systemPrompt = this.buildSpokenPrompt(request.targetLang, request.customPrompt, request.customPrompts);

    const payload = buildAnthropicPayload({
      model,
      system: systemPrompt,
      userContent: request.sourceText,
      maxTokens: request.maxTokens,
      reasoningEffort: request.reasoningEffort,
    });

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      throw new Error(`Translation API error: HTTP ${res.status}`);
    }

    const data = (await res.json()) as AnthropicMessagesResponse;
    const translatedText = assertNonEmptyAnthropicText(extractAnthropicText(data), data.stop_reason);
    return {
      translatedText,
      modelUsed: data.model || model,
      inputTokens: data.usage?.input_tokens ?? 0,
      outputTokens: data.usage?.output_tokens ?? 0,
    };
  }
}

export const translationService = new TranslationService();
