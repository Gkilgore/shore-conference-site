# Teams and yearly schedules

Teams are the school's reusable sport, gender, level and season entries. A Girls Varsity Soccer team is created once. Its games may be dated in Fall 2026, Fall 2027 and later years without making another team row.

The database already stores the schedule year on `team_publications` and `published_games` as `season_year`. It derives that year from each game's date and the team's season. Winter games in January through June belong to the school year that began the previous fall. The same team ID can therefore have separate yearly schedules. The unique rule on `teams` deliberately prevents a duplicate sport, gender, level and season for one school.

My Teams opens on the current season: Fall from July through November, Winter from December through February, and Spring from March through June. The school-year arrows (‹ 2026–27 ›) and the **Fall**, **Winter** and **Spring** buttons switch the list. Each button shows its number of teams.

The list has one row per team in that season, with only that year's games, next game, matched games and posting state. Every team appears in every year of its season, with 0 games until some are added. The arrows reach from last school year to next school year, and to any year that has saved games.

To start next year's schedule, move to next school year, pick the season and open the team. Then choose **Add game** or **Import schedule** and use dates in that season. Saving creates that year's public schedule under the existing posting-on-save rules. The team page shows **Post schedule** for that year's posting record. Use **Add a team** only for a sport, gender or level the school has not offered before. The form starts in the season on screen. Games and imports for the new year must use the existing team ID.

The earlier **Start next year's schedules** block was removed (December 2026). Next year's games now appear on the same team row once that year is chosen, not as a separate row. The **Copy schedule** picker still lists each team per posted year (`teams.all()`).

No `school_year` column, team backfill or `copyTeamsForSeason()` insert is needed. Copying team rows would break the one-team identity and require changes to game, publication, import and subscription lookups. A future empty-schedule setup flow would need a separate design decision; this implementation starts a new year's schedule with its first saved game.

This change does not alter the production database or the schedule code being developed separately. It removes a placeholder button that claimed teams were copied without saving them.
