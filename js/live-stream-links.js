// Checks a school's live stream link and tidies it into one standard form (a full https:// address).
// Shared by the staff Live Stream Link tab and the school page. No page access, so tests can run it.
const liveStreamExample = 'https://www.nfhsnetwork.com/schools/your-school';

// Returns { url } for a good link, or { problem } with one sentence saying what to fix.
function liveStreamLink(input) {
  const wrong = { problem: 'Paste the full web address of your live stream page, like ' + liveStreamExample + '.' };
  let text = String(input ?? '').trim();
  if (!text || /\s/.test(text)) return wrong;
  // "www.example.com/live" is accepted and saved as https://www.example.com/live.
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = 'https://' + text.replace(/^\/+/, '');
  let link;
  try {
    link = new URL(text);
  } catch {
    return wrong;
  }
  if (link.protocol === 'http:') link.protocol = 'https:';
  if (link.protocol !== 'https:' || link.username || link.password) return wrong;
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(link.hostname)) return wrong;
  const url = link.href;
  if (url.length > 300) return { problem: 'That link is too long. Use the address of the stream page itself (300 characters or fewer).' };
  return { url };
}
