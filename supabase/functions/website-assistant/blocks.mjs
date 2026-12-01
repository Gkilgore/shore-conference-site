// The Information page's block format, shared by every AI provider: a JSON schema the model must answer in,
// and a check that runs on every answer before an editor sees it. Mirrors js/site-pages.js.

const text = { type: 'string' };
const object = (properties) => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
});

// Every field is required so the schema stays strict; an empty string means "not used".
export const blockSchema = {
  anyOf: [
    object({ type: { const: 'heading' }, text }),
    object({ type: { const: 'paragraph' }, parts: { type: 'array', items: object({ text, href: text }) } }),
    object({ type: { const: 'link' }, text, href: text, note: text }),
    object({ type: { const: 'list' }, items: { type: 'array', items: object({ title: text, text }) } }),
    object({ type: { const: 'facts' }, items: { type: 'array', items: object({ title: text, text, linkText: text, href: text }) } }),
    object({ type: { const: 'cards' }, items: { type: 'array', items: object({ title: text, text, href: text }) } }),
    object({ type: { const: 'intro' }, standfirst: text, paragraphs: { type: 'array', items: text } }),
  ],
};

// What the model returns: a short note for the editor, anything only a developer can do, and the whole page.
export const proposalSchema = object({
  summary: text,
  needs_developer: text,
  blocks: { type: 'array', items: blockSchema },
});

// Same rule as js/site-pages.js: only web, email and on-site addresses become links.
export function safeHref(href) {
  const value = String(href ?? '').trim();
  if (!value) return null;
  if (/^(https?:\/\/|mailto:)/i.test(value)) return value;
  if (/^[#a-z0-9_./?=&%-]+$/i.test(value) && !value.startsWith('//') && !/^[a-z][a-z0-9+.-]*:/i.test(value)) return value;
  return null;
}

const clean = value => typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
const limits = { blocks: 60, items: 24, text: 2000 };

// Turns a model answer into blocks the page can draw, or explains what is wrong with it.
// Empty optional fields are dropped; a link with an unsafe address keeps its words but loses the link.
export function checkProposal(raw) {
  const problems = [];
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.blocks)) return { problems: ['The answer had no page in it.'] };
  if (!raw.blocks.length) problems.push('The suggested page was empty.');
  if (raw.blocks.length > limits.blocks) problems.push('The suggested page had too many blocks.');
  const link = (words, href) => {
    const safe = safeHref(href);
    if (href && !safe) problems.push('Dropped an unsafe link address for “' + clean(words) + '”.');
    return safe ?? '';
  };
  const blocks = raw.blocks.slice(0, limits.blocks).map(block => {
    const items = Array.isArray(block?.items) ? block.items.slice(0, limits.items) : [];
    switch (block?.type) {
      case 'heading': return clean(block.text) && { type: 'heading', text: clean(block.text) };
      case 'paragraph': {
        // A paragraph saved as one text (as the page also allows) is one piece.
        const pieces = Array.isArray(block.parts) ? block.parts : [{ text: block.text, href: '' }];
        const parts = pieces.map(part => {
          const href = link(part?.text, part?.href);
          return href ? { text: clean(part.text), href } : { text: clean(part?.text) };
        }).filter(part => part.text);
        return parts.length && { type: 'paragraph', parts };
      }
      case 'link': return clean(block.text) && { type: 'link', text: clean(block.text), href: link(block.text, block.href), note: clean(block.note) };
      case 'list': {
        const list = items.map(item => ({ title: clean(item?.title), text: clean(item?.text) })).filter(item => item.title || item.text);
        return list.length && { type: 'list', items: list };
      }
      case 'facts': {
        const facts = items.map(item => {
          const fact = { title: clean(item?.title) };
          const href = link(item?.linkText || item?.title, item?.href);
          if (clean(item?.linkText) && href) Object.assign(fact, { linkText: clean(item.linkText), href });
          else if (clean(item?.text)) fact.text = clean(item.text);
          return fact;
        }).filter(fact => fact.title);
        return facts.length && { type: 'facts', items: facts };
      }
      case 'cards': {
        const cards = items.map(item => ({ title: clean(item?.title), text: clean(item?.text), href: link(item?.title, item?.href) }))
          .filter(card => card.title);
        return cards.length && { type: 'cards', items: cards };
      }
      case 'intro': return clean(block.standfirst) && { type: 'intro', standfirst: clean(block.standfirst),
        paragraphs: (Array.isArray(block.paragraphs) ? block.paragraphs : []).map(clean).filter(Boolean) };
      default:
        problems.push('Left out a block the page cannot show (' + clean(block?.type || 'unknown') + ').');
        return null;
    }
  }).filter(Boolean);
  // Every piece of text in a block, however deeply it sits.
  const strings = value => typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(strings)
    : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
  if (blocks.some(block => strings(block).some(value => value.length > limits.text))) problems.push('A block had more text than the page allows.');
  const fatal = !blocks.length || raw.blocks.length > limits.blocks || problems.includes('A block had more text than the page allows.');
  return {
    blocks: fatal ? null : blocks,
    summary: clean(raw.summary).slice(0, 1200),
    needsDeveloper: clean(raw.needs_developer).slice(0, 800),
    // Dropped links and blocks are told to the editor; they don't stop the proposal.
    notes: problems.filter(problem => !problem.startsWith('The suggested page') && problem !== 'A block had more text than the page allows.'),
    problems: fatal ? problems : [],
  };
}
