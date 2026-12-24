// Emails each AD once when the conference sends a schedule. Requires a signed-in conference account.
import { createHandler } from './handler.mjs';

Deno.serve(createHandler({
  supabaseUrl: Deno.env.get('SUPABASE_URL'),
  publishableKey: Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY'),
  resendApiKey: Deno.env.get('RESEND_API_KEY'),
  // The same verified sender as the transportation email, unless schedules get their own.
  fromAddress: Deno.env.get('SCHEDULE_EMAIL_FROM') ?? Deno.env.get('TRANSPORTATION_EMAIL_FROM'),
  staffPage: Deno.env.get('STAFF_PAGE_URL') ?? undefined,
}));
