# Multi-team games

A tri-meet, a quad wrestling match or a tri-scrimmage is one game with more than one opponent. Migration `20261211120000_multi_team_games` adds this; it and the matching `public-calendar` function are live in production since December 11, 2026.

## Entering

- **Editor:** under **Opponent**, **+ Add another team** opens an **Also playing** row with the same school search. That can be a conference school, a saved school, or a new one. Each row's **×** removes it. Up to 7 more teams can be added.
- **Home/Away** is still the school's own side: Home when it hosts, Away when it travels to the host. The first opponent is the host for an away game.
- **Problems are caught before saving:** a row with typed text but no school chosen stops the save. The database refuses the school itself, or the same team twice.
- **Saving:** every editor save sends `extra_opponents`, in order, so removing the last one clears them. Quick time and bus edits, the bus sheet and older callers leave the key out, which keeps the game's extra teams.
- **Not yet:** imports and Copy schedule bring the first opponent only.

## Storage

- **First opponent:** stays on `public.games`.
- **The other teams:** `public.game_opponents (game_id, position, opponent_school_id | opponent_directory_slug | opponent_name)`, deleted with the game.
- **Access:** RLS allows reading by `can_manage_schedule(school, true)`, and adding or removing by `can_manage_schedule(school)`.
- **Public copy:** `public_game_payload` adds `extra_opponents` only when a game has some.
- **The same migration** also names `game_type` only for a scrimmage. It removes `"game_type":"Game"` from posted copies, so the games posted before the scrimmage update stop showing as unposted changes (39 games when this was written). The history trigger compares raw payloads, so the migration pauses it for that one statement; otherwise each cleaned copy would post an empty "Game updated" notice (caught on ShoreConfNJ-Test). Applied to production December 11, 2026: 193 posted copies cleaned, no notices added.
- **Matching:** `game_link_status` matches a game with another school's entry that lists this school as one of its extra teams.

## Showing

- **Wording:** at home, "vs. Holmdel, Marlboro & Wall"; away, the host first, "@ Holmdel (with Marlboro & Wall)". On list rows, the pop-up, team pages and the staff schedule list, an away meet shows the host on the matchup line and a small "with Marlboro & Wall" line under it (`splitWithTeams` in `js/calendar.js`, class `game-with`).
- **Staff:** the schedule list and calendar, team pages, Reports, the bus sheet and their PDFs, the editor heading and transportation emails. The helpers are `extraOpponentNames`, `joinTeamNames` and `matchupOpponents` in `js/staff-opponent-search.js`.
- **Public calendar service:** event titles name every team, and `event.schools` includes them. The conference calendar lists a meet once, under the host. It pairs with any visiting school's entry, and every visitor's entry for it is folded in.
- **Website:** list rows, month squares and the pop-up use those titles.

## Going live

- Apply the migration.
- Redeploy `public-calendar`.
- Until the migration is applied, the dashboard loads games without extra teams, and saves ignore them.
