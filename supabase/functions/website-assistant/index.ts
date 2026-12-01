// Website assistant for the staff Website updates tab. Requires a signed-in conference admin or site admin.
// WEBSITE_AI_PROVIDER picks the AI service (default "claude"). Adding another service means writing an adapter
// like claude.ts and listing it below; the editor, the prompt and the checks stay the same.
import { createHandler } from './handler.mjs';
import { claudeProvider } from './claude.ts';

const providers: Record<string, (input: any) => Promise<unknown>> = {};
const anthropicKey = Deno.env.get('ANTHROPIC_API_KEY');
if (anthropicKey) providers.claude = claudeProvider({ apiKey: anthropicKey, model: Deno.env.get('WEBSITE_AI_MODEL') || undefined });
// providers.gemini = geminiProvider({ apiKey: Deno.env.get('GEMINI_API_KEY') });  // Not built yet.

Deno.serve(createHandler({
  supabaseUrl: Deno.env.get('SUPABASE_URL'),
  publishableKey: Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY'),
  providerName: Deno.env.get('WEBSITE_AI_PROVIDER') || 'claude',
  providers,
}));
