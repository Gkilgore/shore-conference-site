# Documents, the viewer and the archive

How saved PDFs are shown, how to add new ones, and how older editions are kept. Greg does the adding; the conference office fills in a sheet.

## What visitors see

- A link to a saved PDF opens [document.html](../document.html) (`document.html?file=name.pdf`). The page shows the file on wide screens, with **Download** and **Open in new tab**. Phones get the two buttons, because a phone shows only the first page of a PDF placed inside a page. A division list also shows its schools as text: an entry that names two schools shows both ("Brick Township / Brick Memorial"), and the swimming file shows the boys' and girls' lists under their own titles.
- `js/document-links.js` sends the links there. Any page that links to a file in `assets/documents/` loads it. With JavaScript off, links open the PDF itself.
- The Information page has an **Archive** tab: every saved file, by school year. The Documents and Tournaments tabs show only the newest edition of each file.

## Adding new files

1. Send the office [templates/documents.csv](../templates/documents.csv). It opens in Excel or Google Sheets. One row per PDF.
2. Put the PDFs they send back in one folder. File names may use letters, numbers, dots, dashes and underscores.
3. Check the sheet. This changes nothing:

   ```bash
   node tools/import-documents.mjs sheet.csv folder-with-pdfs
   ```

4. Fix any rows it names, then add the files:

   ```bash
   node tools/import-documents.mjs sheet.csv folder-with-pdfs --save
   ```

5. Run `node --test tests/*.test.mjs`, look at the Information page, and commit. The tool copies each PDF to `assets/documents/<school year>/` and records it in `data/document-archive.js`.

### Sheet columns

| Column | What goes in it |
| --- | --- |
| title | The name shown on the site. Keep the same title every year and change only the year: "2027 Soccer Rules and Entry Information". |
| type | Alignment, Tournament regulations, Bracket, Entry form, Governance, Leadership, Award or Other. |
| sport | The sport, or blank. |
| school_year | Like `2027-28`. |
| file | The PDF's file name. |
| description | One sentence shown under the title. |
| notes | Optional caution shown in small print. |

### How a new edition replaces an old one

Two files are editions of the same document when they have the same sport and the same title once the years are removed. The edition with the latest school year shows on the Tournaments or Documents tab; the others show only in the Archive. Nothing is deleted. Brackets go on Tournaments, as buttons on their sport's page. Regulations and entry forms are sorted onto Tournaments too, but the public tournament pages do not show them (Greg, December 7, 2026), so they appear only in the Archive. Governance, leadership, award and other files go on Documents. Alignment PDFs show in the Archive; the Divisions tab still reads its schools from `data/conference-resources.js`.

Files saved before this tool existed stay where they are in `assets/documents/`. Their school years are in `legacyYears` in `data/document-archive.js`.

## Alignment sheet

[templates/alignment.csv](../templates/alignment.csv) is for the office to type a new alignment: one row per school. Leave gender blank for a sport with one list. Check a filled sheet with:

```bash
node tools/check-alignment.mjs sheet.csv
```

It flags a school that is not in the directory or is placed in two divisions, then prints each team's divisions. It changes nothing. The full division breakdowns are merged, so a checked sheet is now copied into the Divisions tab by hand, following [conference resources](conference-resources.md): one row per school there becomes one entry, and two schools that play as one team share an entry (`'brick-township/brick-memorial'`). A tool that writes the list straight from the sheet is not built yet.

## Staff Documents tab

**Moved December 8 (Alexa):** the upload is now **Website updates → Documents** in the conference office view; the old Documents and Tournaments tabs no longer show in the staff menu (they can be shown again in `selectView`, `js/staff-schedule.js`). The form, file list and rules below are unchanged. Each sport's rules and brackets are uploaded in the Tournaments tab (it was Website updates → Tournaments until December 15).

Conference admins can upload PDFs themselves on the staff page, under **Documents**. Site admins reach it through the Conference office view, the same way as Tournaments. ADs do not see it.

- The form asks for the PDF, a title, a type, an optional sport, the school year, a one-sentence description and an optional note. Files are PDF only, up to 10 MB.
- A file shows on the public Information page as soon as it is uploaded. There is no draft step.
- **Remove** takes two clicks and takes the file off the public site.
- Uploaded files follow the same edition rule as imported ones: same sport and same title apart from the year.

### Where uploaded files live

Uploaded files are kept in Supabase, not in this repository:

- The list is the `conference_documents` table. Anyone can read it. Only conference admins and site admins can add, edit or remove rows. The public cannot see who uploaded a file.
- The PDFs are in the `conference-documents` storage bucket, in one folder per school year.
- The rules are in `supabase/migrations/20261114120347_conference_documents.sql`, with a permission test in `supabase/tests/conference-documents.sql`.

The public pages read the table when they load and add those files to the ones saved in the repository. If Supabase cannot be reached, the pages still show the saved files.

**Applied and permission-tested on November 14, 2026** in project `jrtcyihpdrcnhxgproyw`. Greg confirmed this is the project the published website should use. The permission test passed and rolled back its fixtures.

### Which way to add a file

Either way works and both show in the same places. The staff tab is for the conference office and needs no deploy. The import tool keeps the file in the repository, which suits files Greg adds himself and wants under version control.

Division lists are different: an uploaded alignment PDF shows in the Archive, but the schools on the Divisions tab are still typed into `data/conference-resources.js` by Greg.

## SCT Rules and Regulations PDFs (staff only)

Added December 21, 2026 (Alexa). Each sport's Shore Conference Tournament rules PDF lives on its tile in **AD Resources → SCT Rules and Regulations** on the staff page. These are not public.

The staff upload form in Website updates → Documents doesn't offer the Tournament regulations type (December 24, 2026), because files uploaded there are public. Regulations already in the Archive stay until someone removes them.

- **Who uploads:** the conference office and site admins only, in the conference office view. A sport's pop-up has **Upload PDF** (or **Replace PDF** once one is posted). PDF only, up to 10 MB; the first bytes must read `%PDF`.
- **Who views:** any signed-in staff account (ADs, the conference office, site admins). For an AD, a sport with its rules posted is a link marked **PDF**: one click opens the PDF itself in a new browser tab, with no pop-up. A sport without rules opens a pop-up that says "Coming soon". For the conference office, every tile opens the pop-up (it also uploads); **View PDF** there opens the file in a new tab the same way.
- **Not through the document viewer (Alexa, December 22, 2026):** these PDFs are an exception to the rule that saved PDFs open in `document.html`. The viewer is a public page, so its menu put staff on the Information tab and added a click. The files open through signed links that last an hour, made in one batch when the tab loads and made again when a link is more than 50 minutes old (the new tab opens at once and the file loads in it).
- **Replacing:** a new upload replaces the old one on the tile. Every earlier upload is kept and listed under **Earlier uploads** in the pop-up for the office. Nothing is edited or removed from the list.
- **Where they live:** the `sct_rule_documents` table (one row per upload, newest shown) and the private `sct-rules` storage bucket, in one folder per sport (`boys-soccer/<random id>.pdf`). The rules are in `supabase/migrations/20261221120000_sct_rule_documents.sql`, with a permission test in `supabase/tests/sct-rule-documents.sql`. **Applied and permission-tested on December 21, 2026** in project `jrtcyihpdrcnhxgproyw` (recorded there as `20261221201013`); the test rolled back its fixtures.
- **Code:** `js/staff-sct-rules.js` (tiles, pop-up, upload and the signed links).

