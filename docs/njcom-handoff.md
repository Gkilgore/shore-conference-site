# NJ.com work: pickup note (updated 2026-12-11)

Merged into `main` on 2026-12-11 (from `feature/njcom-school-coverage`).

## Pick up at home

1. Pull `main`. The school-page merge is `d8ef047`. Open `school.html?school=marlboro` to check the new tabs, School info and team cards.
2. Open [Staff → Schedule Builder](../admin.html#committee) as a site or conference admin, or use the [standalone preview](../committee-builder.html). Choose schools and playing dates, generate matchups, and review the division grid and schedule checks. Release the fictional games to the AD and public school previews; they start with **Time and location TBD**. Saved changes now stay in this browser. **Save backup file** opens a JSON file in a new tab to save; **Open backup file** restores it on another computer. See the [Schedule Builder plan](schedule-committee-builder.md) for the decisions and remaining work before connecting it to live calendars.
3. Open a sport with recently added brackets, such as `sport.html?sport=girls-basketball`, then pick 2026 and open **Live bracket**. The Dec. 11 batch adds 66 links. The two 2019 hockey finals still need their 2018–19 brackets. The saved NJ.com lookup had no entries for them.

## At work: start here

Home is blocked by NJ.com, so the tournament bracket IDs get collected from work, which is on a different connection.

1. `git pull` on `main`, or clone `https://github.com/Gkilgore/shore-conference-site` (Node 20 or newer, no npm install).
2. From the repo folder: `node tools/njcom-brackets.mjs .`
   It reads one NJ.com bracket list per tournament sport and season (about 100 pages, 1.5 s apart). It waits on its own
   if NJ.com says to slow down, and a rerun skips pages it already has (`brackets/`).
3. It writes `brackets.json`. Tell Claude: "apply brackets.json to data/sport-pages.js per docs/njcom-handoff.md".
   Claude needs only that file. Don't commit `brackets/` or `brackets.json`.
4. Quick check after: open a sport page (e.g. `sport.html?sport=girls-soccer`) and press Live bracket on a past season.

## Done

- School pages: NJ.com coverage link in the side column, the Teams list's NJ.com buttons and the Coverage link. These open in the shared viewer, like Live bracket.
- Production Supabase (ShoreConfNJSite): `njcom_links` migration applied (version 20261211045039).
- Loaded on 2026-12-11: 47 schools, 29 sports, 2,557 team-season rows. Ocean Academy is not on NJ.com, so it has no row.
  - 19 schools (Holmdel through Ocean Township, alphabetically) use the team list from their NJ.com school page.
  - The other 28 use the site's sport list, with addresses assumed from NJ.com's pattern. Greg decided this and will hand-check them.
  - Spring teams link to 2025-26. Fall and winter teams link to 2026-27, plus 2025-26 for the year picker.
- Greg's rule: do not verify links by requesting NJ.com pages. NJ.com blocked this computer (HTTP 429) after about 300 requests.

## Open

1. **Remaining tournament bracket links.** NJ.com bracket addresses end in an ID number (`/girlssoccer/brackets/season/2025-2026/10452`). NJ.com lists a sport's brackets at `/{sport}/brackets/season/{YYYY-YYYY}`. Read about one
   page per sport and season, slowly, once the block lifts: `node tools/njcom-brackets.mjs .`
   This writes `brackets.json`. Put each matching ID into `links: { bracket: ... }` on the matching `history` entry in
   `data/sport-pages.js`. No staff edits are published, so that file is the only source.
   Season rule: a fall season `2026` is NJ.com `2026-2027`; a winter season `2026` is NJ.com `2025-2026`.
   Skip the `current` 2027 sample seasons. Only 11 sports have tournament pages: soccer, volleyball, field hockey,
   basketball, wrestling, swimming and ice hockey.
2. **Spring 2026-27 links.** Once NJ.com opens spring 2026-27 pages, add 2026 rows for spring teams. Until then, in the
   current-year view, spring teams link to their 2025-26 team page (any team with no page listed for the year shown
   links to its most recent listed season; fixed 2026-12-14 after Greg found golf, lacrosse and track opening the
   school homepage). Checked by Greg: `boysgolf` and `girlslacrosse` addresses match NJ.com.
3. Greg will hand-check the assumed links. To turn a wrong one off, use the site-admin editor (Website updates → NJ.com coverage).
