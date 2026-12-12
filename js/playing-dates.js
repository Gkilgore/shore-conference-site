// Multi-date season calendar; selections share the builder's saved date list.
const playingDates = (() => {
  const dayMs = 86400000;
  const iso = date => date.toISOString().slice(0, 10);
  const monthLabel = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const dateLabel = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const monthDate = index => new Date(Date.UTC(Math.floor(index / 12), index % 12, 1));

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

  function mount(root, input) {
    const make = (tag, text, className) => {
      const element = document.createElement(tag);
      if (text) element.textContent = text;
      if (className) element.className = className;
      return element;
    };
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
    root.append(controls, count, message, calendar);
    let visible = [], currentKey, locked = false, focusDate, anchor, drag, firstMonth, lastMonth;
    let suppressClick = false;
    const cells = new Map();

    const canShift = step => !locked && visible.length && visible[0] + step >= firstMonth && visible.at(-1) + step <= lastMonth;
    const rangeLabel = step => `${monthLabel.format(monthDate(visible[0] + step))} through ${monthLabel.format(monthDate(visible.at(-1) + step))}`;

    function sync() {
      const state = read(input.value);
      const selected = new Set(state.dates);
      let shown = 0;
      for (const [date, button] of cells) {
        const active = selected.has(date);
        button.setAttribute('aria-pressed', String(active));
        button.disabled = locked || Boolean(state.error);
        if (active) shown++;
      }
      const outside = selected.size - shown;
      count.textContent = `${selected.size} ${selected.size === 1 ? 'date' : 'dates'} selected${outside ? ` · ${outside} outside the months shown; see the date list` : ''}.`;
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
          button.setAttribute('aria-label', dateLabel.format(date));
          button.tabIndex = -1;
          grid.append(button); cells.set(value, button);
        }
        group.append(grid); months.append(group);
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

    return { refresh(season, year, disabled) {
      const key = `${season}-${year}`;
      locked = disabled;
      firstMonth = year * 12 + (season === 'Winter' ? 6 : 0);
      lastMonth = firstMonth + 11;
      if (key !== currentKey) { visible = monthsFor(season, year); currentKey = key; anchor = undefined; }
      drag = undefined;
      draw();
      if (!visible.length) { message.textContent = 'Enter a schedule year from 2000 to 2100 to show the calendar.'; message.hidden = false; }
    } };
  }

  return { read, monthsFor, selectRange, mount };
})();
