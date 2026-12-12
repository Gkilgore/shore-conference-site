// Select playing dates and blackouts with local, year-aware holiday reminders.
const playingDates = (() => {
  const dayMs = 86400000;
  const iso = date => date.toISOString().slice(0, 10);
  const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dateLabel = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const monthDate = index => new Date(Date.UTC(Math.floor(index / 12), index % 12, 1));
  const hebrewYear = new Intl.DateTimeFormat('en-US-u-ca-hebrew', { year: 'numeric', timeZone: 'UTC' });

  // Actual calendar dates, not school closures or federal substitute days.
  function holidaysFor(year) {
    const holidays = new Map();
    const at = (month, day) => new Date(Date.UTC(year, month - 1, day));
    const mark = (date, name) => {
      const key = iso(date);
      holidays.set(key, [...(holidays.get(key) || []), name]);
    };
    const weekday = (month, day, target, occurrence = 1) => {
      const first = at(month, day);
      return at(month, day + (target - first.getUTCDay() + 7) % 7 + 7 * (occurrence - 1));
    };
    for (const [month, day, name] of [[1, 1, "New Year's Day"], [6, 19, 'Juneteenth'],
      [7, 4, 'Independence Day'], [11, 11, 'Veterans Day'], [12, 25, 'Christmas Day']]) {
      mark(at(month, day), name);
    }
    mark(weekday(1, 1, 1, 3), 'Martin Luther King Jr. Day');
    mark(weekday(2, 1, 1, 3), 'Presidents Day');
    mark(weekday(5, 25, 1), 'Memorial Day');
    mark(weekday(9, 1, 1), 'Labor Day');
    mark(weekday(10, 1, 1, 2), 'Columbus Day');
    mark(weekday(11, 1, 4, 4), 'Thanksgiving');

    // Gregorian Easter (Oudin's computus); Good Friday is two days earlier.
    const century = Math.floor(year / 100);
    const golden = year % 19;
    const correction = Math.floor((century - 17) / 25);
    const moon = (century - Math.floor(century / 4) - Math.floor((century - correction) / 3) + 19 * golden + 15) % 30;
    const paschal = moon === 29 || (moon === 28 && golden > 10) ? moon - 1 : moon;
    const sunday = (year + Math.floor(year / 4) + paschal + 2 - century + Math.floor(century / 4)) % 7;
    const easter = at(3, 28 + paschal - sunday);
    mark(easter, 'Easter');
    mark(new Date(+easter - 2 * dayMs), 'Good Friday');

    // 1 Tishri starts the Hebrew year. Mark the prior evening separately.
    const oldYear = hebrewYear.format(at(8, 31));
    for (let day = at(9, 1); day < at(11, 1); day.setUTCDate(day.getUTCDate() + 1)) {
      if (hebrewYear.format(day) === oldYear) continue;
      for (const [offset, name] of [[-1, 'Rosh Hashanah begins at sundown'], [0, 'Rosh Hashanah'],
        [1, 'Rosh Hashanah'], [8, 'Yom Kippur begins at sundown'], [9, 'Yom Kippur']]) {
        mark(new Date(+day + offset * dayMs), name);
      }
      break;
    }
    return holidays;
  }

  function read(text) {
    const dates = text.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    const invalid = dates.some(value => !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      Number.isNaN(+new Date(value)) || iso(new Date(value)) !== value);
    return { dates: [...new Set(dates)].sort(), error: invalid ? 'Fix the invalid dates in the date list before selecting on the calendar.'
      : dates.length !== new Set(dates).size ? 'Remove duplicate dates from the date list before selecting on the calendar.'
        : dates.length > 180 ? 'Choose up to 180 playing dates.' : '' };
  }

  // These are viewing windows, not rules limiting when a sport may play.
  function monthsFor(season, year) {
    if (!Number.isInteger(year) || year < 2000 || year > 2100) return [];
    const start = year * 12 + ({ Fall: 7, Winter: 10, Spring: 2 }[season] ?? 7);
    return Array.from({ length: season === 'Winter' ? 5 : 4 }, (_, index) => start + index);
  }

  function selectRange(dates, start, end, adding) {
    const result = new Set(dates);
    const first = Math.min(+new Date(start), +new Date(end));
    const last = Math.max(+new Date(start), +new Date(end));
    for (let time = first; time <= last; time += dayMs) {
      const date = iso(new Date(time));
      if (adding) result.add(date);
      else result.delete(date);
    }
    return [...result].sort();
  }

  function make(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function blackoutEditor(notify) {
    const panel = make('section', '', 'playing-blackouts');
    panel.append(make('h4', 'Blackout dates'), make('p', 'The generator skips these dates, even when selected.'));
    const fields = make('div', '', 'filters playing-blackout-fields');
    const date = make('input'), note = make('input');
    date.type = 'date';
    note.type = 'text';
    note.maxLength = 200;
    const dateLabel = make('label', 'Date'), noteLabel = make('label', 'Note (optional)');
    dateLabel.append(date); noteLabel.append(note);
    const add = make('button', 'Add blackout', 'button secondary');
    add.type = 'button';
    fields.append(dateLabel, noteLabel, add);
    const list = make('ul', '', 'playing-blackout-list');
    panel.append(fields, list);
    const blocked = new Map();

    function draw() {
      list.replaceChildren();
      list.hidden = !blocked.size;
      for (const [value, reason] of [...blocked].sort(([a], [b]) => a.localeCompare(b))) {
        const item = make('li');
        item.append(make('span', reason ? value + ' · ' + reason : value));
        if (!date.disabled) {
          const remove = make('button', 'Remove', 'button secondary');
          remove.type = 'button';
          remove.setAttribute('aria-label', 'Remove blackout for ' + value);
          remove.addEventListener('click', () => {
            if (date.disabled) return;
            blocked.delete(value); draw(); notify(); date.focus();
          });
          item.append(remove);
        }
        list.append(item);
      }
    }
    function addDate() {
      if (date.disabled) return;
      const limitReached = blocked.size >= 180 && !blocked.has(date.value);
      date.setCustomValidity(!date.value ? 'Choose a blackout date.' : limitReached ? 'Choose up to 180 blackout dates.' : '');
      if (!date.reportValidity()) { date.focus(); return; }
      blocked.set(date.value, note.value.trim());
      date.value = note.value = '';
      add.textContent = 'Add blackout';
      draw(); notify(); date.focus();
    }
    add.addEventListener('click', addDate);
    date.addEventListener('input', () => {
      date.setCustomValidity('');
      const exists = blocked.has(date.value);
      add.textContent = exists ? 'Update blackout' : 'Add blackout';
      if (exists) note.value = blocked.get(date.value);
    });
    fields.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target !== add) { event.preventDefault(); addDate(); }
    });
    // Draft inputs are not setup changes until Add/Update blackout is pressed.
    for (const type of ['input', 'change']) fields.addEventListener(type, event => event.stopPropagation());
    return { panel, blocked, refresh(locked, first, last, saved) {
      if (saved !== undefined) {
        blocked.clear();
        for (const entry of saved || []) blocked.set(entry.date, entry.note || '');
        date.value = note.value = '';
        date.setCustomValidity('');
        add.textContent = 'Add blackout';
      }
      date.disabled = note.disabled = add.disabled = locked;
      date.min = Number.isInteger(first) ? iso(monthDate(first)) : '';
      date.max = Number.isInteger(last) ? iso(new Date(+monthDate(last + 1) - dayMs)) : '';
      draw();
    } };
  }

  function mount(root, input) {
    const controls = make('div', '', 'actions playing-date-controls');
    const earlier = make('button', '‹', 'button secondary playing-month-arrow');
    const later = make('button', '›', 'button secondary playing-month-arrow');
    const clear = make('button', 'Clear all dates', 'button secondary');
    const count = make('p', '', 'committee-game-meta');
    count.setAttribute('role', 'status');
    const message = make('p', '', 'committee-game-meta');
    message.setAttribute('role', 'alert');
    const months = make('div', '', 'playing-months');
    const calendar = make('div', '', 'playing-calendar-view');
    const range = make('p', '', 'playing-month-range');
    range.setAttribute('role', 'status');
    for (const button of [earlier, later, clear]) button.type = 'button';
    controls.append(clear);
    calendar.append(earlier, range, later, months);
    const legend = make('p', '✓ Selected · ★ Holiday reminder (still playable) · × Blackout (unavailable)', 'playing-date-legend');
    const blackouts = blackoutEditor(() => input.dispatchEvent(new Event('input', { bubbles: true })));
    root.append(controls, count, message, legend, calendar, blackouts.panel);
    let visible = [], currentKey, locked = false, focusDate, anchor, drag, firstMonth, lastMonth;
    let suppressClick = false;
    const cells = new Map();
    const calendars = new Map();

    const canShift = step => !locked && visible.length && visible[0] + step >= firstMonth && visible.at(-1) + step <= lastMonth;
    const rangeLabel = step => `${monthLabel.format(monthDate(visible[0] + step))} through ${monthLabel.format(monthDate(visible.at(-1) + step))}`;

    function sync() {
      const state = read(input.value);
      const selected = new Set(state.dates);
      let shown = 0;
      for (const [date, button] of cells) {
        const active = selected.has(date);
        const unavailable = blackouts.blocked.has(date);
        const labels = [button.dataset.label];
        if (button.dataset.holiday) labels.push(button.dataset.holiday);
        if (unavailable) labels.push('Blackout: unavailable' + (blackouts.blocked.get(date) ? ' · ' + blackouts.blocked.get(date) : ''));
        button.dataset.unavailable = String(unavailable);
        button.setAttribute('aria-label', labels.join(' · '));
        button.title = labels.join(' · ') + (active ? ' · Selected' : '');
        button.dataset.marks = (active ? '✓' : '') + (button.dataset.holiday ? '★' : '') + (unavailable ? '×' : '');
        button.setAttribute('aria-pressed', String(active));
        button.disabled = locked || Boolean(state.error);
        if (active) shown++;
      }
      const outside = selected.size - shown;
      const excluded = [...selected].filter(date => blackouts.blocked.has(date)).length;
      count.textContent = `${selected.size} ${selected.size === 1 ? 'date' : 'dates'} selected${excluded ? ` · ${excluded} unavailable · ${selected.size - excluded} usable` : ''}${outside ? ` · ${outside} outside the months shown; see the date list` : ''}.`;
      message.textContent = state.error;
      message.hidden = !state.error;
      // At a year boundary, keep the arrow focusable so repeated keyboard use does not lose its place.
      for (const [button, step] of [[earlier, -1], [later, 1]]) {
        button.disabled = locked || !visible.length;
        button.setAttribute('aria-disabled', String(!canShift(step)));
        button.setAttribute('aria-label', canShift(step) ? `Show ${rangeLabel(step)}` : `${step < 0 ? 'Previous' : 'Next'} month unavailable`);
      }
      range.textContent = visible.length ? `${monthLabel.format(monthDate(visible[0]))} – ${monthLabel.format(monthDate(visible.at(-1)))}` : 'Choose a schedule year';
      clear.disabled = locked || !input.value.trim();
    }

    function commit(dates) {
      if (dates.length > 180) {
        message.textContent = 'Choose up to 180 playing dates.';
        message.hidden = false;
        return;
      }
      input.value = dates.join('\n');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function setFocus(date) {
      if (!cells.has(date)) return;
      for (const [value, button] of cells) button.tabIndex = value === date ? 0 : -1;
      focusDate = date;
    }

    function draw() {
      cells.clear();
      months.replaceChildren();
      for (const index of visible) {
        const first = monthDate(index);
        const year = first.getUTCFullYear();
        if (!calendars.has(year)) calendars.set(year, holidaysFor(year));
        const reminders = [];
        const group = make('section', '', 'playing-month');
        const label = monthLabel.format(first);
        group.setAttribute('aria-label', label);
        group.append(make('h4', label));
        const grid = make('div', '', 'playing-month-days');
        for (const name of ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']) {
          const day = make('span', name, 'playing-weekday');
          day.setAttribute('aria-hidden', 'true'); grid.append(day);
        }
        for (let blank = 0; blank < first.getUTCDay(); blank++) grid.append(make('span'));
        const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
        for (let day = 1; day <= length; day++) {
          const date = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), day));
          const value = iso(date);
          const button = make('button', String(day), 'playing-day');
          button.type = 'button'; button.dataset.date = value;
          button.dataset.label = dateLabel.format(date);
          const holiday = calendars.get(year).get(value);
          if (holiday) {
            button.dataset.holiday = holiday.join(' / ');
            reminders.push(day + ': ' + button.dataset.holiday);
          }
          button.tabIndex = -1;
          grid.append(button); cells.set(value, button);
        }
        group.append(grid);
        if (reminders.length) group.append(make('p', reminders.join(' · '), 'playing-holidays'));
        months.append(group);
      }
      const selected = read(input.value).dates;
      setFocus(cells.has(focusDate) ? focusDate : selected.find(date => cells.has(date)) || cells.keys().next().value);
      sync();
    }

    const dayButton = event => event.target.closest('button[data-date]');
    months.addEventListener('click', event => {
      const button = dayButton(event);
      if (!button || button.disabled || (event.detail > 0 && suppressClick)) return;
      const date = button.dataset.date;
      const selected = read(input.value).dates;
      commit(selectRange(selected, event.shiftKey && anchor ? anchor : date, date, event.shiftKey || !selected.includes(date)));
      anchor = date; setFocus(date);
    });
    months.addEventListener('pointerdown', event => {
      const button = dayButton(event);
      if (event.pointerType !== 'mouse' || event.button !== 0 || !button || button.disabled) return;
      event.preventDefault();
      const date = button.dataset.date;
      const dates = read(input.value).dates;
      drag = { start: event.shiftKey && anchor ? anchor : date, dates, adding: event.shiftKey || !dates.includes(date) };
      suppressClick = true;
      commit(selectRange(dates, drag.start, date, drag.adding));
      anchor = date; setFocus(date); button.focus();
    });
    months.addEventListener('pointerover', event => {
      const button = dayButton(event);
      if (drag && button && !button.disabled) commit(selectRange(drag.dates, drag.start, button.dataset.date, drag.adding));
    });
    document.addEventListener('pointerup', () => {
      drag = undefined;
      setTimeout(() => { suppressClick = false; }, 0);
    });
    document.addEventListener('pointercancel', () => { drag = undefined; suppressClick = false; });
    months.addEventListener('keydown', event => {
      const button = dayButton(event);
      if (!button || button.disabled) return;
      const date = new Date(button.dataset.date);
      const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
        Home: -date.getUTCDay(), End: 6 - date.getUTCDay() };
      if (Object.hasOwn(steps, event.key)) date.setUTCDate(date.getUTCDate() + steps[event.key]);
      else if (event.key === 'PageUp' || event.key === 'PageDown') {
        const day = date.getUTCDate();
        date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + (event.key === 'PageUp' ? -1 : 1));
        date.setUTCDate(Math.min(day, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()));
      } else return;
      event.preventDefault();
      const target = iso(date);
      if (cells.has(target)) { setFocus(target); cells.get(target).focus(); }
    });
    function shiftMonths(step) {
      if (!canShift(step)) return;
      visible = visible.map(month => month + step);
      drag = undefined;
      suppressClick = false;
      draw();
    }
    earlier.addEventListener('click', () => shiftMonths(-1));
    later.addEventListener('click', () => shiftMonths(1));
    clear.addEventListener('click', () => {
      if (clear.disabled) return;
      anchor = drag = undefined;
      suppressClick = false;
      commit([]);
    });
    input.addEventListener('input', sync);

    return { getBlackouts: () => [...blackouts.blocked].sort(([a], [b]) => a.localeCompare(b))
      .map(([date, note]) => ({ date, note })), refresh(season, year, disabled, saved) {
      const key = `${season}-${year}`;
      locked = disabled;
      firstMonth = year * 12 + (season === 'Winter' ? 6 : 0);
      lastMonth = firstMonth + 11;
      if (key !== currentKey) { visible = monthsFor(season, year); currentKey = key; anchor = undefined; }
      blackouts.refresh(locked || !visible.length, visible.length ? firstMonth : null, visible.length ? lastMonth : null, saved);
      drag = undefined;
      draw();
      if (!visible.length) { message.textContent = 'Enter a schedule year from 2000 to 2100 to show the calendar.'; message.hidden = false; }
    } };
  }

  return { read, monthsFor, selectRange, mount };
})();
