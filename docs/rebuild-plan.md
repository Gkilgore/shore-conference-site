# Shore Conference Scheduling Site — Rebuild Plan

November 5, 2026 · Greg Kilgore and Alexa

**Staff sidebar and conference scheduling (Greg, December 14, 2026):** Staff use one sign-in and see the school and conference tools assigned to their email in the sidebar. Site admins can grant conference scheduling to an AD or to a scheduler without a school. Schedulers can create, resume, delete and send their own unfinished schedules. Each send delivers private assignments; ADs decide when to post. Conference-wide list editing, management of other creators' drafts and staff access keep their existing permissions. This supersedes the director-only builder decision below. The scheduling-access migration was verified on ShoreConfNJ-Test and activated in production December 15 with Greg?s approval. No scheduler grants were added at activation.

**Schedule Builder division rosters, December 13, 2026 (Greg):** Choosing a division selects its schools from the published alignment for the schedule's sport, gender, season and year. Changing those choices refreshes the roster. Use that year's list when available; otherwise identify the latest earlier edition being used. Never select schools from another sport, gender, season or a future edition. Staff can adjust the schools afterwards; reopening saved work preserves its roster. Selecting schools does not edit the conference alignments.

**Divisional games, matching and alerts, December 12, 2026 (Greg):** Divisional schedules are built and sent by people with Schedule Builder access. Today that is only the conference director roles (conference office and site admin); there is no separate Schedule Committee role, and that stays as is. Each AD then posts their own games from that schedule to the school calendar, and a game posted this way is a Divisional game: it is marked Divisional on the school and conference calendars and in feeds. ADs may change any detail of a posted divisional game (date, opponent, time, location, bus, status, notes), but cannot delete it; the same conference director roles can. When an AD changes a game involving another AD, nobody is emailed or alerted outside the site; both schools' Match checks show it as Not matched (this already worked). Between two schools on the platform, only matched games appear on the conference calendar (already true); one-school "Listed by" listings and conference-schedule placeholders for schools without AD access stay until those schools join. See [Schedule Builder](schedule-committee-builder.md#divisional-games).

**Saved schedules, December 12, 2026 (Greg):** A dedicated staff sidebar tab manages unfinished Schedule Builder saves, with search, preview, continue and confirmed deletion. Conference/site admins access the full list; ADs access only saves they personally created. This does not add an AD builder or manage saved schools/locations. Sending assignments removes finished work from the unfinished list and its linked browser copy; sent delivery records remain for assignments and conference defaults. Its database update was activated in ShoreConfNJ-Test and production on December 12 with Greg's approval; see [Saved schedules](saved-schedules.md).

**Division alignments, December 12, 2026 (Greg):** Conference admins and site admins maintain alignments in the dedicated Divisions sidebar tab (`admin.html#divisions`), outside Website updates. Its published alignments govern active division information across public lists, school and staff displays, sport pages and Schedule Builder. Private edits remain drafts until Publish changes. Existing saved lists supply the baseline for sports the office has not changed.

**Schedule Builder team setup, December 12, 2026 (Greg):** Sending a team schedule must reuse the school's matching sport/gender/level/season team or create it when missing, add it to the sent year, and show the private assignments inside that team's My Teams page as NOT POSTED. School team creation and Schedule Builder use a controlled sport dropdown instead of typed sport names. Existing team names and games are preserved. Its database migration was activated in ShoreConfNJ-Test and production on December 12 with Greg's approval; see `schedule-committee-builder.md`.

**Environment correction, December 5, 2026:** `ShoreConfNJSite` (`jrtcyihpdrcnhxgproyw`) is the production database backing the live website, not test or staging. Development requires a separate local/test environment; none is established by this document. Historical results retain their dates and scope. Production changes need Greg's explicit authorization.

**Schedule Builder decision, December 11, 2026 (Greg):** The office builds and checks a divisional master, then sends private school assignments. ADs can change dates, opponents and other details, add times and transportation, save privately, and explicitly post a finished game to their own calendar. Sending does not publish school calendars. For a conference member without AD access, use an active opponent's posted listing, or the sent master default on the conference calendar while no posted listing supersedes it. This replaces the former committee-release/public-placeholder proposal. Ordinary school game entry and CSV imports keep their existing save-and-post behavior; the private assignment stage happens before that boundary. Implementation is on the Schedule Builder branch; its database migration and calendar function were activated in production on December 11 after hosted tests on ShoreConfNJ-Test. See [Schedule Builder](schedule-committee-builder.md).

**Schools that don't use the calendar, and no pressure to match, December 24, 2026 (Greg):** A school that uses the calendar can update its games, and those updates carry over to a conference school that doesn't: the game shows on that school's own page and feed, marked Not confirmed by that school. This follows Greg's December 8 decision and replaces "nothing one school enters appears on another school's calendar" for those schools only. Between two schools that both use it, neither changes the other's calendar, and nothing makes ADs match entries; My Teams notes quietly that the other school lists something different, and Overview shows the alert described below. Live December 24 with Greg's approval (`public-calendar` version 20). **A school can follow other schools' schedules (Greg, December 24).** The school's AD, the conference office or a site admin ticks one box (School settings, Schedule). In a game against a school that runs its schedule here, that school's version shows, home or away, on both the follower's page and the conference calendar. The follower keeps its tools and its other games. This is separate from "Using the platform", which takes the AD's tools away and only the office changes. When neither or both schools follow and their time or place differs on the same day, the conference calendar shows the home school's version, and when neither follows, both ADs' Overview shows an alert that says what differs so they can correct it (Greg, December 24). The alert also covers a different date; that game stays off the conference calendar until the dates agree. Live December 24 with Greg's approval (database update `20261224141145_follow_schedules`, `public-calendar` version 21); every school starts with the box off.

## 1. How it works

- **One database of games.** Every calendar is built from it: each school's page, the conference calendar, and the subscribe links parents add to their phones. Nobody edits a calendar file by hand.
- **Each school owns its schedule.** Only that school's Athletic Director (AD) can add, import or edit its games. Nothing one school enters appears on another school's calendar, except for a conference school that doesn't use the calendar (see December 24 above).
- **Saving posts the game (Greg's November 12 update).** For school schedules, saving a game or completing an import posts it to the public schedule; there is no draft or Publish step. This replaces the November 6 "review before publishing" decision. Games that were private before the change stay private until an AD posts them. See `posting-on-save.md`.
- **The conference calendar is built by matching.** When two member schools publish the same game, it appears on the conference calendar automatically. If the time or place differs, the home school's version shows.
- **Opponents come from searchable school names.** Each AD can find Shore Conference and NJSIAA schools while entering a game. Schools an AD saves join one shared list every AD can pick from; site admins clean it up (Greg, December 11, 2026, replacing the private per-school lists). A match identity exists only while the school has AD access; a matched game between nonmember schools stays on their school calendars and never enters the conference calendar.
- **Tournaments are the one exception** (Greg's November 9 update). Conference admins import or generate a bracket, schedule its games, review and publish. Conference publication places each game on the conference calendar and confirmed participating schools' calendars. ADs manage their own tournament transportation. See `tournaments-design.md` for the implemented workflow.

## 2. Who can do what

| Role              | Can see                                                                    | Can change                                                       |
|-------------------|----------------------------------------------------------------------------|------------------------------------------------------------------|
| Public            | School pages, conference calendar, subscribe links                         | Nothing                                                          |
| School AD         | Their school's full schedule, including transportation                     | Their own school's teams, games, transportation, logo and colors |
| Conference admin  | Every school calendar, the conference calendar, the list of unlinked games | AD invitations, school assignments and conference-owned tournaments; school schedules stay read-only |
| Site admin        | Everything (Greg and Alexa)                                                | Schools, AD accounts, conference-admin access, fixes               |

**Bus times and entered early-dismissal times** show on each game on the owning school's calendar and school-specific feeds, never on another school's calendar or the conference calendar. An early-dismissal time appears only when the AD enters one.

When an AD saves a scheduled game with a bus departure time, the school transportation contact receives an email and the AD is copied. Neither the provider nor a bus-confirmation field determines the game's status.

**Staff access (Greg's November 6 update):** Several invited AD/staff accounts may share a school, and several accounts may be conference admins. Conference admins can add, reassign or remove AD access. Site admins can also manage conference admins and enroll a directory school by assigning its first AD. These tools cannot grant site-admin access or change the signed-in administrator's own access. Every change checks current permissions and the reviewed account version. Removing an invitation blocks future school database access and matching identity even with an existing login token.

**Public updates:** Each school page identifies the season, year and teams actually posted, followed by recent published game changes. A saved change is public straight away. Withdrawing a schedule hides its old game details from public history, including after reposting.

**School social media (Greg's November 15 update):** ADs save the link to their own school's Instagram, Facebook and X accounts. Conference admins and site admins can do this for any school. See `social-media.md`.

**School branding:** ADs upload their logo and pick two colors in the admin area. The site chooses black or white text automatically so it stays readable, and the AD previews the page before saving.

## 3. Matching rules

A game goes on the public conference calendar only when both schools are conference members, both have published it, and all of these match: sport, gender and level; date; start time; location; home and away mirrored; each school lists the other as its opponent. Games between any two schools with active AD access can match on their own schedules, but nonmember games never appear on the conference calendar. A school without an AD invitation is not a match identity. Transportation is ignored for matching.

**One-school listings.** Some conference schools may not use the platform. When a member school posts a game against a conference member with no AD account, that game appears on the conference calendar by itself. Subscribed feeds note that it is listed by the posting school; public pages show no Listed by or Matched line (Greg, December 21, 2026). It still needs a posted schedule and a start time. Once the other school has an AD account, its games go back to normal two-school matching.

If one school follows other schools' schedules, the other school's game appears by itself. Otherwise, if two schools on the platform list the game on the same day but the time or location differs, the conference calendar shows the home school's version (December 24, 2026). It stays off only when one school hasn't entered it, the date or team differs, or both say they are home (or away). A matched game that either school publishes as postponed or canceled stays on the conference calendar with that status, so visitors can see what changed (Greg's November 9 update). Saving or importing a game publishes it immediately; deleting a game removes its public copy immediately. Public matching is checked against the saved public copies on each calendar/feed read.

**AD status line (replaced December 24, 2026: see the top of this plan).** Each game against an active platform school showed its status in the AD's admin screen:

- LinkedBoth schools entered the same game. It appears on the conference calendar only when both schools are members.
- Not linkedColts Neck hasn't entered this game
- Not linkedTime doesn't match (or date, location, home/away)

It names the field that differs but never shows the other school's values.

**Conference office view:** the full conference calendar plus every unlinked conference game and the reason. View only. When a game should link and doesn't, the office contacts the two ADs.

## 4. Data tables

| Table            | What it holds                                                                                    |
|------------------|--------------------------------------------------------------------------------------------------|
| schools          | Name, short name, subdomain, logo, two colors, conference member yes/no                          |
| teams            | School, sport, gender, level (Varsity, JV, Freshman), season                                     |
| games            | Owning school, team, date, start time, opponent and directory key, home/away, location, status, notes |
| opponent_directory | Shared New Jersey school names and stable identifiers                                             |
| school_opponents | Legacy shortlist table, kept for history and no longer used by the app                            |
| transportation   | Game, bus departure, pickup location, return time, optional early dismissal, notes                |
| team_publications | Which team/season-year schedules have been published and when                                   |
| published_games  | Last approved public game values, kept separate from working drafts, with stable calendar IDs    |
| publication_updates | Approved season notices and recent public game changes; withdrawn game history stays private |
| staff_access_audit | Internal record of invited-access additions, changes and removals                            |
| users            | Name, email, role (AD, conference office, site admin), school                                    |
| conference_links | The two matched games and when they linked (created by the site)                                 |
| tournaments | Conference-owned bracket, participants, schedule and results, with private drafts and approved snapshots |
| tournament_transportation | Each participating school's own bus details for a published tournament match |
| school_social_accounts | The link to each school's Instagram, Facebook and X account; posts are never stored (see `social-media.md`) |
| school_live_streams | One link per school to where it streams its games, shown as a Live stream button (see `live-stream-links.md`) |
| tournament_updates | Approved tournament match changes used by public calendar history |

A game's opponent is picked from search results in the game editor. An AD can save a school name and optional address to the shared saved-school list, or use the name for one game only. Old games with a one-off name keep that name. Only two schools with current AD access and reciprocal, matching entries can link; only matched conference-member games appear on the conference calendar.

## 5. Tools

| Piece            | Tool                         | What it does                                                                                                                                          |
|------------------|------------------------------|-------------------------------------------------------------------------------------------------------------------------------------------------------|
| Pages            | Plain HTML, CSS, JS          | Three templates: school page, conference calendar, admin. The school page reads the address and loads that school from Supabase. No per-school files. |
| Code             | GitHub                       | Every version saved; any change can be undone                                                                                                         |
| Hosting          | GitHub Pages, then Hostinger | Serves the pages. Hostinger pulls from GitHub when changes are pushed.                                                                                |
| Data + logins    | Supabase                     | Tables, AD logins, and who-can-edit-what rules. Spreadsheet-style screen to see or fix any record.                                                    |
| Calendar feeds   | Supabase Edge Function       | Builds the .ics feed fresh each time a phone or Google Calendar checks it                                                                             |
| Calendar display | FullCalendar                 | Draws month, week and list views. Loaded with a script tag.                                                                                           |
| Email            | Resend (free)                | Sends scheduled school-game bus details to the school's saved contact and, when enabled, AD invites and password resets                              |
| Domain           | To be decided                | SportsCal.com, or ShoreSportsCal.com as a fallback. One subdomain per school.                                                                         |

### Why plain HTML, CSS and JavaScript

- Greg already teaches it, so every file is readable.
- No build step or packages to keep updated.
- React's extra tools aren't needed for calendars and forms.
- No separate app at first. The site is mobile-first, and later can be installed on phones (a PWA).

### Calendar feeds and site behavior

- Feeds per team, per school, and for the conference.
- Phones check feeds on their own schedule (every few hours for Google), so edits arrive at the next check.
- Pages open to sports in season, with a filter for the rest.
- CSV import shows a preview and flags problem rows before saving.

## 6. Logins and security

- Supabase Auth stores passwords encrypted and handles password resets. No separate login service (like Clerk) is needed for about 50 accounts.
- **AD sign-up by invite:** Greg sends each AD an invite email from the admin area. ADs sign in with Google using their school email (Microsoft sign-in or an email link as a fallback). Only invited addresses get access; anyone else who signs in sees nothing.
- Connect Resend before launch; Supabase's built-in email is for testing only.

**Row Level Security (RLS) is on for every table, no exceptions.** The Supabase key in the pages is public by design. RLS rules are what stop anyone from editing another school's data. Before launch, test them with a fake AD account trying to edit another school's games. The **service_role** key never goes in the code or the repo.

## 7. Hosting and cost

### Build on GitHub Pages first

- No domain or paid hosting needed to build or pilot.
- School pages use `school.html?school=marlboro` until the real domain is ready; subdomains then work with no code change.
- Add the github.io address to Supabase's allowed redirect URLs.

### Then Hostinger and Supabase Pro

- Hostinger's Business plan supports a wildcard subdomain, so all 48 school addresses work at once. Confirm SSL covers every subdomain.
- Supabase's free plan covers building and the pilot, but pauses after a week idle and has no backups. Move to Pro (from \$25/month) before rollout.

## 8. Build order

1.  **Database and logins:** tables, three test schools (Colts Neck, Marlboro, Shore Regional), test AD accounts
2.  **AD admin area:** add, edit, postpone and cancel games; transportation; CSV import
3.  **Public school pages:** colors, logo, teams, calendar
4.  **Calendar feeds** per team, school and conference
5.  **Matching:** the match check, status line, conference calendar

&nbsp;

6.  **Conference office login:** view only, unlinked-games list
7.  **Spring pilot at Marlboro** with coaches Greg knows, using Colts Neck and Shore Regional to test matching
8.  **Roll out to all 48 schools**, using the current NJSIAA roster including Ocean Academy (approved November 6; see `school-directory-access.md`). School records and reusable page links are ready; invitations and actual schedules are assigned separately.
9.  **Tournament workflow implemented in ShoreConfNJSite, the production project.** Import CSV or generate seeded single elimination with byes, build a master schedule, review and publish. Confirmed participants appear on school calendars and feeds. "Winner of Game 3" slots fill in through reviewed results. ADs manage their own transportation. Further production rollout remains Greg's responsibility; development fixtures require a separate environment.
10. **Later: installable phone app** (PWA) using the same pages and data
11. **Later: tournament titles on school pages.** Each school's page shows how many conference tournament titles it has won, by sport, each linking to that sport's tournament page. The counts come from the same history as the sport pages' Most titles (`data/sport-pages.js` plus the office's published changes). Asked for by Greg, December 7, 2026; not started.

## 9. Working together: Greg and Alexa

Once the basic site is built, Alexa works on it in VS Code with an AI coding agent.

- **Branches and pull requests:** Alexa and her agent work on a branch, never the live version. She opens a pull request, Greg reviews it, and merging puts it live.
- **Rules file for the agent** (`AGENTS.md` or `CLAUDE.md`): plain HTML, CSS and JS only; no frameworks, npm or build tools; where each file lives; never use the service_role key; use the site's existing colors and spacing.
- **Separate environments:** ShoreConfNJSite (`jrtcyihpdrcnhxgproyw`) is production. Use a separate local/test environment for building and agents; do not assume a second hosted project exists. Greg controls production changes and explicitly authorizes their scope.
- **Splitting the work:** Alexa takes styling, page layouts, the AD how-to page and the CSV template. Greg keeps security rules, matching and calendar feeds.

## 10. Upkeep

- **Adding a school** is one row in the schools table plus an AD account. No new code.
- **Each season:** teams carry over; old games stay stored but drop off the main views. Export the games table at the end of each season.
- **AD how-to:** one page covering login, adding a game, CSV import and the status line.
- **Early warning:** the unlinked-games list shows which ADs are entering games inconsistently.

**Still to decide:** site name and domain · sports, levels and season dates to load at launch · who pays for Supabase Pro
