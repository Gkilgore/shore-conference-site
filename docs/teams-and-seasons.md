# Teams and yearly schedules

Teams are the school's reusable sport, gender, level and season entries. A Girls Varsity Soccer team is created once. Its games may be dated in Fall 2026, Fall 2027 and later years without making another team row.

The database already stores the schedule year on `team_publications` and `published_games` as `season_year`. It derives that year from each game's date and the team's season. Winter games in January through June belong to the school year that began the previous fall. The same team ID can therefore have separate yearly schedules. The unique rule on `teams` deliberately prevents a duplicate sport, gender, level and season for one school.

## Which teams run each year

A team record is one sport, gender, level and season, and it is shared across years. `public.team_seasons` lists the years each team runs, by schedule year (`season_year`: Fall and Winter by the year they start, Spring by the year it is played, the same as `shore_private.schedule_year`). This was added in migration `20261209120000_team_seasons`, applied to production December 11, 2026 (109 team-years filled in from existing teams, games and posted schedules). Keeping one team record means games, posted schedules, imports and subscriptions still line up across years.

- **Starting a year.** Opening a school year in My Teams starts each of its seasons, for this year or later, with last year's teams of that season, via `start_team_season`. This happens only the first time: `team_season_starts` records that the season was started. After that the list is the AD's own, and a removed team stays removed. A team that got onto next year early, because a game was saved there, does not stop the rest from coming over. Past years are never filled in.
- **Removing.** **Remove from Fall 2027** on a team page takes the team off that one year. The database refuses it while the team has games or a posted schedule that year. If no other year, game or posted schedule is left, the team record is removed too.
- **Adding.** **Add a team** puts teams on the year and season on screen. A team the school already has is added back to that year; only new sport, gender or level combinations create a team record.
- **Games.** Saving a game puts its team on that year's list automatically (a trigger on `games`), however the game was saved.
- **Backfill.** Every team was put on each year it has games or a posted schedule, plus 2026–27. Seasons up to 2026–27 that have teams count as started.
- **Without the migration.** Until the migration is applied, My Teams works as before: every team shows in every year of its season, and Remove team deletes the whole team.

## The My Teams screen

My Teams opens on the current season: Fall from July through November, Winter from December through February, and Spring from March through June. The school-year arrows (‹ 2026–27 ›) and the **Fall**, **Winter** and **Spring** buttons switch the list. Each button shows how many teams run that season. The list has one row per team, with that year's games, next game, matched games and posting state. The arrows reach from last school year to next school year, and to any year with saved games.

The season list has **Add a team** and, when some of that season's teams have games families can't see yet, **Post Fall 2027 (3 teams)**. Those games are never posted, or changed since posting. That button opens one review listing every such team's games for that season and year, and **Post 3 schedules** posts them together in one `publish_schedule_changes` call. It skips teams already posted, other seasons and other years, and hides when nothing is waiting. A team's page holds that team's actions: **Add game**, **Import schedule**, **Copy schedule** and **Remove from** that year. Its posting status shows once, above the schedule:

- **Season not posted:** a yellow banner reads "Fall 2027 isn't posted yet. Families can't see these 18 games." with **Post schedule**. The game rows carry no per-game tag.
- **Posted, with unposted edits:** the banner reads "2 changes aren't posted yet" with **Post changes**. Only those games are marked **Changed** or **New**.
- **Posted, nothing waiting:** a quiet "✓ Posted" line, with **Take down…** among the actions. Add a team is hidden there. From a team's page, Copy schedule opens with that team chosen: as the team to copy from when it has games that year, otherwise as the team to copy into. There is no longer a whole-school Import schedules button; each team imports its own file.

To start next year's schedule, move to next school year, pick the season and open the team. Then choose **Add game**, **Import schedule** or **Copy schedule**. The earlier **Start next year's schedules** block was removed (December 2026). The **Copy schedule** picker still lists each team per posted year (`teams.all()`).

Team rows are not copied per year: that would break the one-team identity and require changes to game, publication, import and subscription lookups. The yearly list is a separate table that only says which years a team runs.

This change does not alter the production database or the schedule code being developed separately. It removes a placeholder button that claimed teams were copied without saving them.
