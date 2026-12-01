// Website assistant: a signed-in conference admin describes a change to the About section (optionally with a PDF);
// the configured AI provider proposes the whole section; the answer is checked before it goes back. Nothing is saved
// here: the editor reviews the proposal, and only Use this version + Publish changes put it on the site.
import { checkProposal, proposalSchema } from './blocks.mjs';
import { requestText, systemPrompt } from './prompt.mjs';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, apikey, Content-Type, x-client-info, x-supabase-api-version',
  'Cache-Control': 'no-store',
};
const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
});

// A provider throws this with a message an editor can act on.
export class AssistantError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

export const pdfMaxBytes = 10 * 1024 * 1024;
const requestMax = 2000;

export function createHandler({ supabaseUrl, publishableKey, providerName = 'claude', providers = {}, fetcher = fetch }) {
  return async request => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return json(405, { error: 'Use POST to ask for a suggested version.' });
    const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return json(401, { error: 'Sign in to use the website assistant.' });

    let body;
    try { body = await request.json(); }
    catch { return json(400, { error: 'The request could not be read. Try again.' }); }
    const ask = typeof body?.request === 'string' ? body.request.trim() : '';
    if (!ask) return json(400, { error: 'Type what you would like to change.' });
    if (ask.length > requestMax) return json(400, { error: 'Please keep your request under ' + requestMax + ' characters.' });
    const current = checkProposal({ blocks: body.blocks });
    if (!current.blocks) return json(400, { error: 'The current page could not be read. Refresh and try again.' });
    const history = (Array.isArray(body.history) ? body.history : []).slice(-6)
      .filter(turn => typeof turn?.request === 'string' && typeof turn?.summary === 'string')
      .map(turn => ({ request: turn.request.slice(0, requestMax), summary: turn.summary.slice(0, 1200) }));
    let pdf = null;
    if (body.pdf) {
      const data = typeof body.pdf.data === 'string' ? body.pdf.data : '';
      if (!/^[A-Za-z0-9+/]+=*$/.test(data) || !data.startsWith('JVBER')) return json(400, { error: 'The attached file is not a PDF.' });
      if (data.length * 0.75 > pdfMaxBytes) return json(400, { error: 'The PDF is larger than 10 MB. Try a smaller file.' });
      pdf = { name: String(body.pdf.name ?? 'Document.pdf').slice(0, 160), data };
    }

    const provider = providers[providerName];
    if (!supabaseUrl || !publishableKey) return json(503, { error: 'The website assistant is not configured yet.' });
    if (!provider) return json(503, { error: 'The website assistant is set to “' + providerName + '”, which is not set up yet. Ask the site admin.' });

    // Only conference admins and site admins, checked with the caller's own sign-in.
    const headers = { apikey: publishableKey, Authorization: 'Bearer ' + token };
    try {
      const auth = await fetcher(new URL('/auth/v1/user', supabaseUrl), { headers, signal: AbortSignal.timeout(10000) });
      if (!auth.ok) return json(401, { error: 'Your sign-in has expired. Sign in again.' });
      const user = await auth.json();
      if (!user.email || !user.email_confirmed_at) return json(403, { error: 'Use your verified staff email.' });
      const url = new URL('/rest/v1/users', supabaseUrl);
      url.searchParams.set('select', 'role');
      url.searchParams.set('email', 'eq.' + user.email);
      const rows = await fetcher(url, { headers, signal: AbortSignal.timeout(10000) });
      const [staff] = rows.ok ? await rows.json() : [];
      if (!['conference_office', 'site_admin'].includes(staff?.role)) {
        return json(403, { error: 'Only conference admins can use the website assistant.' });
      }
    } catch {
      return json(502, { error: 'Your account could not be checked. Try again.' });
    }

    try {
      const raw = await provider({
        system: systemPrompt,
        text: requestText({ request: ask, blocks: current.blocks, history, hasPdf: Boolean(pdf) }),
        pdf, schema: proposalSchema,
      });
      const proposal = checkProposal(raw);
      if (!proposal.blocks) return json(502, { error: 'The suggestion could not be used (' + proposal.problems.join(' ') + ') Try asking again.' });
      return json(200, { blocks: proposal.blocks, summary: proposal.summary, needsDeveloper: proposal.needsDeveloper, notes: proposal.notes });
    } catch (error) {
      if (error instanceof AssistantError) return json(error.status, { error: error.message });
      return json(502, { error: 'The website assistant could not finish. Try again in a minute.' });
    }
  };
}
