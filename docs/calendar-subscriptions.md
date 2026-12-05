# Calendar subscriptions

Families choose a school, a team (sport, gender and level), or the conference. “Subscribe for updates” opens an app chooser with Apple Calendar, Google Calendar, and a copyable URL for Outlook or other apps. The one-time copy is a **Download PDF** button: a printable list of the chosen calendar's games in date order, with the school's logo at the top and its color across the table header (the conference's logo and navy for a conference calendar). Columns: Date, Time, Home/Away, Game, Location. Home/Away shows on a school calendar, and on a conference calendar narrowed to one school (read from that school's side, home school listed first); a conference calendar of all schools leaves it out, since each game already reads "Away at Home". The PDF is made in the browser from the games the page already loaded (`js/schedule-pdf.js`, using jsPDF 2.5.2 and jspdf-autotable 3.8.4 from jsDelivr, pinned with integrity hashes and loaded only on click), and it does not get later changes. There is no .ics download: the calendar function refuses `download=1`, and serves its `.ics` feed only for subscriptions. Subscriptions include every date, not just the displayed month.

A sport matches however a school typed it: "Boys Basketball", "basketball" and "Basketball" are one sport (`sportKey` in `js/public-calendar.js`, and the same rule in the calendar function). The Subscribe page lists the sports the chosen calendar actually has games in, named without Boys or Girls, and loads every sport before narrowing to the chosen one, so its game count and PDF are right even before the calendar function is redeployed. Calendar-app subscriptions for one sport rely on the function, so they match this way once it is redeployed.

Transportation details appear only on the owning school's feeds. Coach information, contact emails and transportation notes stay private. A bus-confirmation field is not used.

## Implementation

- Plain HTML/CSS/JavaScript, no installed dependencies or build step.
- A public, read-only `public-calendar` Supabase Edge Function serves live JSON for the public pages and RFC 5545 `.ics` feeds for calendar apps. Calendar apps cannot supply staff login headers. This endpoint intentionally accepts unauthenticated GET requests; staff writes still require their existing login and database rules.
- Server credentials come only from Supabase's built-in environment. No credential values belong in files. Database tables keep their existing staff-only read rules; the endpoint selects and returns only approved public fields and checks publication on every request.
- Stable game UIDs and revision numbers preserve identity when date, time, opponent or status changes. Canceled school games use `STATUS:CANCELLED`; postponed games are labeled and tentative. Conference matching is rechecked on every read. Events removed from the returned conference calendar disappear when a subscriber refreshes the complete feed.
- Times use America/New_York with daylight-saving rules. End times are unspecified because ADs do not enter them. Text is escaped and folded by UTF-8 byte length.
- Updates arrive at the calendar provider's next refresh, not as immediate push notifications. Google requires adding a URL in its web calendar. Do not promise a refresh interval.

## Deployment and verification

Use only test project `jrtcyihpdrcnhxgproyw`. Apply the team publication and reviewed-publication migrations, run `supabase/tests/team-schedule-publication.sql`, and deploy `public-calendar` with JWT verification off. Verify publication through the Schedule review controls. Never deploy to the live project from an agent session.

Run `node --test tests/*.test.mjs` locally. A saved draft must not change any public response. A reviewed published update must retain its UID, advance its revision, and update matching; withdrawn schedules must disappear. Add a test subscription in Apple, Google and Outlook and confirm the next refresh applies published edits without duplicates. Phone (390px) and desktop visual checks are required.

The migration and `public-calendar` function were deployed to test project `jrtcyihpdrcnhxgproyw` on November 6, 2026. Database checks passed for own-school publication, rejection of cross-school publication and game edits, anonymous access restrictions, and bus edits advancing feed revisions. All public tables still have RLS enabled.

Deployed endpoint checks passed: school counts were 11/13/9, the conference returned 11 matched games without transportation, a team ICS feed used Eastern Time, and a temporary time change and cancellation appeared with the same UID. The canceled game left the conference feed. Original game details were restored and all three schools were left unpublished. Unpublishing returned empty school feeds.

Real Apple/Google/Outlook refresh checks and the remaining phone/staff visual checks are still manual follow-up items. Browser automation stopped before those layout checks could finish. The user authorized merging with these limits recorded.

For a local fictional-data preview, run `node tests/preview-server.mjs` and open `http://127.0.0.1:8001/subscribe.html?school=marlboro`. This server never contacts Supabase and deliberately leaves Shore Regional unpublished to exercise the private-school state. Its localhost subscription links are for layout checks only; phone and Google servers cannot subscribe to localhost.

Sources: [iCalendar RFC 5545](https://www.rfc-editor.org/rfc/rfc5545), [Google: add a public calendar from URL](https://support.google.com/calendar/answer/37100), [Supabase Edge Function authentication](https://supabase.com/docs/guides/functions/auth).
