// Builds private divisional matchups around protected dates, opponents and hosts.
const builderGenerator = (() => {
  const pairKey = (a, b) => a < b ? a + '|' + b : b + '|' + a;
  const compareDates = (a, b) => a.date.localeCompare(b.date);

  function groupPairs(games) {
    const pairs = new Map();
    for (const game of games) {
      const key = pairKey(game.home, game.away);
      if (!pairs.has(key)) pairs.set(key, []);
      pairs.get(key).push(game);
    }
    return pairs;
  }

  function checkProtected(setup, fixed, dates, names) {
    const occupied = new Set(), hosts = new Map(), guests = new Map();
    const maximum = Math.ceil((setup.roster.length - 1) * setup.meetings / 2);
    for (const game of fixed) {
      if (!dates.includes(game.date)) {
        const blocked = setup.blackouts.find(day => day.date === game.date);
        if (blocked) throw new Error(`A protected game on ${game.date} falls on a blackout date${blocked.note ? ': ' + blocked.note : '.'}`);
        throw new Error(`A protected game on ${game.date} is outside the selected playing dates.`);
      }
      for (const school of [game.home, game.away]) {
        const slot = school + '|' + game.date;
        if (occupied.has(slot)) throw new Error(`${names[school]} has two protected games on ${game.date}.`);
        occupied.add(slot);
      }
      for (const [counts, school] of [[hosts, game.home], [guests, game.away]]) {
        counts.set(school, (counts.get(school) || 0) + 1);
        if (counts.get(school) > maximum) throw new Error(`Protected games prevent balanced home and away totals for ${names[school]}.`);
      }
    }
    // A pair's hosts split as evenly as its meetings allow (1-1, 2-1, 2-2 ...).
    const hostCap = Math.ceil(setup.meetings / 2);
    for (const games of groupPairs(fixed).values()) {
      const { home, away } = games[0];
      if (games.length > setup.meetings) throw new Error(`${names[home]} and ${names[away]} already have too many protected meetings.`);
      const hosted = games.filter(game => game.home === home).length;
      if (setup.meetings > 1 && Math.max(hosted, games.length - hosted) > hostCap) {
        throw new Error(setup.meetings === 2
          ? `Both protected meetings between ${names[home]} and ${names[away]} have the same host.`
          : `Protected games give one school more than ${hostCap} of the ${setup.meetings} meetings between ${names[home]} and ${names[away]}.`);
      }
    }
  }

  // The stationary slot is a bye for odd divisions. Alternating the ends
  // of the circle balances every leg without creating long home/away runs.
  function roundRobin(order, meetings, dates) {
    const circle = [...order];
    if (circle.length % 2) circle.unshift(null);
    const rounds = [];
    for (let round = 0; round < circle.length - 1; round++) {
      const games = [];
      for (let i = 0; i < circle.length / 2; i++) {
        let home = circle[i], away = circle[circle.length - i - 1];
        if (!home || !away) continue;
        if ((i === 0 ? round : i) % 2) [home, away] = [away, home];
        games.push({ home, away });
      }
      rounds.push(games);
      circle.splice(1, 0, circle.pop());
    }
    const games = [];
    for (let leg = 0; leg < meetings; leg++) {
      // Mirror the return leg, so changing ends never extends a run at its boundary.
      const returning = leg % 2;
      for (let r = 0; r < rounds.length; r++) {
        const round = rounds[returning ? rounds.length - 1 - r : r];
        const date = dates[leg * rounds.length + r];
        for (const pair of round) games.push(returning ? { date, home: pair.away, away: pair.home } : { date, ...pair });
      }
    }
    return games;
  }

  // Move the connected chain between two dates, not the entire round. This
  // preserves all school/date capacities, including on spare dates and byes.
  function fitDates(games, fixed, dates) {
    if (!fixed.length) return true;
    const pairs = groupPairs(games);
    const calendar = new Map(dates.map(date => [date, new Map()]));
    function book(game) {
      const day = calendar.get(game.date);
      day.set(game.home, game); day.set(game.away, game);
    }
    games.forEach(book);
    for (const pin of fixed) {
      const options = pairs.get(pairKey(pin.home, pin.away)).filter(game => !game.fixed);
      let chosen = options.find(game => game.date === pin.date);
      if (!chosen) {
        for (const option of options) {
          const old = option.date, visited = new Set([option]);
          for (const edge of visited) {
            const day = calendar.get(edge.date === old ? pin.date : old);
            for (const school of [edge.home, edge.away]) if (day.has(school)) visited.add(day.get(school));
          }
          if ([...visited].some(edge => edge.fixed)) continue;
          for (const edge of visited) {
            const day = calendar.get(edge.date);
            day.delete(edge.home); day.delete(edge.away);
          }
          for (const edge of visited) {
            edge.date = edge.date === old ? pin.date : old;
            book(edge);
          }
          chosen = option;
          break;
        }
      }
      if (!chosen) return false;
      chosen.fixed = pin;
    }
    return true;
  }

  function flip(game) { [game.home, game.away] = [game.away, game.home]; }

  function schoolCost(games, school, limit) {
    let homes = 0, run = 0, last, breaks = 0, violations = 0;
    for (const game of games) {
      const home = game.home === school;
      if (home) homes++;
      run = home === last ? run + 1 : 1;
      if (run > 1) breaks++;
      if (limit && run > limit) violations++;
      last = home;
    }
    return { hard: violations + Math.max(0, Math.abs(2 * homes - games.length) - 1), breaks };
  }

  // Optimize orientations without moving a game. Every leg of a pair flips
  // together to keep its hosts alternating. One overall reversal also lets an unchanged
  // division rotate all last season's hosts without giving up its balance.
  function fitHosts(games, setup, history, alternate, deadline) {
    games.sort(compareDates);
    const pairs = groupPairs(games);
    let votes = 0;
    for (const [key, pair] of pairs) {
      const prior = history?.get(key);
      if (prior === pair[0].home) votes++; else if (prior === pair[0].away) votes--;
    }
    if (votes > 0 || (!votes && alternate)) games.forEach(flip);
    const groups = [];
    for (const pair of pairs.values()) {
      const pins = pair.filter(game => game.fixed);
      const mismatched = pins.filter(game => game.fixed.home !== game.home);
      if (mismatched.length && mismatched.length === pins.length) pair.forEach(flip);
      else if (mismatched.length && setup.meetings > 1) return false;
      else mismatched.forEach(flip);
      if (setup.meetings > 1) { if (!pins.length) groups.push(pair); }
      else for (const game of pair) if (!game.fixed) groups.push([game]);
    }

    const bySchool = new Map(setup.roster.map(id => [id, []]));
    for (const game of games) { bySchool.get(game.home).push(game); bySchool.get(game.away).push(game); }
    const cost = id => schoolCost(bySchool.get(id), id, setup.maxStreak);
    const costs = new Map(setup.roster.map(id => [id, cost(id)]));
    let hard = [...costs.values()].reduce((sum, c) => sum + c.hard, 0);
    if (!hard && !history?.size) return true;
    for (let pass = 0; pass < 12 && Date.now() < deadline; pass++) {
      let improved = false;
      for (const group of groups) {
        const { home, away } = group[0];
        const left = costs.get(home), right = costs.get(away);
        const first = pairs.get(pairKey(home, away))[0];
        const prior = history?.get(pairKey(home, away));
        const repeated = prior === first.home;
        group.forEach(flip);
        const a = cost(home), b = cost(away);
        const delta = a.hard + b.hard - left.hard - right.hard;
        const hostDelta = Number(prior === first.home) - Number(repeated);
        const breakDelta = a.breaks + b.breaks - left.breaks - right.breaks;
        if (delta < 0 || (delta === 0 && (hostDelta < 0 || (hostDelta === 0 && breakDelta < 0)))) {
          hard += delta; costs.set(home, a); costs.set(away, b); improved = true;
        } else group.forEach(flip);
      }
      if (!improved || (!hard && !history?.size)) break;
    }
    return hard === 0;
  }

  // For tight draws a circle is not the only possible set of rounds. Fill
  // actual school/date slots chronologically, pruning impossible counts. A
  // work bound keeps difficult combinations from hanging a staff browser.
  function searchSlots(setup, fixed, dates, history, deadline) {
    const { roster, meetings, maxStreak } = setup;
    const count = roster.length, total = (count - 1) * meetings;
    const needed = total * count / 2 - fixed.length;
    if (needed > 400) return null;
    const index = new Map(roster.map((id, i) => [id, i]));
    const days = dates.map(() => Array(count).fill(null));
    const left = Array.from({ length: count }, () => Array(count).fill(meetings));
    const hosts = Array(count).fill(0), guests = [...hosts], balances = [...hosts], runs = [...hosts];
    const pairHosts = Array.from({length: count}, () => Array(count).fill(0));
    for (const game of fixed) {
      const a = index.get(game.home), b = index.get(game.away), d = dates.indexOf(game.date);
      days[d][a] = days[d][b] = game;
      hosts[a]++; guests[b]++; pairHosts[a][b]++;
      left[a][b]--; left[b][a]--;
    }
    const freeGames = hosts.map((h, i) => total - h - guests[i]);
    const freeSlots = days.slice().reverse().reduce((counts, day) => {
      counts.unshift(day.map((g, i) => (counts[0]?.[i] || 0) + (g ? 0 : 1)));
      return counts;
    }, []);
    const answer = [...fixed], cap = Math.ceil(total / 2);
    let budget = 90000;

    function advance(day, start, remaining) {
      if (--budget <= 0 || Date.now() >= deadline) return false;
      if (day === days.length) return remaining === 0;
      const slots = days[day];
      if (start === count) return advance(day + 1, 0, remaining);
      const i = start, taken = slots[i];
      if (taken) {
        // Count the side once, when this school's slot is visited.
        const previous = runs[i], sign = taken.home === roster[i] ? 1 : -1;
        runs[i] = previous * sign > 0 ? previous + sign : sign;
        const ok = (!maxStreak || Math.abs(runs[i]) <= maxStreak) && advance(day, i + 1, remaining);
        runs[i] = previous;
        return ok;
      }
      if (freeGames[i] > freeSlots[day][i]) return false;
      const options = [];
      for (let j = i + 1; j < count; j++) {
        if (slots[j] || !left[i][j]) continue;
        for (const [h, v] of [[i,j],[j,i]]) {
          if (hosts[h] >= cap || guests[v] >= cap || pairHosts[h][v] >= Math.ceil(meetings / 2)) continue;
          if (maxStreak && (runs[h] >= maxStreak || runs[v] <= -maxStreak)) continue;
          const prior = history?.get(pairKey(roster[h],roster[v]));
          const score = (runs[h] < 0) + (runs[v] > 0) + freeGames[j] - balances[h] + balances[v]
            + (left[i][j] === meetings && prior === roster[v] ? 2 : 0);
          options.push({ h, v, j, score });
        }
      }
      options.sort((a,b) => b.score - a.score);
      for (const {h,v,j} of options) {
        const game = { date: dates[day], home: roster[h], away: roster[v] };
        slots[i] = slots[j] = game; answer.push(game);
        left[i][j]--; left[j][i]--; freeGames[i]--; freeGames[j]--;
        hosts[h]++; guests[v]++; pairHosts[h][v]++; balances[h]++; balances[v]--;
        if (advance(day, i, remaining - 1)) return true;
        slots[i] = slots[j] = null; answer.pop();
        left[i][j]++; left[j][i]++; freeGames[i]++; freeGames[j]++;
        hosts[h]--; guests[v]--; pairHosts[h][v]--; balances[h]--; balances[v]++;
        if (budget <= 0 || Date.now() >= deadline) return false;
      }
      return freeGames[i] < freeSlots[day][i] && advance(day, i + 1, remaining);
    }
    // With many dates/teams a recursive visit of every empty slot is unsafe.
    if (dates.length * (count + 1) + needed > 1800) return null;
    return advance(0, 0, needed) ? answer.sort(compareDates) : null;
  }

  function build(setup, fixed, history, names) {
    const { roster, meetings } = setup, count = roster.length;
    const blocked = new Set(setup.blackouts.map(day => day.date));
    const dates = setup.dates.filter(date => !blocked.has(date));
    const required = (count - 1 + count % 2) * meetings;
    if (count * (count - 1) / 2 * meetings > 3000) throw new Error('This draw exceeds the 3,000-game limit. Reduce the roster or games per opponent.');
    checkProtected(setup, fixed, dates, names);
    if (dates.length < required) throw new Error(`Add at least ${required} playing dates not on blackout days for this roster and games-per-opponent choice.`);
    if (setup.maxStreak === 1 && count > 2 && count % 2 === 0 && dates.length === required) {
      throw new Error('Perfect home/away alternation is impossible when this even roster plays every date. Add dates or raise the streak limit.');
    }

    let seed = 1729;
    const shuffled = list => {
      const result = [...list];
      for (let i = result.length - 1; i > 0; i--) {
        seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
        const j = Math.floor((seed / 4294967296) * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
      }
      return result;
    };
    const start = Date.now(), circleDeadline = start + 550;
    for (let attempt = 0; attempt < 40 && (attempt === 0 || Date.now() < circleDeadline); attempt++) {
      const order = attempt < 2 ? roster : shuffled(roster);
      const games = roundRobin(order, meetings, dates);
      if (!fitDates(games, attempt < 2 ? fixed : shuffled(fixed), dates)) continue;
      if (fitHosts(games, setup, history, attempt % 2, circleDeadline)) {
        return games.map(game => game.fixed || game);
      }
    }
    const completion = searchSlots(setup, fixed, dates, history, start + 1300);
    if (completion) return completion;
    throw new Error('No schedule found within the search limit. Try more playing dates, adjust protected games, or raise the home/away streak limit. Your games have not changed.');
  }
  return { build, pairKey };
})();
