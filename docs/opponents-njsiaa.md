# Opponent search and saved schools

An athletic director types an opponent's name in the game editor. Results appear in this order: Shore Conference, saved schools (one list shared by every AD), then NJSIAA schools. The school's own name is omitted. Selecting a Shore Conference school keeps its schedule identity for conference matching. Selecting another school saves its name with the game. For an away game, the selected school's address fills an empty Venue field.

The last search option adds a school (Greg, December 11, 2026). The athletic director enters its name and optional address, then chooses **Save for all ADs** or **This game only** (the name goes on that game alone, like older one-off names). Saving checks the whole directory first, so a school any AD already saved, or a conference or NJSIAA school, is reused rather than duplicated. ADs no longer have a Saved schools tab; under **School settings → Saved schools** an AD sees the schools their school added and can remove any of them (it leaves every AD's search; migration `20261212040000_ad_remove_saved_schools`). Site admins see **Saved schools** as the master list: every saved school with the school that added it, and **Edit**, **Merge** (into the school to keep) and **Remove**. These changes apply to new picks only: games keep the name and link they were saved with. A removed or merged school is hidden from search; saving a merged name returns the kept school, and saving a removed name lists it again.

The database's `opponent_directory` table holds three kinds of school: `conference`, `njsiaa`, and school-owned `custom`. Anonymous visitors and signed-in users can read the first two. Any invited staff account can read saved (`custom`) rows; anonymous visitors cannot. Saving checks the signed-in AD's own school; rename and merge (`merged_into`) are site-admin only, and remove (`hidden_at`) is open to site admins and to ADs of the school that added the entry (migrations `20261212030000_shared_saved_schools` and `20261212040000_ad_remove_saved_schools`). The old `school_opponents` table remains for history but the app does not use it.

## Quarterly NJSIAA refresh

1. Run `node tools/update-njsiaa-schools.mjs` from the repo. It reads the [NJSIAA member information pages](https://www.njsiaa.org/schools/member-information) and writes `data/njsiaa-schools.json` plus `data/njsiaa-import.json`. The script is run by hand, not during a site build.
2. Review the changed names and addresses. Each import row has a lowercase hyphenated slug, name, and address.
3. A site admin imports `data/njsiaa-import.json` using `import_opponent_directory` in the **test** Supabase project, then checks the search results. This function updates only NJSIAA rows; it cannot change conference or school-owned rows.
4. Greg handles any live project update after test checks pass.

The November 17, 2026 refresh found 452 schools. The initial roster is embedded in `20261118025903_private_opponents.sql` so a new database receives the same starting names and addresses. Future quarterly refreshes use the import function.
