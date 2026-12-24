# Schedule import formats

Two screens read schedule files: an AD's **Import schedules** (one school's games, below) and the office's **Open schedule file** in Schedule Builder (a whole division, [at the end](#division-schedules-in-schedule-builder)).

The Import schedules screen (My Teams) reads CSV files in more than one layout. Each layout is an entry in the `importFormats` list at the top of `js/staff-import.js`.

## What the importer looks for

Every file needs six pieces of game information: **date, start time, sport, home or away, opponent, and location**. The importer finds the row that names all six, even if title lines sit above it, and ignores any other columns.

It also cleans up common export quirks:

- Time zones after a time ("2:30 PM EST") are dropped.
- A repeated opponent ("vs Manalapan  vs Manalapan") becomes one name.
- An event title after a spaced slash ("vs Saint Rose / Senior Night") becomes the game note.
- Gender and level written into the sport ("BOYS VARSITY BASKETBALL", "Boys and Girls VARSITY SWIMMING") fill in the team when no team is picked. "Boys and Girls" means Coed.

## Formats it knows

| Format | Column names it reads |
| --- | --- |
| Shore Conference template | date, start_time, sport, home_away, opponent, location, plus optional transportation and notes columns |
| Sports Schedule Report export | Start Date, Start Time, Sport, H/A, Opponents/Title, Facility (Number and Type are ignored) |

## Teaching it a new format

When an AD sends a file the importer rejects, the error lists the missing pieces, for example "missing columns: date, location". Open the file, note what it calls those columns, and add an entry to `importFormats`:

```js
{ name: 'Example district export', columns: {
  'game day': 'date', 'time of game': 'start_time', 'site': 'location',
} },
```

Write each column name in lowercase, exactly as the file spells it. The fields you can map to are `date`, `start_time`, `sport`, `home_away`, `opponent`, `location`, `bus_departure`, `pickup_location`, `early_dismissal_time`, `return_time`, `transport_notes` and `notes`. Add a test in `tests/schedule-import.test.mjs` with a few made-up rows in the new layout.

## Division schedules in Schedule Builder

**Open schedule file** takes a finished division schedule as Excel (.xlsx), CSV or PDF, besides the builder's own .json. The file is read in the browser and is not uploaded. `js/builder-file-reader.js` opens the file, `js/builder-import.js` reads the rows, and `js/builder-import-page.js` is the check step before the schedule goes in the builder.

| Layout | What it needs |
| --- | --- |
| Grid | Schools down the side and dates across the top, or the other way around. Cells name the opponent, as a name or a code: `@ MAR`, `at Marlboro`, `MAR (A)`, `vs MAR`, `MAR (H)`. A plain code takes its host from the other school's line. |
| List of games | Date, Home and Away columns, or Date and Matchup ("Marlboro at Colts Neck") |
| List by school | Date, H/A and Opponent columns, with a School column, a sheet per school or the school's name above its games |
| Lines under dates | A date, then lines such as "Marlboro at Colts Neck" |

- **Several divisions** in one file (a sheet each, a Division column, or a division name above each table) are brought in one at a time.
- **Dates without a year** take the schedule year; January to June of a winter season is the next year. An Excel date that shows only 9/8 counts as having no year, because Excel stores the year it was typed in. A weekday that doesn't fit the date is pointed out.
- **School codes** are listed with the school each was read as. A code that fits two schools is narrowed to the division's own schools; if it still fits two, the office picks. Games against a school that isn't on the site can be left out there.
- **Nothing is guessed about hosts.** A game with no home or away, a disagreement between two schools' lines, or an unreadable date waits for the office to settle it or leave it out. Lines that weren't read as games are listed.
- **PDF grids** are matched to their dates by how the columns line up. If that isn't certain the file is refused, so no game lands a column off. Scanned PDFs and old .xls files are refused with what to do instead.
- **Times and places** are not brought in: a Schedule Builder master holds only dates, opponents and hosts.
- Imported matchups arrive locked with no streak limit. The usual review still applies, including equal games per opponent and home and away within one.

To teach it another column name, add it to `columnNames` in `js/builder-import.js`. To teach it a school's short name, add it to `shortNames` there. Tests: `tests/builder-import.test.mjs`. No conference division file was available when this was written (December 24, 2026); the samples were made up.
