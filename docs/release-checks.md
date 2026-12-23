# Checks before a release

The Node tests run on every pull request, without a browser or the real database. Before publishing a large change, open the site and look at these on a phone and a computer.

1. **Home, Calendar and one school page:** games appear, the filters work, and a game opens its pop-up.
2. **Keyboard:** Tab reaches a game in List view, Enter opens it, Escape comes back to the same row, and Directions is a separate stop.
3. **Schedule outage:** block `/functions/v1/` in the browser's developer tools. Calendar and school pages say the schedule didn't load.
4. **Staff sign-in:** sign in, open the schedule, and save a small change to one game, then change it back.
5. **Import:** choose one real PDF schedule and one CSV, and stop at the preview.
6. **A wrong address:** it shows Page not found, and its buttons work.

What the tests can't tell you: whether the deployed calendar function matches the one in `supabase/functions/`, and whether production's access rules match the migrations. Check both after any database or function release.
