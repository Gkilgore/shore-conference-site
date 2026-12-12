# Desktop layout review

December 11, 2026 · Greg's direction: use balance, white space and alignment deliberately across the site.

## Schedule Building

The first version used a full-width heading, description and body for every stage. Step 3 contained only two buttons and a short note, so its height and width overstated the amount of content. Step 4 stacked several short full-width bars before reaching the schedule.

This pass changes the composition:

- Section titles and their short explanations share a heading row on desktop.
- Build is a compact strip with the title, the number of planned matchups and rounds, date availability, and actions. The date count reports a shortfall or dates that will remain open.
- The schedule summary and closed review checks share a row. Expanded checks get their own width for the actual issue list.
- A division grid with up to four dates sits beside the matchup list on desktop. A grid with more dates uses the full width, with matchup cards in columns below it. Large lists scroll within those areas rather than stretching the entire page. Small lists retain their natural height.
- Release copy and actions share a row when they fit. School preview cards use columns and their school selector has a control-sized width.
- School-selection controls and the selection summary share a toolbar. The summary shows up to six names, followed by the number of additional selected schools; the complete roster stays below it.
- Month controls and the selected-date count share a toolbar. Phones stack the same content in reading order.

These are layout and explanatory changes to the local preview. They do not change release permissions or live school calendars.

Validation: the builder markup has balanced tags, unique IDs and no nested forms; JavaScript syntax checks and all 475 Node tests pass. A fresh desktop/phone visual check of this density pass remains pending because both preview-control tools failed to load during this session.

## Shared patterns reviewed in code

| Area | Existing pattern | Direction |
| --- | --- | --- |
| Home and shared section headings | `.section-heading` already places a title beside a link or filter; upcoming game lists use two desktop columns. | Reuse this relationship for short headings and controls. |
| School directory and team cards | The school directory uses cards sized to their content. Team cards use responsive columns. | Keep columns driven by readable card widths; check short and long school names. |
| Information | About already has columns for related facts and next links. Article text is limited to a readable line length. | Preserve reading width; group related short facts instead of stretching each into a full-width panel. |
| Subscribe and sign-in | Subscribe has a 52rem content limit; sign-in uses a 28rem card. | These are useful examples of matching width to the task. |
| Staff | Account and preview controls use horizontal flex layouts. The Schedule Building iframe fills the staff content area. | Keep short staff actions in shared rows; avoid expanding their inner cards just because the workspace is wide. |
| Calendars and tables | Calendar and schedule content need room for dates, schools and details. | Keep that space for the data, with scrolling where necessary. |

This source review is not a completed visual audit of every page. Further page-specific changes should use the same checks in the [design guide](design-guide.md), with sparse and populated data at desktop and phone widths.
