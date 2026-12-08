# Sport pages

Each sport and gender has its own public page, `sport.html?sport=<sport>`, opened from its tile on the
Tournaments page (`tournaments.html`, in the top bar of every page). Each conference tournament for that sport has
its own page, `sport.html?sport=<sport>&tournament=<key>` (such as `&tournament=coaches-cup`; older `#coaches-cup`
links still work and are rewritten). The header band opens with the tournament switch (one equal link per
tournament page, the open one navy, hidden when there is only one), then the tournament's name as the page title
with the sport under it, then a quiet line on when it was first played (the tournament's About text, such as
"First played in 1984.", Greg, December 7, 2026), then two buttons (see "Live bracket and Game schedule" below).
The page then reads top to bottom:

- While a tournament is coming up or under way: its season box (dates, site, buttons, and coach deadlines beside
  them on a wide screen), its schedule, and the bracket so far.
- The latest champion in school colors: the winner first (logo beside the name), then the final as a TV-style
  scorebug (status bar, then each team's logo, seed, name and score, the champion in bold; no "Beat …" sentence).
- Under the champion, its buttons, all white: the bracket PDF when there is one, then Watch and Press coverage once
  entered, then the year's honors list (Individual champions, Event winners or All-tournament team) when it has one.
  There is no general "Season details" button: a year opens a pop-up only when the pop-up has a list the page does
  not already show (Greg, December 7, 2026).
- Most titles: the top five schools as quiet white tiles, each with its logo, number of titles, name, and the years
  it won, newest first, instead of "13 titles · 17 finals" (Greg, December 7, 2026). The years stay on one line: as
  many as fit, then "+9" for the rest, so every tile keeps its size; a screen reader hears every year. On a wide
  screen a tile is a card (logo and number on top, then the name and years); on a phone each school is a
  full-width row, so more years show.
- Past champions, searchable by **School** and by **Year**, together or alone. A year's first digits find a
  decade ("199" is the 1990s). A search shows every year it finds; otherwise a long history shows its latest 15
  years with a button for the rest.

## Live bracket and Game schedule

The header band's two buttons sit under the sport's name; each tournament's page has its own.

- **Live bracket** (maroon, the page's main button) opens the bracket website: this season's once the office enters
  it, otherwise the latest final's. An NJ.com bracket opens in a viewer over the page, with Open in a new tab (which
  moves it to its own tab and closes the viewer) and Close (a click outside it closes it too), so visitors stay on
  the site (`js/outside-links.js`); another site, such as TrackWrestling, opens in a new tab. For now the site follows the winner and NJ.com has the only live
  scores, so this is usually the NJ.com bracket (Greg, December 7, 2026). It reads "Live bracket" unless the office
  typed another label, and it does not show until a bracket website is entered.
- **Game schedule** (white) opens the conference calendar with its Tournament filter set to this tournament, for
  example "Boys Soccer · Shore Conference Tournament"
  (`calendar.html?team=Boys+Soccer&tournament=Shore+Conference+Tournament&tournament=SCT`). The calendar opens on
  the tournament's next game, or its last one once it is over. Clear filters shows every game again.
  A game counts when it comes from a bracket published on the staff Tournaments tab for the same sport and team,
  and the bracket's name contains the tournament's name or short name ("Boys Soccer SCT" or "Shore Conference
  Tournament" both work). Until such a bracket is published, the calendar says "No Boys Soccer Shore Conference
  Tournament games are posted yet." The calendar uses only plain names from its address (letters, digits, spaces
  and . & ' ( ) -, 60 characters at most, no web address), since they show on the page.
  A meet or an individual tournament (swimming, track, wrestling and the other points sports, or any tournament
  whose honors are individual champions) plays no bracket games, so it has no Game schedule button.

Brackets show only as buttons, never as a separate list.

Rules and regulations are not shown on the public tournament pages (Greg, December 7, 2026): not on sport pages,
the Tournaments page or the bracket page (`tournament.html`). Staff still upload the regulations PDF, which files it
in the Information archive.

Every sport in the division lists has a page from the start, except Football: the conference runs no football
tournament, so it has no tile, page or editor entry (`sportsWithoutTournament` in `js/resource-lists.js`). Before anything is entered, it shows the
sport's saved bracket as a Bracket button (sorted onto the SCT, Coaches Cup or Kim Cole Cup page) and says past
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
   - **Rules and regulations PDF:** Upload PDF. The file is saved as a conference document straight away and
     appears in the Information archive. It is not shown on the public tournament pages.
   - **Bracket:** two separate lines, each filling its own button. **1. Bracket PDF** (Upload PDF) fills the
     Bracket button in the page, or "Bracket (PDF)" when there is also a website. **2. Live bracket website** (a
     web address such as NJ.com or TrackWrestling, and a button label) fills the Live bracket button in the header
     band. "Visitors will see" shows the bracket buttons with the labels the public page will use.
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
| After | No next season entered yet, or the final is in, or the last day has passed | The latest final, and that year's Bracket PDF, Watch and Press coverage buttons |
| Before | Next season entered, before its first day | Dates, seeding date, final site, Seeding and the Bracket PDF |
| During | From the first day through the last day | Dates, final site, the Bracket PDF and Watch, plus the bracket so far |

In every stage the bracket website is the header band's Live bracket button, not a button in the page.

The page stays on "After" until the office enters the next season. Last year's champion keeps the
top of the page until then.

## What the office updates

**Every year, when the new season's details are set** (the `current` entry):

- the season (for example `2027`)
- first day and last day (`start`, `end`)
- seeding date and final site
- links, each optional: Seeding, Bracket, Watch the final, Press coverage. A button
  appears only once its link is entered.
- the site, a one-line format summary, coach deadlines (entries, seeding meeting, forms), the day-by-day
  schedule and the weather plan, from the regulations. The schedule shows until the tournament ends.

**Brackets.** Upload the PDF from Website updates → Tournaments (or the Documents tab, with type Bracket, the
sport, and the season's year in the title). Regulations PDFs go to the Information archive only. A file goes on the page of the
tournament its title or description names, whatever the conference calls its tournaments; otherwise on the
first tournament's page. A bracket can also be a website, such as NJ.com or TrackWrestling: it becomes the header band's
Live bracket button (or a chosen label), and opens inside the site (NJ.com) or in a new tab. With both, the PDF stays in the page as "Bracket
(PDF)". The bracket buttons show from the time they are posted, through the tournament and after it.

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
- Christian Brothers Academy reads "C.B.A." everywhere on the sport pages (Greg, December 7, 2026), set once in
  `sportShortSchoolNames` in `data/sport-pages.js`. Its school page and the rest of the site keep the full name.
- Freehold (1948) and Toms River (1944) stay as printed and count toward no current school. Each was
  its town's only high school at the time.
- Schools not in the directory show as plain names with the Shore Conference logo in place of their own: closed
  schools (Hoffman, Atlantic Highlands, Mater Dei Prep) and Jackson Memorial, which is not the directory's Jackson
  Township. The site has no colors for them, so their tiles and scorebug squares stay plain and a banner for one
  of them is navy. Mater Dei and Mater Dei Prep count as one school.

## The sample bar

Visitors never see it. Staff add `&preview=1` to a page's address (for example
`sport.html?sport=boys-basketball&preview=1`) to get a yellow bar: **Live** shows what visitors see today;
**Before**, **During** and **After** preview each stage, using a made-up season where one is entered as a
sample. The line under the buttons always says what visitors see today.
