# Website assistant

Conference admins use the **Website updates** tab to change the public Information page (About first). They type what they want, optionally attach a PDF, and review a suggested version before using it. A used suggestion becomes the draft; only **Publish changes** puts it on the public site. **Fine-tune by hand** remains for small edits.

## How it works

1. The browser sends the request, the current section (or the suggestion being refined), this session's earlier requests and any PDF to the `website-assistant` Supabase function.
2. The function checks the caller is a signed-in conference admin or site admin.
3. It sends the request to the AI service named by `WEBSITE_AI_PROVIDER`, with the instructions in `prompt.mjs` and the block format in `blocks.mjs`. The AI must answer in that format.
4. Every answer is checked (`checkProposal`) before the editor sees it: only known blocks, safe link addresses, sensible lengths. Unsafe links lose their address and the editor is told.
5. Nothing is saved by the function. The editor reviews the suggestion with its new and changed blocks marked.

## Setting it up (Greg)

1. Create an API key for the AI service. For Claude: an Anthropic Console account and API key (billed per use; a typical request costs a few cents, a long PDF around $0.25).
2. Store it as a Supabase function secret, never in the site's code:
   ```
   supabase secrets set ANTHROPIC_API_KEY=...
   ```
3. Optional settings:
   - `WEBSITE_AI_PROVIDER`: which service to use. Default `claude`.
   - `WEBSITE_AI_MODEL`: override the Claude model. Default `claude-opus-5-5`.
4. Deploy the function: `supabase functions deploy website-assistant`.
5. The `site_pages` migration (`20261210000100_website_pages.sql`) must be applied for drafts and publishing.

Until the key is set, the box shows the function's message that the assistant is not set up yet; the rest of Website updates still works.

## Switching AI services

Each service is one adapter file that turns `{ system, text, pdf, schema }` into that service's request and returns the parsed answer. `claude.ts` is the only adapter today. To add another (for example Gemini): write `gemini.ts` with the same shape, register it in `index.ts` under its name, set its key as a secret, and set `WEBSITE_AI_PROVIDER` to that name. The prompt, the block format, the checks and the editor stay the same. Check the service's data terms first: some free tiers may use uploaded content to improve their products.

## Privacy

Requests and attached PDFs are sent to the AI service to be read. The box reminds editors to use public conference information only.

## Tests

`tests/website-assistant.test.mjs` covers who may ask, request limits, the provider setting, and the answer checks. The admin preview (`tests/admin-workspace-preview.html`) has a stand-in assistant with canned answers, so the review flow can be tried without an AI service.
