# Schedule Committee builder

December 11, 2026 · Planning draft for Greg and the Schedule Committee

The committee sets dates, opponents and home/away for required divisional games. Releasing the master schedule puts those games directly on the participating ADs’ calendars and the public school calendars. The public calendar shows **Time and location TBD** until each AD opens their school’s game and adds those details. The committee can use CSV as its own working format if useful. The school handoff happens on the site.

## Local preview

Sign in as a conference admin or site admin and open **Schedule Committee** in [Staff](../admin.html#committee). The [standalone preview](../committee-builder.html) is also available. Both start with three fictional Girls Varsity Tennis games between Colts Neck, Marlboro and Shore Regional.

1. In **Committee schedule**, add or edit a draft matchup. Select **Release 3 games to school calendars** to try the original sample.
2. In **AD calendar** or **Public school calendar**, switch between the participating schools. Each game shows up automatically as home for one and away for the other. In the public view it starts as **Time and location TBD**.
3. In **AD calendar**, choose **Add time and location**, enter the details and save. The prototype keeps each AD’s entry separate. The public view shows the details for that school, and the committee sees how many schools have added details.

The preview uses one browser tab with sample data. Released matchups in the preview are fixed. The live feature needs a way to propose revisions and update an assigned game in place.

## Committee workflow

The current schedules are emailed as PDFs, with a grid per division. In the Girls Tennis example, dates run across the top, schools run down the left, and game cells carry an opponent code with `-H` or `-A`. Keep that grid available for committee review in a later version. In the site, one matchup supplies both schools’ cells. `BYE` can stay visible in the grid without creating a game assignment.

| Step | What the committee does | What the builder shows |
| --- | --- | --- |
| Set up | Pick the sport, gender, level, division and schedule year. Confirm schools and available dates. | The published alignment for that year, unresolved school names and any co-ops that need a scheduling identity. |
| Build | Set each matchup’s date and host. | The division grid or a list by date, with each school’s opponents and home/away totals. |
| Review | Resolve schedule problems and confirm any permitted exception. | Missing required games, repeated pairings, unavailable dates and home/away totals. Confirm with the committee which rules block release. |
| Release | Send the reviewed schedule to the participating schools. | One game on each participating school’s AD calendar and public school calendar, with the time and location still to be entered. |

Keep the confirmed roster with the master schedule. Later alignment edits should require a review before they change a released matchup. Fall and winter use the year they start, and spring uses the year it is played. [Teams and yearly schedules](teams-and-seasons.md) · [Conference resources](conference-resources.md)

## School calendars and posting

For production, keep committee assignments linked to the released matchup in Supabase. School staff should be able to read the assignments for their school and save only their school’s game details. Committee access should allow release and revision of divisional assignments. Show an untimed placeholder on the public school calendar as soon as the committee releases the assignment. The public placeholder uses the released date, opponent and home/away, and becomes the completed game when the school posts its details. The current database rules give each AD control of their school’s game records. [Rebuild plan](rebuild-plan.md) · [Staff access](staff-access-ui.md)

Use the normal AD game save once the time and location are complete so each school’s public copy goes through the usual posting rules. Keep the assignment linked to that school’s game, so a repeated save or revised schedule updates the existing record. The existing conference calendar logic still needs both AD entries to name each other as opponents, show opposite home/away and agree on sport, gender, level, date, start time and location. The existing one-school listing rule applies if the opponent has no AD account. Transportation stays with the school. [Posting on save](posting-on-save.md) · [Schedule tools](schedule-tools.md)

For a moved or postponed matchup, show the new date on both staff calendars and keep the link to each school’s game. Give ADs the change so they can check time and location again before updating their public entry. Preserve the requirement to play the matchup while it waits for a new date.

Use the existing invited staff sign-in for a live version. Test committee release, repeat saves, revisions and cross-school access in a separate test environment. A release should create both assignments together, and retrying it should leave one assignment per school. Follow the project’s authorization procedure before any production database change. [Supabase workflow](supabase-agent-workflow.md)

## Decisions to confirm

1. Should the home AD propose the agreed time and location for the away AD to review, or should each school enter its own values?
2. Should subscribed school calendars include the untimed placeholders?
3. Which committee members can edit or release schedules, and who handles revisions after release?
4. Which sport and division should go first, and which scheduling rules or exceptions should the builder check?
