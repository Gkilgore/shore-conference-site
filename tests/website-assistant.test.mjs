// Covers the website assistant function: who may use it, what it sends to the AI, and how answers are checked.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createHandler, AssistantError } from '../supabase/functions/website-assistant/handler.mjs';
import { checkProposal, proposalSchema, safeHref } from '../supabase/functions/website-assistant/blocks.mjs';
import { requestText } from '../supabase/functions/website-assistant/prompt.mjs';

// The built-in About blocks and the browser's link rule, to check the function agrees with the page.
const page = vm.createContext({});
vm.runInContext(readFileSync(new URL('../js/site-pages.js', import.meta.url), 'utf8') +
  ';this.api = { aboutDefaultBlocks, safeSiteHref };', page);
const about = JSON.parse(JSON.stringify(page.api.aboutDefaultBlocks));

function server({ role = 'conference_office', provider, providerName = 'claude' } = {}) {
  const calls = [];
  const fetcher = async url => {
    const path = new URL(url).pathname;
    if (path === '/auth/v1/user') return Response.json({ email: 'office@example.org', email_confirmed_at: '2026-01-01' });
    if (path === '/rest/v1/users') return Response.json(role ? [{ role }] : []);
    throw new Error('unexpected ' + url);
  };
  const providers = provider === null ? {} : { claude: async input => { calls.push(input); return provider ? provider(input) : { summary: 'Done.', needs_developer: '', blocks: about }; } };
  const handler = createHandler({ supabaseUrl: 'https://db.example', publishableKey: 'public', providerName, providers, fetcher });
  const send = (body, token = 'staff-token') => handler(new Request('https://fn.example', {
    method: 'POST', headers: token ? { authorization: 'Bearer ' + token } : {}, body: JSON.stringify(body),
  }));
  return { send, calls };
}

test('the function and the page agree on which link addresses are safe', () => {
  for (const href of ['https://njsiaa.org', 'mailto:a@b.org', 'schools.html', '#documents', 'javascript:alert(1)', '//evil.example', 'data:x', ''])
    assert.equal(safeHref(href), page.api.safeSiteHref(href), href);
});

test('the answer schema is strict everywhere, as structured outputs require', () => {
  const objects = [];
  const walk = node => {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!node || typeof node !== 'object') return;
    if (node.type === 'object') objects.push(node);
    Object.values(node).forEach(walk);
  };
  walk(proposalSchema);
  assert.ok(objects.length > 10);
  for (const object of objects) {
    assert.equal(object.additionalProperties, false);
    assert.deepEqual(object.required.slice().sort(), Object.keys(object.properties).sort());
  }
});

test('the built-in About page passes the check unchanged', () => {
  const result = checkProposal({ summary: 'Same page.', needs_developer: '', blocks: about });
  // Paragraphs saved as one text come back as one piece; every word is kept.
  const asParts = about.map(block => block.type === 'paragraph' && !block.parts ? { type: 'paragraph', parts: [{ text: block.text }] } : block);
  assert.deepEqual(JSON.parse(JSON.stringify(result.blocks)), asParts);
  assert.deepEqual(result.problems, []);
});

test('unsafe links lose their address but keep their words, and unknown blocks are left out with a note', () => {
  const result = checkProposal({ summary: 's', needs_developer: '', blocks: [
    { type: 'paragraph', parts: [{ text: 'Read', href: '' }, { text: 'this', href: 'javascript:alert(1)' }] },
    { type: 'video', text: 'x' },
    { type: 'heading', text: '  Spaced   heading ' },
  ] });
  assert.deepEqual(JSON.parse(JSON.stringify(result.blocks)), [
    { type: 'paragraph', parts: [{ text: 'Read' }, { text: 'this' }] },
    { type: 'heading', text: 'Spaced heading' },
  ]);
  assert.equal(result.notes.length, 2);
});

test('an empty or overlong suggestion is refused', () => {
  assert.equal(checkProposal({ blocks: [] }).blocks, null);
  assert.equal(checkProposal({ blocks: [{ type: 'paragraph', parts: [{ text: 'x'.repeat(2100), href: '' }] }] }).blocks, null);
  assert.equal(checkProposal(null).blocks, undefined);
});

test('the request sent to the AI carries the page, the request and earlier turns', () => {
  const text = requestText({ request: 'Add tournament dates.', blocks: [{ type: 'heading', text: 'H' }],
    history: [{ request: 'Shorter intro', summary: 'I shortened it.' }], hasPdf: true });
  assert.match(text, /Asked: Shorter intro\n {3}You said: I shortened it\./);
  assert.match(text, /"text": "H"/);
  assert.match(text, /attached the document above/);
  assert.match(text, /Add tournament dates\.$/);
});

test('a conference admin gets a checked suggestion back', async () => {
  const { send, calls } = server();
  const response = await send({ request: 'Tighten the mission paragraph.', blocks: about });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.summary, 'Done.');
  assert.equal(body.blocks.length, about.length);
  assert.equal(calls.length, 1);
  assert.match(calls[0].system, /Never invent dates/);
  assert.equal(calls[0].pdf, null);
});

test('only signed-in conference admins and site admins may ask', async () => {
  assert.equal((await server().send({ request: 'x', blocks: about }, null)).status, 401);
  assert.equal((await server({ role: 'ad' }).send({ request: 'x', blocks: about })).status, 403);
  assert.equal((await server({ role: null }).send({ request: 'x', blocks: about })).status, 403);
  assert.equal((await server({ role: 'site_admin' }).send({ request: 'x', blocks: about })).status, 200);
});

test('requests are checked before anything is sent to the AI', async () => {
  const { send, calls } = server();
  assert.equal((await send({ request: '   ', blocks: about })).status, 400);
  assert.equal((await send({ request: 'x'.repeat(2001), blocks: about })).status, 400);
  assert.equal((await send({ request: 'x', blocks: [] })).status, 400);
  assert.equal((await send({ request: 'x', blocks: about, pdf: { name: 'a.pdf', data: btoa('not a pdf') } })).status, 400);
  assert.equal(calls.length, 0);
  const pdf = { name: 'Dates.pdf', data: btoa('%PDF-1.7 tiny') };
  assert.equal((await send({ request: 'Add these dates.', blocks: about, pdf })).status, 200);
  assert.equal(calls[0].pdf.name, 'Dates.pdf');
});

test('the provider setting picks the AI service, and an unset one says so', async () => {
  const response = await server({ providerName: 'gemini' }).send({ request: 'x', blocks: about });
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /“gemini”, which is not set up yet/);
});

test('provider problems come back as plain messages, and bad answers are refused', async () => {
  const declined = server({ provider: () => { throw new AssistantError('The AI declined this request. Try rewording it.', 422); } });
  const response = await declined.send({ request: 'x', blocks: about });
  assert.equal(response.status, 422);
  assert.match((await response.json()).error, /declined/);
  const junk = await server({ provider: () => ({ summary: 'x', needs_developer: '', blocks: [] }) }).send({ request: 'x', blocks: about });
  assert.equal(junk.status, 502);
  const crash = await server({ provider: () => { throw new Error('socket hang up'); } }).send({ request: 'x', blocks: about });
  assert.equal(crash.status, 502);
  assert.doesNotMatch((await crash.json()).error, /socket/);
});
