import { describe, it, expect } from 'vitest';
import {
  DEFAULT_ANTHROPIC_MAX_TOKENS,
  MIN_ANTHROPIC_MAX_TOKENS,
  MAX_ANTHROPIC_MAX_TOKENS,
  normalizeMaxTokens,
  buildAnthropicPayload,
  extractAnthropicText,
  assertNonEmptyAnthropicText,
} from '../../../src/utils/anthropicHelper';

describe('anthropicHelper (TDD)', () => {
  describe('normalizeMaxTokens', () => {
    it('returns default 4096 when value is undefined, NaN, or non-finite', () => {
      expect(normalizeMaxTokens(undefined)).toBe(DEFAULT_ANTHROPIC_MAX_TOKENS);
      expect(normalizeMaxTokens(Number.NaN)).toBe(DEFAULT_ANTHROPIC_MAX_TOKENS);
      expect(normalizeMaxTokens(Number.POSITIVE_INFINITY)).toBe(DEFAULT_ANTHROPIC_MAX_TOKENS);
      expect(normalizeMaxTokens(Number.NEGATIVE_INFINITY)).toBe(DEFAULT_ANTHROPIC_MAX_TOKENS);
    });

    it('clamps values below minimum and above maximum', () => {
      expect(normalizeMaxTokens(0)).toBe(MIN_ANTHROPIC_MAX_TOKENS);
      expect(normalizeMaxTokens(-100)).toBe(MIN_ANTHROPIC_MAX_TOKENS);
      expect(normalizeMaxTokens(100)).toBe(MIN_ANTHROPIC_MAX_TOKENS);
      expect(normalizeMaxTokens(256)).toBe(256);
      expect(normalizeMaxTokens(65536)).toBe(65536);
      expect(normalizeMaxTokens(999999)).toBe(MAX_ANTHROPIC_MAX_TOKENS);
    });

    it('rounds valid fractional numbers to integer within bounds', () => {
      expect(normalizeMaxTokens(2048.7)).toBe(2049);
      expect(normalizeMaxTokens(1024)).toBe(1024);
    });
  });

  describe('buildAnthropicPayload', () => {
    it('builds standard payload with default max_tokens and omits output_config when reasoningEffort is omitted or default', () => {
      const payloadOmitted = buildAnthropicPayload({
        model: 'custom-model',
        system: 'System prompt',
        userContent: 'Hello',
      });

      expect(payloadOmitted).toEqual({
        model: 'custom-model',
        max_tokens: 4096,
        system: 'System prompt',
        messages: [{ role: 'user', content: 'Hello' }],
      });
      expect('output_config' in payloadOmitted).toBe(false);

      const payloadDefault = buildAnthropicPayload({
        model: 'custom-model',
        system: 'System prompt',
        userContent: 'Hello',
        maxTokens: 2048,
        reasoningEffort: 'default',
      });

      expect(payloadDefault.max_tokens).toBe(2048);
      expect('output_config' in payloadDefault).toBe(false);
    });

    it('includes output_config.effort for all valid explicit reasoning effort levels', () => {
      const levels = ['low', 'medium', 'high', 'xhigh', 'max'] as const;
      for (const effort of levels) {
        const payload = buildAnthropicPayload({
          model: 'reasoning-model',
          system: 'Sys',
          userContent: 'Hi',
          maxTokens: 3072,
          reasoningEffort: effort,
        });
        expect(payload.max_tokens).toBe(3072);
        expect(payload.output_config).toEqual({ effort });
      }
    });

    it('ignores invalid runtime reasoningEffort strings safely', () => {
      const payload = buildAnthropicPayload({
        model: 'm',
        system: 's',
        userContent: 'u',
        reasoningEffort: 'none' as never,
      });
      expect('output_config' in payload).toBe(false);
    });
  });

  describe('extractAnthropicText', () => {
    it('extracts text from standard single text block response', () => {
      const text = extractAnthropicText({
        content: [{ type: 'text', text: '  Hola mundo  ' }],
      });
      expect(text).toBe('Hola mundo');
    });

    it('skips thinking blocks and extracts text from subsequent text blocks', () => {
      const text = extractAnthropicText({
        content: [
          { type: 'thinking', thinking: 'Let me think carefully about the translation...' },
          { type: 'text', text: '{"ipa": "/o.la/", "translation": "hello"}' },
        ],
      });
      expect(text).toBe('{"ipa": "/o.la/", "translation": "hello"}');
    });

    it('concatenates multiple text blocks while ignoring non-text blocks', () => {
      const text = extractAnthropicText({
        content: [
          { type: 'thinking', thinking: 'step 1' },
          { type: 'text', text: 'Part 1 ' },
          { type: 'tool_use' },
          { type: 'text', text: 'Part 2' },
        ],
      });
      expect(text).toBe('Part 1 Part 2');
    });

    it('returns empty string when content is missing, empty, or contains only thinking blocks', () => {
      expect(extractAnthropicText({})).toBe('');
      expect(extractAnthropicText({ content: [] })).toBe('');
      expect(
        extractAnthropicText({
          content: [{ type: 'thinking', thinking: 'Ran out of tokens thinking' }],
        })
      ).toBe('');
      expect(
        extractAnthropicText({
          content: [
            { type: 'thinking', text: 'must ignore non-text block even if text key exists' },
            { type: 'text', text: 123 as unknown as string },
            { type: 'text' },
          ],
        })
      ).toBe('');
    });
  });

  describe('assertNonEmptyAnthropicText', () => {
    it('returns non-empty text unchanged', () => {
      expect(assertNonEmptyAnthropicText('Valid output', 'end_turn')).toBe('Valid output');
    });

    it('throws actionable max_tokens error when text is empty and stop_reason is max_tokens', () => {
      expect(() => assertNonEmptyAnthropicText('', 'max_tokens')).toThrow(
        'Model reached max_tokens limit before outputting text. Increase Max Tokens or lower Reasoning Effort in Settings.'
      );
    });

    it('throws empty response error when text is empty and stop_reason is not max_tokens', () => {
      expect(() => assertNonEmptyAnthropicText('', 'end_turn')).toThrow(
        'Model returned an empty text response.'
      );
      expect(() => assertNonEmptyAnthropicText('', undefined)).toThrow(
        'Model returned an empty text response.'
      );
    });
  });
});
