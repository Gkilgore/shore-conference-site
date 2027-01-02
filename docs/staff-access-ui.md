# Staff access controller

Load `js/staff-access.js` before the dashboard script. Create one controller per signed-in dashboard:

```js
const access = startStaffAccess(client, invite, () => schools);
```

Call `access.load()` when the Staff access tab opens, after the full public school list loads. Pass the actual signed-in invitation, never a role-preview value. Call `access.reset()` when leaving the tab and `access.stop()` before replacing the signed-in dashboard. The controller hides its panel until `list_staff_access()` verifies the current role; the invitation's role only gates the initial request. Errors and denied access clear account rows and drafts. Keep the status outside the panel so a denied or failed request remains readable.

Use these IDs (all are required). Existing shared staff styles supply the layout:

```html
<p id="staff-access-status" role="status" aria-live="polite"></p>
<section id="staff-access-panel" hidden>
  <h2>Staff access</h2>
  <p>Add invited access; the person signs in with the invited email. Several ADs may share a school.</p>
  <form id="staff-access-form">
    <div class="filters">
      <label>Invited email
        <input id="staff-access-email" type="email" maxlength="254" autocomplete="off" required>
      </label>
      <label>Name
        <input id="staff-access-name" maxlength="100" autocomplete="off" required>
      </label>
      <label>Access
        <select id="staff-access-role" required></select>
      </label>
      <label id="staff-access-school-field">School
        <select id="staff-access-school" required></select>
      </label>
    </div>
    <div class="staff-actions">
      <button id="staff-access-submit" class="button primary" type="submit">Review invited access</button>
      <button id="staff-access-cancel-edit" class="button secondary" type="button" hidden>Cancel edit</button>
    </div>
  </form>
  <h3>Current invited access</h3>
  <ul id="staff-access-list" class="game-list"></ul>
</section>
<dialog id="staff-access-review" class="game-details" aria-labelledby="staff-access-review-title">
  <h2 id="staff-access-review-title">Review invited access</h2>
  <p id="staff-access-review-summary"></p>
  <div class="staff-actions">
    <button id="staff-access-review-confirm" class="button primary" type="button">Add invited access</button>
    <button id="staff-access-review-cancel" class="button secondary" type="button">Cancel</button>
  </div>
</dialog>
```

`load()` returns whether the server verified permission and returned the list. The caller can use that result to update navigation. The controller handles adding, editing assignments and roles, and removing access; it does not send email, create login accounts, or use direct table writes. Creation sends a null revision; updates and removals send the selected record's revision. Every write requires a dialog review. Any result reloads the list; a stale rejection clears the old review and draft so a fresh selection and review are required.

Site admins can manage AD and conference-admin access. Conference admins can manage AD access. Site-admin records are displayed without edit/remove buttons; no form option grants site-admin access. The database repeats permission checks at save time. Name, email, and school text are inserted with `textContent`.

Automated controller checks: `node --test tests/staff-access.test.mjs`. No connected project or database changes are needed to run them.

## After adding someone

The site sends no email about new access. Once a new person is saved, **Next, for [name]** opens under Add a person (`#staff-access-next`, December 26, 2026): a message with the sign-in address and the email they must use, to copy or open in the office's own email, and **Turn on full access** when the AD's school is still off. Add a person sits above Using the platform, because a school can only be switched on once it has an AD.

## More than one access per email

One email can hold several access rows, for example the conference president who is also Shore Regional's AD (migration `20261209201439_staff_multiple_roles`). `public.users` is keyed by email and role, so a person has at most one row per role and one school per AD row.

- **Database.** Permission checks already ask whether any of the person's rows allows an action, so a person with two rows can do what either allows. Functions that need one acting row (`list_staff_access`, `manage_staff_access`, `import_opponent_directory`, tournament tools) use `shore_private.staff_actor()`, the highest row: site admin, then conference admin, then AD.
- **Adding and editing.** Adding access for an email that already has some adds a second row; the same role twice is refused. Edit and Remove act on one row, named by its revision, and the person's other rows stay. Saving a row copies its name to the person's other rows. A conference admin manages School AD rows only, and only for people whose every row is School AD. Nobody changes their own access, and site-admin rows are never changed here.
- **Working as.** At sign-in, `js/admin.js` reads every row the person holds (`js/staff-roles.js` orders and labels them). A person with more than one sees a Working as menu under their name. It opens the highest access first, or the one they last picked on that device, and switching restarts the dashboard in that access. If a game or bus sheet is unsaved, it asks first.

Checks: `node --test tests/staff-access.test.mjs tests/staff-roles.test.mjs`.
