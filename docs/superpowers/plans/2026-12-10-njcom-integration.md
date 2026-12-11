# NJ.com External Sports Integration — Feature Plan

December 10, 2026 · Greg approved the concept in conversation. Implementation pending repository audit and review.

## Goal
Give every Shore Conference member school's athletic site direct access to established NJ.com school and sport coverage, even if the AD does not manage a schedule on our platform. Keep the Shore Conference site the official destination for conference operations, school information, schedules, tournaments, divisions, and AD tools. NJ.com is supplemental media coverage, not an official data source or partner.

## Architecture
Use explicitly mapped school and sport identifiers and a central URL builder with the existing academic-year selection. Store only link configuration, never copied statistics, articles, photos or scores. Reuse the existing plain HTML/CSS/JS templates, Supabase conventions, design guide and outside-link handling. No dependencies or new per-school HTML files.

## URL research and mapping
- School homepage: https://highschoolsports.nj.com/school/marlboro-marlboro
- Baseball: https://highschoolsports.nj.com/school/marlboro-marlboro/baseball/season/2025-2026
- Wrestling: https://highschoolsports.nj.com/school/marlboro-marlboro/wrestling/season/2026-2027
- Pattern: `https://highschoolsports.nj.com/school/{schoolSlug}/{sportSlug}/season/{academicYear}`
- Candidate school identifiers from prior research: Marlboro `marlboro-marlboro`; Red Bank Regional `little-silver-red-bank-regional`; Ocean Township `oakhurst-ocean-township`; Donovan Catholic `toms-river-donovan-catholic`; Shore Regional `w-long-branch-shore`. Verify each manually before enabling; live pages were not directly inspected in the initial research.
- Sport mapping candidates (not a verified inventory): baseball, wrestling, football, boysbasketball, girlsbasketball, boyssoccer, girlssoccer, flagfootball, softball, fieldhockey, boyslacrosse, girlslacrosse, boysvolleyball, girlsvolleyball, boystennis, girlstennis, boysswimming, girlsswimming, boysgolf, girlsgolf, boysicehockey, girlswrestling. Verify every slug against NJ.com; pay special attention to gender, track/indoor track, cross-country, bowling, gymnastics and co-op programs. Use existing member school and sport inventory, not this illustrative list, as source of truth.

## Public UI
1. School homepage: compact “NJ.com Sports Coverage” link alongside existing athletic resources/quick links.
2. School sports directory: secondary NJ.com link for each actual school sport offering, grouped by season where the existing UI supports it. Primary sport name opens our own page.
3. Individual school sport page: compact external coverage component, e.g. “View Wrestling on NJ.com” with season and optional description “Team results, records, statistics and news as available.”
4. Use existing school branding, mobile-first design, square corners and shared components. Do not imply affiliation. Do not add a large card if a small link is sufficient.

**Existing project constraint discovered while saving:** AGENTS.md requires `js/outside-links.js` to preserve the site tab, with the existing viewer for NJ.com high school sports pages where framing works and a new-tab fallback. This takes precedence over the earlier concept's blanket no-iframe/new-tab proposal. Do not introduce new iframe infrastructure; verify framing and reuse the existing policy. For a direct external new-tab link use the existing secure/accessibility conventions.

## Data and permissions
Proposed fields (names subject to schema audit): schools: njcom_slug, njcom_enabled; sports: njcom_slug; school sport offerings: njcom_url_override, njcom_enabled. Track verification status and optional season overrides where needed. Prefer additive changes to existing records or existing external link structures; no rows for every possible school/sport/year combination unless required. Do not infer slugs from names. Validate exact HTTPS host highschoolsports.nj.com and appropriate school paths, reject unsafe URLs, and hide disabled links. Unverified or unavailable sport links fall back to a verified school homepage or are hidden. Do not claim a link is valid based only on the URL format. No NJ.com request on public page load.

Conference/site administrators maintain default school and sport mappings, overrides, enabled status, verification status and manual Test link. Consider AD reporting or own-school overrides only if consistent with existing authorization. Enforce RLS; an AD must never edit another school's mapping. Use existing School settings and administration components as appropriate.

## Academic year
Use the selected school year, including historical seasons, from existing site logic. Proposed default July 1 rollover if no current rule exists; verify against project policy. Upcoming sport pages may not yet exist; support verified fallback or explicit season override. Never silently label a prior season as current.

## Implementation tasks
- [ ] Audit repository, recent commits, school.html, school and sport scripts, existing data structures, external links, staff settings, permissions, and season handling; read AGENTS.md, rebuild plan, design guide and Supabase workflow. Identify exact files and tests before implementation.
- [ ] Write a codebase-specific design and implementation plan with file paths, interfaces, migration strategy, tests and review gates. Keep unrelated contributor work intact.
- [ ] Test and build centralized URL generation, verification/fallback behavior and validation. Draft additive migrations if needed; no production DB changes without explicit authorization.
- [ ] Pilot Marlboro school homepage, sports directory and sport page; compare baseball 2025–26 and wrestling 2026–27. Also regression-test Colts Neck and Shore Regional.
- [ ] Verify and populate all member school and sport identifiers using permitted public research or manual checks. Track missing/unverified combinations; do not bypass access restrictions.
- [ ] Add authorized administration controls and test permissions.
- [ ] Run existing test suite, mobile/desktop and keyboard checks, regression checks for schedules, tournament pages, historical years and admin tools; document results. Review before deployment.

## Acceptance criteria / review focus
- Correct school homepage and sport-specific URLs, historical selection and year rollover.
- Missing, disabled, unsafe, stale and unverified mappings handled without broken links or blank pages.
- Co-op teams and gender variants map to the correct NJ.com team, and nonexistent offerings do not appear.
- Existing outside-link policy works; visitors retain our site.
- Public links work for member schools without AD accounts.
- Unauthorized updates fail at the database layer; public data contains no secrets.
- Existing functionality remains unchanged; report only tests actually executed.

## Scope and effort
No scraping, API dependency, copying protected content, new subscriptions, implied partnership, unrelated redesign or unapproved production changes. Preliminary estimate 8–15 hours, subject to repo audit: audit 0.5–1h; data/URL builder 1–2h; school home 0.5–1h; sport pages 1–2h; admin 2–3h; mapping 2–4h; testing 1–2h. Basic pilot may be quicker. Future optional external resources: NJSIAA, NFHS Network, Hudl, school sites, tickets and registration; do not build now.

## VS Code agent handoff prompt
Review this feature plan and the existing repository before making changes. Follow AGENTS.md, docs/rebuild-plan.md, design guide and the Supabase workflow. Identify exact school/sport/season records, existing public components, external-link handling and staff permissions. Use the current plain HTML/CSS/JS architecture and avoid duplicate databases or frameworks. Produce a codebase-specific plan with findings, precise files, additive schema proposal, verified mapping strategy, public UI placement, administrative controls, phased dependencies, tests, risks and estimates. Save it in the established project documentation structure. Use the Superpowers planning workflow; present the design and implementation plan for review before modifying product code. Start with Marlboro; expand only after pilot review. Do not modify production Supabase or overwrite other contributor work. No scraping or copying NJ.com content. Verify all mappings and honor the existing outside-link policy. Report actual verification results and blockers.
