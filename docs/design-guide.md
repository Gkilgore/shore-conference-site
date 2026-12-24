# Design guide

The site uses a modern Bauhaus look in the spirit of Dieter Rams: functional, flat, and clear. Every new page, including the staff pages, follows these rules. Shared styles live in `css/site.css`; staff-only styles live in `css/staff.css`.

## Look

- No decorative shapes or abstract art. Logos and school colors carry the personality.
- Square corners everywhere. Do not use `border-radius`, except for the red "today" circle on calendars and the floating Subscribe pill on phones (maroon on the calendar page, the school's accent on school pages, with a close button; Greg, December 21, 2026).
- No soft drop shadows.
- No partial borders. Do not add a colored stripe on one side of a box (`border-left`, `border-top`, or an inset underline). Use a full `var(--frame)` border (1px logo steel) or a solid color fill instead. Form fields and buttons use `var(--control-frame)`, a deeper steel that meets 3:1 contrast. Do not use black borders.
- Font: Jost, served from `assets/fonts/` by `css/site.css`. Each page preloads it in its `<head>` (copy the font line from `index.html`).

## Color

The conference palette comes from the Shore Conference logo: navy, maroon, steel and white. Use only the variables in `site.css`. Do not add new colors or use the old `--line`, `--radius-*`, or `--shadow-*` variables.

| Color | Variable | Meaning |
| --- | --- | --- |
| Navy | `--navy` | Current page, selected tab, page header bands |
| Maroon | `--red` | Main action button, today, canceled games; in articles, the years, dates and pull quotes |
| Steel | `--steel` | Frames and dividers; also `--hover`, the hover fill |
| Deep steel | `--steel-dark` | Edges of form fields and buttons |
| Yellow | `--yellow` | Off-logo on purpose: postponed games and warnings, including "you are previewing" |
| Ink | `--ink` | Same value as navy: text, calendar header row, footer |
| Paper | `--paper` | Page background, a pale tint of steel |
| School color | `--school-color` | Anything belonging to a school (dates, events, school header) |

Color must mean something. Do not use it only for decoration.

## Hovers

Hovers change the whole background to a different solid color, with no movement.

- Plain nav link or white button: turns steel.
- Navy (current) item: turns red.
- Red main button: turns navy.

Motion: a group of cards may ease in once as it first scrolls into view (a fade and a short rise, a beat apart, as the social media cards do). Nothing moves on hover, and nothing moves for visitors who ask for reduced motion. Plain CSS and a few lines of script do this; no animation library is loaded.
- Clickable game in a calendar: turns navy with white text.

## Reuse these pieces

- Buttons: `.button` with `.primary` (red), `.secondary` (white), or `.dark` (navy).
- Top bar: the conference logo beside "The Shore Conference" (`.brand` in `site.css`, Greg, December 24). Tablets show the logo alone; phones show only the six tabs.
- Staff editors that are always open (Divisions, Tournaments): the banner is white, and turns yellow only while changes are unpublished.
- The office's staff tabs sit under three headings (`.staff-nav-group`): Schools and ADs, Scheduling, Website and access. Put a new office tab under the one it fits.
- Page header: `.intro` (light band like the Home hero, with the faint logo wall; Greg, December 6). School pages use `.school-hero` with `.school-masthead`: the logo, large and centered, with the school's name beneath (Greg, December 14). The school's links (Subscribe, its athletic site, live stream and NJ.com) sit under the tabs in the side column (on phones Subscribe floats as a pill instead), and the Teams tab has no banner; a school photo shows only on School info.
- Small uppercase labels: `.eyebrow`, or the label style used by `.filters`.
- Form fields: plain `input`, `select`, and `textarea` are already styled. Wrap rows of fields in `.filters`.
- Game lists: `.game-list`.
- Pop-ups: `<dialog class="game-details">`. A pop-up with a title bar and a body that scrolls uses the viewer's frame: one bar (name, then square symbol buttons such as Close ×) joined to the body by a 1px steel line (see `.sport-season-dialog` in `sport.html`). The game pop-up (`createGameDetails` in `js/calendar.js`) uses it too, and says each thing once: the bar in the game's color with the team over the date and time, both schools' logos with their names faded behind, the venue and times as plain lines without labels, then Directions centered, with the home school's live stream beside it when it has one (Greg, December 22).
- Lists of rows: give the list `gap: 1px` over a steel background with white rows, so the lines between rows are the gaps (see `.sport-team` and `.sport-timetable`). Never a border on each row's top.
- Tables of teams: a bar in the school's color names the group in large type, a light header row labels the columns, and each row keeps every cell so the columns line up (see `.team-season` on school pages: two columns of teams on wide screens, one line per team on phones). Links to other sites are plain words, such as See on NJ.com, not unexplained icons.
- School cards: a full 1px frame and a solid bar in the school's color, never a colored stripe on one side (see `.social-card`).
- Stepping through years or choices: the stepper, ‹ select › in one frame under a visible label (`sportStepper` in `js/sport-years.js`, styled as `.sport-stepper`). Each arrow is named for where it goes ("Show 2025"); at an end it pales and is marked unavailable, and the keyboard stays on it.
- Results: the TV-style scorebug, `.sport-scorebug` (a paper status bar over one row per team or person, joined by 1px steel lines, the winner bold); `.sport-winner` is one champion's card. Navy marks the one in view.
- Public pages with sub-pages: `.side-layout` with `.side-tabs` on the left and one `.panel` per tab on the right (see `resources.html`). Lists of saved files use `.doc-list`.
- Long articles: `.article` in a panel, with `.chapter` bands, `.history-timeline` lists of dated items, `.stat-row` number tiles, `.pullquote`, and framed `.photo` figures with a caption (see the History tab).
- Staff pages: `.staff-panel` for framed sections and `.staff-tab` (with `aria-current`) for sidebar tabs. Game status colors are in `staff.css`.

## Every page

### Desktop composition (Greg, December 11)

- Fit the container to its job. Put a short explanation and its actions in one compact row on desktop. A few buttons do not need a full-width heading band plus a separate full-width body.
- Share the width between related content: a heading and its explanation, a schedule summary and its checks, or a grid and its matchup list. Align their starting edges. Let each area grow with its actual content; do not force equal-height empty panels.
- Use the full width for content that needs it, such as a calendar or a wide table. Keep reading text to a comfortable line length. Do not stretch a paragraph or add filler to occupy a gap.
- Keep counts and controls together. Show enough selected data to confirm a choice without repeating a long list already displayed below it.
- Keep spacing smaller within a task than between tasks. A title, its controls and its help text should read as one group. On phones, stack the same groups in their reading order.
- Check sparse and populated states at desktop width as well as 390px. Look for unused heading bands, oversized control rows, uneven alignment, and nested frames that add height without adding structure.

See [the desktop layout review](desktop-layout-review.md) for the first application and the shared patterns checked.

### Page checks

- A skip link, the shared masthead (brand, main nav, and the `.staff-link`), and the shared footer.
- Relative links only.
- Keep interface copy to useful labels and necessary instructions. Omit redundant count summaries and text that only describes an obvious button.
- Keep visitors on the site: a link never takes over the window (Greg, December 7). Saved PDFs open in the site's document viewer (`js/document-links.js`). An outside page that can be shown inside the site opens in a viewer over the page, with square symbol buttons for Open in a new tab and Close, its name on one line, and a click outside it closing it like Close: NJ.com high school sports pages, YouTube videos and Google Forms (`js/outside-links.js`). Other websites open in a new tab (the same script marks them on every page, with "(opens in a new tab)" for screen readers). A file the site makes, such as the calendar PDF, opens in a new tab.
- Check the page at phone width (390px) and desktop width before calling it done.

## Sport icons

- The shared 24 × 24 outline icon sprite is `assets/icons/sports.svg`; `createSportIcon(sport)` in `js/site.js` maps common sport labels to an SVG `<use>` reference.
- Show sport icons only beside an existing sport or game label in public schedules. Do not replace school logos, headings, calendar status indicators, or accessible text with icons.
- Icons are monochrome and inherit text color. Unknown sports display without an icon; do not guess a sport or show a broken graphic.
