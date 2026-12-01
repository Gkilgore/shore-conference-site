# Sport pages

Each sport and gender has its own public page, `sport.html?sport=<sport>` (Boys Basketball first). The page shows
each conference tournament for that sport on its own tab: the latest champion in school colors, this season,
most titles and past champions. Boys Basketball is the template for every other sport.

The content lives in `data/sport-pages.js` for now. The conference office will later edit it from
Website updates, the same way it edits About and Divisions.

## What the page shows, and when

The page moves on its own with the calendar. Nobody has to switch it.

| Stage | When | The "This season" box shows |
| --- | --- | --- |
| After | No next season entered yet, or the final is in, or the last day has passed | The latest final, and that year's Bracket, Watch and Press coverage links |
| Before | Next season entered, before its first day | Dates, seeding date, final site, Regulations and Seeding |
| During | From the first day through the last day | Dates, final site, Bracket, Watch and Regulations, plus the bracket so far |

The page stays on "After" until the office enters the next season. Last year's champion keeps the
top of the page until then.

## What the office updates

**Every year, when the new season's details are set** (the `current` entry):

- the season (for example `2027`)
- first day and last day (`start`, `end`)
- seeding date and final site
- links, each optional: Regulations, Seeding, Bracket, Watch the final, Press coverage. A button
  appears only once its link is entered.

**After the final:** enter the result (champion, runner-up, score, and seeds if known). It joins
Past champions and the banner switches to the new champion. Bracket, Watch and Press coverage links
can be kept with that year.

**Any time:** past years can be added or corrected. A year that was not held is entered with a note
("No tournament"). Photos can be attached to a year.

## Optional: MVP or all-tournament team

Each tournament can turn on one kind of honor: an MVP, an all-tournament team, or neither (the default).
Nothing about honors shows until the office turns it on and enters at least one year. Then a column
appears in Past champions and the year's pop-up lists the MVP or the team.

## Schools under older names

Results keep the school name as printed that year. When that school is in today's directory, its name
links to the school page with "now (today's name)" underneath. Its titles count toward today's school.

- Red Bank → Red Bank Regional, Matawan → Matawan Regional, Monsignor Donovan → Donovan Catholic.
- Freehold (1948) and Toms River (1944) stay as printed and count toward no current school. Each was
  its town's only high school at the time.
- Closed schools (Hoffman, Atlantic Highlands, Mater Dei Prep) show as plain names with no logo.
  Mater Dei and Mater Dei Prep count as one school.

## The sample bar

While the page is a design sample, a yellow bar sits above the tabs. **Live** shows what visitors see
today; **Before**, **During** and **After** preview each stage with a made-up 2027 season. The line under
the buttons always says what visitors see today. The bar comes off before the page goes public.
