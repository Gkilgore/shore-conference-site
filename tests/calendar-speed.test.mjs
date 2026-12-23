// The calendar function's speed work: lookups start together with the same failure rules, long feeds fold quickly to the
// same bytes, and the home and bracket pages can ask for only what they draw.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, databaseLoader } from '../supabase/functions/public-calendar/handler.mjs';
import { buildCalendar, parseOptions, publicSchedule } from '../supabase/functions/public-calendar/calendar.mjs';

// The folding rule as first written: count each character's UTF-8 bytes, never split one, 75 bytes a line.
function plainFold(line) {
  let result = '', length = 0;
  for (const character of line) {
    const size = Buffer.byteLength(character);
    if (length + size > 75) { result += '\r\n '; length = 1; }
    result += character;
    length += size;
  }
  return result;
}
const feedOf = (title, notes = '') => buildCalendar({ scope: 'conference', name: 'Test', events: [{ id: 'g', revision: 1,
  updated_at: '2031-01-01T00:00:00Z', title, start: '2031-09-01T15:00:00', location: '', status: 'Scheduled', notes }] });

test('folding keeps the same bytes for plain, accented and emoji text at every length', () => {
  for (const character of ['a', '\u00e9', '\u2019', '\ud83c\udfdf', '\ud800']) {
    for (let length = 55; length < 160; length++) {
      const title = 'x'.repeat(length % 4) + character.repeat(length);
      assert.ok(feedOf(title).includes('\r\n' + plainFold('SUMMARY:' + title) + '\r\n'), character + ' x ' + length);
    }
  }
});

test('folding does not encode text one character at a time', t => {
  const encode = t.mock.method(TextEncoder.prototype, 'encode');
  feedOf('Girls Varsity Soccer \u00b7 Colts Neck at Marlboro', 'n'.repeat(500));
  assert.equal(encode.mock.callCount(), 0);
});

