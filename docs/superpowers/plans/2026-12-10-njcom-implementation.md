# NJ.com Sports Links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add verified NJ.com school and sport links to Shore Conference school pages without copying NJ.com content or weakening staff access.

**Architecture:** Keep `schools` as school identity and the existing school template. Use small, public link-configuration tables and one plain-JavaScript URL builder; show only verified links for explicitly listed offerings. Start with Marlboro, then expand from a checked inventory.

**Tech Stack:** Plain HTML, CSS, JavaScript, Node's built-in test runner, Supabase Postgres/RLS; no npm packages or build step.

**Spec:** `docs/njcom-integration-design.md` and the December 10 attached project brief. The agreed rebuild plan, `AGENTS.md` and design guide remain constraints.

## Global Constraints

- First deliverable is this plan. Stop before product implementation for Greg's review.
- No production database write without Greg's explicit authorization of the exact scope. Use a separate development project when available.
- Keep NJ.com out of site page-load network requests. Never scrape, copy NJ.com content or infer verification from a URL pattern.
- The site tab must remain open. Resolve the attachment's no-iframe instruction against the December 7 viewer rule with Greg before changing `js/outside-links.js`.
- Keep one `school.html` template, relative internal links, mobile layout, square corners and short labels.

## Review Focus

- A school with no AD or posted games still shows its independently verified school coverage link (Tasks 2, 4).
- A Spring 2027 team uses `2026-2027`, while a January 2027 Winter game also uses `2026-2027` (Tasks 2, 3).
- A link override containing userinfo, a port, encoded slash or a lookalike hostname never renders or saves (Tasks 2, 5).
- A co-op or girls sport has its own explicit mapping; a generic or boys slug is never substituted (Tasks 2, 6).
- An unverified sport falls back only to a verified school homepage; an explicitly disabled link disappears (Tasks 2, 4).

## File map

| File | Intended change |
| --- | --- |
| `supabase/migrations/<generated-version>_njcom_links.sql` | Three additive tables, constraints, grants and RLS; exact version created by the Supabase CLI in the approved development environment. |
| `js/njcom-links.js` | Validate mapping values and build safe school/sport URLs for a selected academic year. |
| `js/njcom-public.js` | Load public configuration once and render the school header, compact sport directory and selected-sport link. |
| `school.html`, `js/school.js`, `css/site.css` | Add link slots and hook existing school/calendar selection into the renderer. |
| `js/public-calendar.js`, `js/calendar.js` | Reuse sport filtering and add a shareable school-year selection for historical coverage. |
| `admin.html`, `js/admin.js`, `js/staff-njcom.js` | Site-admin editor under Website updates; no new login mechanism. |
| `data/njcom-mapping-inventory.csv` | Checked mappings and missing/candidate status for 48 schools and actual offerings. This is research evidence, not a generated second school database. |
| `tests/njcom-links.test.mjs`, `tests/njcom-public.test.mjs`, `tests/staff-njcom.test.mjs` | URL/year/fallback/rendering and role tests. |
| `docs/njcom-integration-design.md`, `docs/superpowers/plans/2026-12-10-njcom-implementation.md` | Approved design, implementation record and review decisions. |

## Task 1: Review gates and exact schema

**Files:** Modify this plan with Greg's decisions; create the migration only after approval.

- [ ] Record Greg's choice for NJ.com viewer versus new-tab behavior, and whether school sport links should use the current calendar with a sport filter or require a separate school sport page. The proposed choice is the existing calendar.
- [ ] Read the connected project name/reference, affected tables, policies and migration history through the project-scoped read-only Supabase connection. Confirm no development project is being mistaken for `ShoreConfNJSite`.
- [ ] Compare the 48 school slugs in `data/school-directory.js` with `public.schools`; record mismatches before designing foreign keys.
- [ ] Create the timestamped migration in an approved development environment. Define `njcom_school_links` keyed by `school_id`; `njcom_sport_links` keyed by explicit site sport key; `njcom_school_sports` keyed by school, sport and optional academic-year exception. The default row has no year; exceptional rows identify a specific July-to-June starting year. No default row may claim an unverified historical offering.
- [ ] Add slug/status/year constraints, exact-host override validation, RLS on all three tables, public read of safe fields, and site-admin-only write policies with both `USING` and `WITH CHECK`. Do not use `shore_private.can_manage_social`, because it grants conference office and own-school AD writes.
- [ ] Run migration and RLS checks in development: anonymous read, invited AD insert/update against own and other schools denied, conference office write denied, site admin write allowed, invalid override rejected. Record actual query results and rollback SQL before any production proposal.

## Task 2: URL builder and fallbacks

**Files:** Create `js/njcom-links.js`; test `tests/njcom-links.test.mjs`.

**Interfaces:** `njcomAcademicYear(date) -> integer`, `njcomSafeUrl(value, kind) -> string|null`, `njcomSchoolUrl(school) -> string|null`, `njcomSportUrl(school, sport, offering, academicYear) -> string|null`, `njcomCoverageLink(...) -> {url,label}|null`.

- [ ] Write tests for the supplied Marlboro school URL, baseball `2025-2026`, wrestling `2026-2027`, June 30/July 1 rollover, Spring/Winter year conversion, historical selection, missing/disabled/candidate rows, explicit override, co-op and gender-specific rows, and unsafe URLs.
- [ ] Run `node --test tests/njcom-links.test.mjs`; confirm the new tests fail because the interfaces do not exist.
- [ ] Implement strict slug and URL parsing. Accept only `https://highschoolsports.nj.com` with no credentials or port and an allowlisted `/school/{schoolSlug}` or `/school/{schoolSlug}/{sportSlug}/season/{YYYY-YYYY+1}` path. Use URL path segments, not school-name slugification.
- [ ] Return a verified school-homepage fallback when the sport link is unverified/missing for that academic year. An explicitly disabled sport or school mapping produces no coverage link.
- [ ] Run the same test command; require all tests to pass. Commit this independent unit on the task branch.

## Task 3: Marlboro mapping inventory

**Files:** Create `data/njcom-mapping-inventory.csv`; update the design note with confirmed facts.

- [ ] Export the current 48 school identities and collect sport keys from `teams`, `data/sport-pages.js` and division lists without treating any of them as proof of an NJ.com page.
- [ ] Manually open the supplied Marlboro homepage, baseball and wrestling destinations, inspect the page title and school/sport/season, and record URL, checked date and status. If automated access is refused, use permitted manual browser verification or leave `candidate`.
- [ ] Check actual Marlboro offerings before enabling sport rows; record level/gender, season, co-op affiliation and source. Keep unconfirmed schools/sports `missing` or `candidate`.
- [ ] Review the CSV for duplicate keys and invented slugs. Commit the pilot mapping evidence separately; no production write.

## Task 4: Public school page pilot

**Files:** Create `js/njcom-public.js`; modify `school.html`, `js/school.js`, `css/site.css`; test `tests/njcom-public.test.mjs`.

**Interfaces:** `loadNjcomLinks(schoolSlug) -> Promise<{school,sports,offerings}>`, `renderNjcomSchoolLinks(root, mappings, selection)`; `selection` includes school, sport key and academic-year start.

- [ ] Write DOM tests for a verified homepage with no games/AD, primary school sport links staying on `school.html` with sport filtering, secondary NJ.com links only on offered rows, selected-sport link, fallback and hidden states. Include a narrow viewport fixture or screenshot check.
- [ ] Run `node --test tests/njcom-public.test.mjs` and confirm the tests fail before implementation.
- [ ] Add a compact Sports section under the calendar introduction and a small selected-sport link by `#team-info`. Reuse the current header action styling for the school homepage link; avoid a large new card.
- [ ] Load only public link configuration from Supabase once per school page; never request NJ.com on page load. Re-render when `shore:calendar-view` changes. Preserve the sitewide outside-link handler and its accessibility text.
- [ ] Run the public tests and inspect Marlboro, Colts Neck and Shore Regional at phone and desktop widths. Commit after evidence is recorded.

## Task 5: Site-admin configuration

**Files:** Modify `admin.html`, `js/admin.js`, `css/site.css`; create `js/staff-njcom.js`; test `tests/staff-njcom.test.mjs`.

- [ ] Write tests for visible site-admin controls, hidden controls for AD/conference office, school search, status counts, validation errors, Test link, and save/update of only the chosen school/sport.
- [ ] Run `node --test tests/staff-njcom.test.mjs`; confirm failing tests.
- [ ] Add one Website updates section with school mapping, sport defaults and school-sport offering rows. Label `candidate` and `missing` plainly. Use `js/njcom-links.js` validation before save and rely on RLS/constraints as the security boundary.
- [ ] Run tests and manually verify an AD cannot write another school's row in development through a direct Supabase request. Commit the editor and test evidence.

## Task 6: Historical years and conference rollout

**Files:** Modify `js/public-calendar.js`, `js/calendar.js`, `js/njcom-public.js` for year selection; extend inventory and tests.

- [ ] Decide how public year selection maps to the existing calendar filters and subscriptions. Use the July 1 academic-year start in `?year=YYYY`, validate the range, and keep the selected year through a sport link. Do not relabel Spring's `season_year` as NJ.com's start year.
- [ ] Write tests for the selected year, prior years with no verified offering, and manual year-specific exceptions; run them failing, implement, then rerun passing.
- [ ] Verify every additional school and sport slug manually. Prioritize the five cited schools, then the remaining directory; include boys/girls, co-ops, track, cross-country, girls wrestling, ice hockey and flag football. Publish only verified rows.
- [ ] Test that an unpublished team, an absent AD account, and a school with no schedule do not create invented offerings or suppress a verified school homepage.

## Task 7: Regression and release review

**Files:** Update this plan with results and the PR description; no direct `main` edits.

- [ ] Run relevant Node tests, including `outside-links`, `team-info`, `school-directory`, calendar, tournament, staff role and the new NJ.com tests. Record commands, counts and failures accurately.
- [ ] Check school pages, conference calendar, tournaments, divisions, admin, keyboard focus, mobile layout and viewer/new-tab behavior in a browser. Confirm links never replace the site tab.
- [ ] Inspect the diff for unrelated contributor changes. Open a PR for Greg to review; do not merge or push during setup without his explicit go-ahead.
- [ ] Present the exact migration, project reference, affected records, rollback and verified development results for a separate production approval. Apply nothing to production as part of the code PR alone.

## Acceptance criteria and estimate

Marlboro's school and offered-sport links use manually verified identifiers; the baseball and wrestling examples build the correct academic-year URLs. Missing, candidate, disabled and unsafe values are absent or use the explicitly verified school fallback. School sport names stay internal. Direct database requests cannot let ADs or conference office change mapping rows. All 48 schools have an inventory status, while only verified rows become public. Browser checks cover phone and desktop; regression results are reported from actual runs.

Estimated effort after approval: 5–10 working days, with manual verification the largest uncertainty. External access restrictions, NJ.com URL changes, the viewer decision, incomplete historical offerings and the absence of a separate development Supabase project can delay rollout. None justifies a production write without Greg's scoped authorization.
