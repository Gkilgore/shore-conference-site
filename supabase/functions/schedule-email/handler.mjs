// Emails the ADs of one sent schedule. The browser sends only the schedule's id; the database decides who may ask, who
// the ADs are and who was already emailed, using the caller's own permissions. No service-role key.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, apikey, Content-Type, x-client-info, x-supabase-api-version',
  'Cache-Control': 'no-store',
};
const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
});
const batchSize = 100; // The provider's limit for one batch.

function scheduleName({ gender, level, sport, division }) {
  const plainSport = String(sport ?? '').replace(new RegExp('^' + (gender ?? '') + ' ', 'i'), '');
  return [gender, level, plainSport].filter(Boolean).join(' ') + (division ? ' \u00b7 ' + division : '');
}

function emailFor(recipient, schedule, { fromAddress, replyTo, staffPage }) {
  const name = scheduleName(schedule), games = recipient.games + (recipient.games === 1 ? ' game' : ' games');
  return {
    from: fromAddress,
    to: [recipient.email],
    reply_to: replyTo,
    subject: ('Conference schedule: ' + name + ' \u00b7 ' + recipient.school_name).replace(/\s+/g, ' '),
    text: [
      'The Shore Conference sent ' + recipient.school_name + ' its ' + name + ' schedule: ' + games + '.',
      '',
      recipient.on_platform
        ? 'Sign in to finish the times, locations and buses, then post the games to your school calendar. Families do not see your version until you post it.'
        : 'Sign in to see, print or download it.',
      staffPage,
      '',
      'Reply to this email with any questions for the conference.',
    ].join('\n'),
  };
}

// The same schedule and ADs always make the same key, whoever presses the button: the provider delivers a key once.
async function idempotencyKey(build, group) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([build, group.map(({ school_id, email }) => [school_id, email])])));
  return 'shore-schedule-' + [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export function createHandler({
  supabaseUrl, publishableKey, resendApiKey, fromAddress, fetcher = fetch,
  staffPage = 'https://gkilgore.github.io/shore-conference-site/admin.html',
}) {
  return async request => {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (request.method !== 'POST') return json(405, { error: 'Use POST to email a schedule\u2019s ADs.' });
    const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return json(401, { error: 'Sign in to email ADs.' });

    let body;
    try { body = await request.json(); } catch { /* Answered below. */ }
    if (!body || Object.keys(body).some(key => key !== 'build_id') ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.build_id ?? '')) {
      return json(400, { error: 'Send a valid schedule ID.' });
    }
    if (!supabaseUrl || !publishableKey || !resendApiKey || !fromAddress) {
      return json(503, { error: 'Email isn\u2019t set up yet.' });
    }

    const headers = { apikey: publishableKey, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' };
    const rpc = (name, args) => fetcher(new URL('/rest/v1/rpc/' + name, supabaseUrl), {
      method: 'POST', headers, body: JSON.stringify(args), signal: AbortSignal.timeout(10000) });
    let sent = 0;
    try {
      const auth = await fetcher(new URL('/auth/v1/user', supabaseUrl), { headers, signal: AbortSignal.timeout(10000) });
      if (!auth.ok) return json(401, { error: 'Your sign-in has expired. Sign in again.' });
      const user = await auth.json();
      if (!user.email || !user.email_confirmed_at) return json(403, { error: 'Use your verified staff email.' });

      const answer = await rpc('schedule_email_recipients', { p_build: body.build_id });
      if (answer.status === 401 || answer.status === 403) return json(403, { error: 'This account can\u2019t email ADs about that schedule.' });
      if (!answer.ok) throw new Error('The ADs could not be read.');
      const { schedule, recipients } = await answer.json();
      for (let start = 0; start < recipients.length; start += batchSize) {
        const group = recipients.slice(start, start + batchSize);
        const messages = group.map(recipient => emailFor(recipient, schedule, { fromAddress, replyTo: user.email, staffPage }));
        const delivered = await fetcher('https://api.resend.com/emails/batch', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + resendApiKey, 'Content-Type': 'application/json', 'Idempotency-Key': await idempotencyKey(body.build_id, group) },
          body: JSON.stringify(messages), signal: AbortSignal.timeout(20000),
        });
        if (!delivered.ok) {
          // The key was used with other wording, such as another person's reply address: these ADs already have the
          // email and only the record is missing.
          const refusal = await delivered.json().catch(() => null);
          if (refusal?.name !== 'invalid_idempotent_request') throw new Error('The provider refused the emails.');
        }
        const recorded = await rpc('record_schedule_emails', { p_build: body.build_id,
          p_sent: group.map(({ school_id, email }) => ({ school_id, email })) });
        if (!recorded.ok) throw new Error('The emails could not be recorded.');
        sent += group.length;
      }
      return json(200, { sent });
    } catch {
      return json(502, { sent, error: 'The ADs couldn\u2019t all be emailed.' });
    }
  };
}
