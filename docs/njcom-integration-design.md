# NJ.com sports links — proposed design

December 10, 2026. Proposal for Greg's review; no product code or production database change is authorized by this document.

## Findings

- `data/school-directory.js` contains 48 member-school identities. `school.html?school=…` is the single public school page, including for schools with no AD account. `schools.html` is a school directory, not a sports directory.
- The school header already holds Subscribe, Athletics site and Live stream links (`school.html`, `js/school.js`). `js/team-info.js` draws a division line when a calendar team is selected. There is no public school sports listing and no school-specific sport page. `sport.html` is a conference sport/tournament history page; its school names link back to `school.html`.
- `schools` holds school identity. `teams` holds school, sport, gender, level and season; `team_seasons` marks years offered. Those rows are readable by authorized staff, not anonymous visitors. There is no `sports` or `school_sports` table. Calendar sport filters reflect posted games, so they cannot prove that a school offers a sport when no schedule is posted.
- `js/staff-teams.js` already selects school years. `js/team-info.js` and `js/staff-teams.js` use July 1 as the school-year boundary. The database's `season_year` means the starting year for Fall and Winter, but the playing year for Spring. The NJ.com `{academicYear}` is always the July-to-June pair, such as `2026-2027`, including for Spring 2027.
- `js/outside-links.js` handles NJ.com URLs in the site viewer and supplies an Open in a new tab button. The December 7 rule in `AGENTS.md` and `docs/design-guide.md` calls for that behavior when framing works. The attachment requests no iframe and new-tab links. Greg needs to decide whether this integration is an exception before implementation; the proposed implementation follows the existing rule until he does. A link must never replace the site's tab.
- `admin.html` already has School settings and Website updates. `js/staff-branding.js`, `js/staff-live-stream.js` and `js/staff-website.js` show patterns for public school resources and administrative forms. Current RLS uses verified invited accounts and school-scoped predicates. Conference office access is read-only for school schedules; site admins can maintain shared configuration.
- The latest commit, `09b3ad7`, added the preliminary NJ.com feature note. The working tree was clean at the start of this audit. The more recent My Teams and migration changes are already on `main`; this proposal does not edit them.

The three supplied Marlboro URLs could not be opened through the available web reader on December 10. They and the five school identifiers in the brief remain **candidates**, not verified live mappings. No response headers or successful in-frame rendering were established by this audit.

## Proposed data model

Use existing `schools` as the only school identity and `teams`/`team_seasons` as the staff's offered-team records. Add three small link-configuration tables in one additive migration, after review in a separate development project:

| Table | Key and content | Public read / write |
| --- | --- | --- |
| `njcom_school_links` | `school_id` FK to `schools.slug`; `njcom_slug`, optional `homepage_override`, `enabled`, `verification_status` (`missing`, `candidate`, `verified`), `verified_at` | Public reads; site admins write |
| `njcom_sport_links` | Site sport key, such as `boys-basketball`; `njcom_slug`, optional `enabled`, `verification_status` | Public reads; site admins write |
| `njcom_school_sports` | `(school_id, sport_key, academic_year_start)` linked to the two tables; nullable year for a default row, a specific July-to-June start year for an exception; `offered` boolean, optional `url_override`, `enabled`, `verification_status` | Public reads offered rows; site admins write |

The last table is the **published link inventory**, not a second schedule or team database. One default row means staff have checked whether that school offers that sport; no row means unknown and produces no sport link. A year-specific row overrides that default only for the stated academic year, including a different URL or `offered = false`. This is needed because `teams` is private and absent for schools without AD accounts. A future reconciler can compare it with `teams` and `team_seasons`, but it must not silently publish an inferred offering. Do not create per-year rows by default or assume an offering today existed historically. Use a `NULLS NOT DISTINCT` unique rule (or equivalent partial indexes) so there is only one default row per school and sport.

Before schema work, confirm the current production migration history and RLS through the project-scoped read-only connection. The migration must enable RLS on every new table, grant only the required operations, use an explicit site-admin predicate for all writes, and check both old and new rows on updates. `conference_office` and AD accounts get no mapping writes. Public reads may show only configuration, never invitation or private schedule data. Validate slugs with strict lowercase path-segment checks and overrides with exact HTTPS host `highschoolsports.nj.com`, no credentials, port, unsafe encoding or unexpected path. Revalidate in browser code before rendering. A syntactically valid link is still a candidate until a person confirms it.

## Public behavior

Create `js/njcom-links.js` as the only URL builder and validator. Its input is school mapping, sport mapping, optional school-sport override and an academic-year starting integer. It returns a safe URL or no link. A verified school link can show in the existing school header alongside Athletics site. Add a compact Sports section to `school.html`, grouped by existing season names, using only `offered` entries. Each sport name links to our school calendar prefiltered to that sport; a separate "View on NJ.com" link goes to verified coverage. The selected calendar sport gets one small NJ.com link beside the existing division line. There is no new `school-sport.html` in the pilot. Do not add NJ.com coverage to `sport.html` as though it were a school team page.

When a sport-season destination is missing or unverified, show the verified school homepage link instead, clearly labeled "NJ.com school coverage"; otherwise omit the external link. An explicitly disabled sport link is hidden. Disabled schools, candidate slugs and malformed configurations never render as working links. Do not fetch NJ.com from public page loads. Use the existing viewer policy if Greg leaves it in force; confirm frame headers **and actual rendering** for each type of NJ.com page before enabling it in the viewer. If framing fails, change `js/outside-links.js` to open that type in a new tab while preserving the site tab.

The school calendar currently has no academic-year selector. The pilot uses its chosen team/date where available, or the current July 1 academic year for the header/list. Historical navigation must be added before claiming historical sport links on public pages; a year selector updates the URL (`school.html?school=marlboro&year=2025`) and the NJ.com link together. The selection must not imply that a school offered every sport in every past year.

## Administration and mapping

Add an **NJ.com links** section under Website updates, visible and writable only to site admins. It shows all 48 schools, their mapping status and offered-sport count, with school search. Editing a school includes slug, enable switch, homepage override and a manual Test link. Sport defaults live in the same section; school-sport rows include offered, enable, verification and override. Conference office and AD users may view a read-only status list only if Greg requests it; the pilot needs no new access. Use the existing invited-account model and enforce the restriction in RLS, not just by hiding controls.

Seed only manually verified Marlboro mappings for the pilot. Build a 48-school inventory from `schools`/`data/school-directory.js` and an explicit sport-key list from existing team names, `data/sport-pages.js` and division lists. Mark every unconfirmed slug or offering `candidate`/`missing`; record source URL, checked date, checker, sport/gender, season and co-op home school in a documentation CSV. Check boys/girls variants, co-ops, track variants, cross-country, girls wrestling, ice hockey and flag football one by one. Use permitted public pages or a human browser check; stop at access restrictions. Never generate NJ.com slugs from school names or mark a pattern-generated URL verified.

## Dependencies, risks and open decisions

1. Greg decides the viewer versus new-tab conflict. This is a change to an agreed sitewide link rule if the attachment's no-iframe instruction wins.
2. Confirm the 48-school directory against `schools` and inspect live schema/policies read-only. No production migration or data write is included in this first pass.
3. Pilot Marlboro with manually verified homepage and offerings; review its phone and desktop placement before rollout.
4. Roll out mappings only as verification is completed. External page structures, page availability and framing policy can change; the site should hide or fall back safely.
5. Confirm whether historical sport offerings need full archival accuracy. The current staff `team_seasons` history is not complete enough to infer that alone.

Estimated implementation after approval: pilot 1–2 days, administration and database rules 1–2 days, manual mapping 2–5 days depending on access and how many sport offerings can be verified, regression and review 1 day. These are planning estimates, not completed work.
