# Games and scrimmages

Every game is a regular **Game** or a **Scrimmage**: `games.game_type`, added in migration `20261209200341_game_type`. It defaults to Game, so every game saved before it is a regular game.

## Entering

- **Add game / Edit game:** a **Game or scrimmage** switch next to Home or away. Save and add another stays on Scrimmage, for a preseason run of them. Quick time and bus edits keep the game's type.
- **CSV import:** an optional `type` column (also read as `game type`, `game_type` or `game or scrimmage`). Any value containing "scrimmage" marks a scrimmage. Everything else, including report-export values like GAME, TOURNAMENT or Play Day, is a regular game. "Scrimmage" written around the opponent also marks it, and is dropped from the opponent's name. Examples: `Visitor (Scrimmage)`, `Scrimmage vs Visitor`, `Visitor - scrimmage`, `Visitor / Scrimmage`. The template has the column, and each preview row has a Game/Scrimmage menu under Home/Away.
- **PDF import:** rows whose type line reads SCRIMMAGE.
- **Copy schedule:** keeps each game's type.

## Showing

- **Public calendar and school pages:** a dashed **SCRIMMAGE** tag after the matchup in list rows, month squares and the game pop-up. Month squares also get a dashed inner border, because a long name can cut the tag off.
- **Subscribed calendars and the schedule PDF:** the event title ends in "· Scrimmage" (before any "· Postponed").
- **Staff dashboard:**
  - Schedule list and calendar: the same tag, plus "Dashed: scrimmage" in the color key.
  - My Teams team pages: the same tag.
  - Editor heading and transportation emails: "(Scrimmage)" after the game.
  - Reports, bus sheet and their PDFs: "(Scrimmage)" after the opponent.

## Matching and posting

- The public copy of a posted game (`shore_private.public_game_payload`) includes `game_type`. The `public-calendar` function passes it on as `event.game_type`.
- A matched conference game is a scrimmage if either school marked it one.
- `game_link_status` treats a different type as a mismatch ("Game or scrimmage doesn't match"). Both schools' entries must agree to show as matched.
- **Before the public site can show scrimmages:**
  - Apply the migration.
  - Redeploy the `public-calendar` function.
  - Games posted before then show as regular games until they are saved again.
