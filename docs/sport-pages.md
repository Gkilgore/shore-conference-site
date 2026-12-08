# Sport pages

Each sport and gender has its own public page, `sport.html?sport=<sport>`, opened from its tile on the
Tournaments page (`tournaments.html`, in the top bar of every page). Each conference tournament for that sport has its own page,
`sport.html?sport=<sport>&tournament=<key>` (such as `&tournament=coaches-cup`; older `#coaches-cup` links still work and
are rewritten). Big tabs at the top, one per tournament with its latest champion, link between them and show that a
sport has separate tournaments. Each page shows the latest
champion in school colors, this season (with its Live bracket and Rules and Regulations buttons), most titles and
past champions. Rules and brackets show only as buttons in that top box, never as a separate list.

Every sport in the division lists has a page from the start, except Football: the conference runs no football
tournament, so it has no tile, page or editor entry (`sportsWithoutTournament` in `js/resource-lists.js`). Before anything is entered, it shows the
sport's saved bracket and rules as Bracket and Rules and Regulations buttons (sorted onto the SCT, Coaches Cup or Kim Cole Cup tab) and says past
champions have not been entered yet. Boys Basketball is the first sport with its history entered.

## Format

Each tournament has a format:

- **Final** (default): champion, runner-up and the final score. Basketball, soccer, field hockey,
  lacrosse, baseball, softball, volleyball, tennis, ice hockey.
- **Points**: a team champion on points, with the runner-up and points when known. Wrestling, swimming,
  track, cross country, golf and gymnastics start on this format. It can be changed per tournament.

The built-in history lives in `data/sport-pages.js`. The conference office changes it from the staff site:
**Website updates → Tournaments** (conference admins and site admins), the same way it edits About and Divisions.

## Website updates → Tournaments

1. **Pick a sport**, then its tournament from the sport's own tournaments, by the names the conference uses
   (Handchen Cup, Dowd Cup, Coaches Cup…). A navy strip says which tournament every card below changes
   ("You are editing: Dowd Cup · Ice Hockey"), and each card's heading starts with its name.
   - **+ Add a tournament:** any name, an optional short name for buttons and banners, how results work (a final
     with a score, or team points), and what honors it keeps (none, MVP, all-tournament team, or individual
     champions/event winners).
   - **Tournament settings:** change those for the open tournament, move it left or right, or delete it.
     Renaming keeps its public address.
   - A new sport starts with the conference's main tournament, named once in `data/sport-pages.js`
     (`sportDefaultTournament`); another conference changes that one line.
2. **This season:** the year, first and last day, and site, then Save this season. Then:
   - **Rules and regulations PDF:** Upload PDF. The file is saved as a conference document straight away (it
     appears in the Information archive) and the Rules and Regulations button points to it.
   - **Bracket:** two separate lines, each filling its own button. **1. Bracket PDF** (Upload PDF) fills the
     Bracket button, or "Bracket (PDF)" when there is also a website. **2. Live bracket website** (a web address
     such as TrackWrestling, and a button label) fills the Live bracket button. "Visitors will see" shows the
     bracket buttons exactly as the public page will.
   - Clear this season takes it off the public page.
3. **Add a result:** the year, champion, runner-up and score (or points). For wrestling and swimming, a row per
   weight or event, started from the fullest recent year; rows left blank are skipped. Or tick
   "No tournament this year" and say why.
4. **Past champions:** the latest 10 years, with Show all. Each has Edit (it loads into Add a result) and Delete.

Every change saves as a private draft. **Publish changes** puts it on the public pages; **Undo last change**,
**Discard all changes** and **Past published versions** work as they do for About and Divisions. A sport nobody
has changed keeps its built-in history. The editor needs the database change in
`supabase/migrations/20261205162552_tournament_pages.sql`.

## What the page shows, and when

The page moves on its own with the calendar. Nobody has to switch it.

| Stage | When | The "This season" box shows |
| --- | --- | --- |
| After | No next season entered yet, or the final is in, or the last day has passed | The latest final, and that year's Bracket, Watch, Press coverage and Rules and Regulations buttons |
| Before | Next season entered, before its first day | Dates, seeding date, final site, Rules and Regulations, Seeding and Bracket |
| During | From the first day through the last day | Dates, final site, Bracket, Watch and Rules and Regulations, plus the bracket so far |

The page stays on "After" until the office enters the next season. Last year's champion keeps the
top of the page until then.

## What the office updates

**Every year, when the new season's details are set** (the `current` entry):

- the season (for example `2027`)
- first day and last day (`start`, `end`)
- seeding date and final site
- links, each optional: Rules and Regulations, Seeding, Bracket, Watch the final, Press coverage. A button
  appears only once its link is entered.
- the site, a one-line format summary, coach deadlines (entries, seeding meeting, forms), the day-by-day
  schedule and the weather plan, from the regulations. The schedule shows until the tournament ends.

**Regulations and brackets.** Upload the PDF from Website updates → Tournaments (or the Documents tab, with
type Regulations or Bracket, the sport, and the season's year in the title). A file goes on the tab whose
tournament name its title or description mentions, whatever the conference calls its tournaments; otherwise on
the first tab. A bracket can also be a website, such as TrackWrestling for wrestling:
its button reads "Live bracket" (or a chosen label) and opens in a new tab. With both, the page shows both
buttons. The bracket button shows from the time it is posted, through the tournament and after it.

**After the final:** enter the result (champion, runner-up, score, and seeds if known). It joins
Past champions and the banner switches to the new champion. Bracket, Watch and Press coverage links
can be kept with that year.

**Any time:** past years can be added or corrected. A year that was not held is entered with a note
("No tournament"). Photos can be attached to a year.

## Optional honors

Each tournament can turn on one kind of honor: an MVP, an all-tournament team, individual champions
(event or weight class, name, school), or none (the default).
Nothing about honors shows until the office turns it on and enters at least one year. Then a column
appears in Past champions and the year’s pop-up lists them.

## Schools under older names

Results keep the school name as printed that year. When that school is in today's directory, its name
links to the school page with "now (today's name)" underneath. Its titles count toward today's school.

- Red Bank → Red Bank Regional, Matawan → Matawan Regional, Monsignor Donovan → Donovan Catholic.
- Freehold (1948) and Toms River (1944) stay as printed and count toward no current school. Each was
  its town's only high school at the time.
- Closed schools (Hoffman, Atlantic Highlands, Mater Dei Prep) show as plain names with no logo.
  Mater Dei and Mater Dei Prep count as one school.

## The sample bar

Visitors never see it. Staff add `&preview=1` to a page's address (for example
`sport.html?sport=boys-basketball&preview=1`) to get a yellow bar: **Live** shows what visitors see today;
**Before**, **During** and **After** preview each stage, using a made-up season where one is entered as a
sample. The line under the buttons always says what visitors see today.
