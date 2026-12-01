// Claude adapter for the website assistant. Turns { system, text, pdf, schema } into one Messages API call with a
// structured (JSON schema) answer, and returns the parsed object. The handler checks it before anyone sees it.
import Anthropic from 'npm:@anthropic-ai/sdk@1.16.0';
import { AssistantError } from './handler.mjs';

type AssistantInput = {
  system: string;
  text: string;
  pdf: { name: string; data: string } | null;
  schema: Record<string, unknown>;
};

export function claudeProvider({ apiKey, model = 'claude-opus-5-5' }: { apiKey: string; model?: string }) {
  const client = new Anthropic({ apiKey, maxRetries: 2 });

  return async ({ system, text, pdf, schema }: AssistantInput): Promise<unknown> => {
    // The PDF goes first, then the request that refers to it.
    const content: Anthropic.Beta.BetaContentBlockParam[] = [];
    if (pdf) {
      content.push({
        type: 'document',
        source: { type: 'base64', media_type: 'application/pdf', data: pdf.data },
        title: pdf.name,
      });
    }
    content.push({ type: 'text', text });

    let message: Anthropic.Beta.BetaMessage;
    try {
      // Streamed so a long page and a long PDF never hit an HTTP timeout; finalMessage() gathers the whole answer.
      // If Claude's safety checks decline a request, the server retries on Anthropic's recommended fallback model.
      const stream = client.beta.messages.stream({
        model,
        max_tokens: 32000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: 'medium', format: { type: 'json_schema', schema } },
        system,
        messages: [{ role: 'user', content }],
      });
      message = await stream.finalMessage();
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError) throw new AssistantError('The AI service key is not valid. Ask the site admin.', 503);
      if (error instanceof Anthropic.RateLimitError) throw new AssistantError('The AI service is busy. Try again in a minute.', 503);
      if (error instanceof Anthropic.BadRequestError) throw new AssistantError('The AI service could not read this request. If you attached a PDF, try a smaller or simpler one.', 400);
      if (error instanceof Anthropic.APIError) throw new AssistantError('The AI service had a problem. Try again in a minute.', 502);
      throw new AssistantError('The AI service could not be reached. Try again in a minute.', 502);
    }

    if (message.stop_reason === 'refusal') throw new AssistantError('The AI declined this request. Try rewording it.', 422);
    if (message.stop_reason === 'max_tokens') throw new AssistantError('The suggestion was too long to finish. Try asking for a smaller change.', 422);
    const answer = message.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('');
    try {
      return JSON.parse(answer);
    } catch {
      throw new AssistantError('The AI answer could not be read. Try asking again.', 502);
    }
  };
}
