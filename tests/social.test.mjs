// Tests the social media link checks, the school picker's order, the staff tab and where the public sections sit.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const context = vm.createContext({ URL });
vm.runInContext(read('js/social-links.js') +
  ';globalThis.api = { socialPlatforms, socialAccount, socialAccountsFor, socialSchools, randomSocialSchool, conferenceSocialAccounts };', context);
const { socialPlatforms, socialAccount, socialAccountsFor, socialSchools, randomSocialSchool, conferenceSocialAccounts } = context.api;
const url = (platform, input) => socialAccount(platform, input).url;

test('account links are tidied into one form per platform', () => {
  assert.equal(url('instagram', 'https://www.instagram.com/marlboro.athletics/'), 'https://www.instagram.com/marlboro.athletics/');
  assert.equal(url('instagram', ' instagram.com/Marlboro_AD?igsh=abc123 '), 'https://www.instagram.com/Marlboro_AD/');
  assert.equal(url('instagram', 'http://m.instagram.com/marlboro#top'), 'https://www.instagram.com/marlboro/');
  assert.equal(socialAccount('instagram', 'instagram.com/marlboro').handle, '@marlboro');
  assert.equal(url('facebook', 'https://m.facebook.com/MarlboroMustangs/'), 'https://www.facebook.com/MarlboroMustangs');
  assert.equal(url('facebook', 'https://www.facebook.com/profile.php?id=100064812345678&sk=about'), 'https://www.facebook.com/profile.php?id=100064812345678');
  assert.equal(url('facebook', 'https://www.facebook.com/people/Marlboro-Athletics/100064812345678/'), 'https://www.facebook.com/profile.php?id=100064812345678');
  assert.equal(socialAccount('facebook', 'facebook.com/MarlboroMustangs').handle, 'MarlboroMustangs');
  assert.equal(url('x', 'https://twitter.com/MarlboroAD'), 'https://x.com/MarlboroAD');
  assert.equal(url('x', 'https://x.com/MarlboroAD?s=20'), 'https://x.com/MarlboroAD');
  assert.equal(socialAccount('x', 'mobile.twitter.com/MarlboroAD').handle, '@MarlboroAD');
});

test('links to other sites, posts and odd addresses are refused with a plain sentence', () => {
  const refused = [
    ['instagram', ''], ['instagram', 'marlboro'], ['instagram', 'https://example.org/marlboro'],
    ['instagram', 'https://www.instagram.com.example.org/marlboro'], ['instagram', 'https://example.org/?https://www.instagram.com/marlboro'],
    ['instagram', 'https://user:pass@www.instagram.com/marlboro'], ['instagram', 'https://www.instagram.com:8443/marlboro'],
    ['instagram', 'javascript:alert(1)'], ['instagram', 'ftp://www.instagram.com/marlboro'], ['instagram', 'https://www.instagram.com/'],
    ['instagram', 'https://www.instagram.com/explore/'], ['instagram', 'https://www.instagram.com/marlboro/reels/'],
    ['instagram', 'https://www.instagram.com/mar lboro'], ['instagram', 'https://www.instagram.com/' + 'a'.repeat(31)],
    ['instagram', 'https://www.facebook.com/marlboro'], ['facebook', 'https://www.instagram.com/marlboro'],
    ['facebook', 'https://www.facebook.com/profile.php?id=abc'], ['facebook', 'https://www.facebook.com/pages/Marlboro/123456'],
    ['x', 'https://x.com/home'], ['x', 'https://x.com/this_name_is_too_long'], ['x', 'https://x.com/marlboro.ad'],
    ['tiktok', 'https://www.tiktok.com/@marlboro'], ['__proto__', 'https://x.com/marlboro'],
  ];
  for (const [platform, input] of refused) {
    const result = socialAccount(platform, input);
    assert.equal(result.url, undefined, platform + ' ' + input);
    assert.match(result.problem, /\.$/, platform + ' ' + input);
  }
  for (const [platform, input] of [['instagram', 'https://www.instagram.com/p/DAbc123/'], ['instagram', 'https://www.instagram.com/reel/DAbc123/'],
    ['x', 'https://x.com/MarlboroAD/status/1234567890'], ['facebook', 'https://www.facebook.com/watch/?v=123']]) {
    assert.match(socialAccount(platform, input).problem, /goes to a post/, input);
  }
});

test('the database accepts exactly the form the link check writes', () => {
  const sql = read('supabase/migrations/20261115150220_school_social_accounts.sql');
  const patterns = Object.fromEntries([...sql.matchAll(/platform = '(\w+)' and url ~ '([^']+)'/g)].map(match => [match[1], new RegExp(match[2])]));
  assert.deepEqual(Object.keys(patterns).sort(), Object.keys(socialPlatforms).sort());
  const good = { instagram: ['instagram.com/marlboro.athletics', 'https://www.instagram.com/a/'],
    facebook: ['facebook.com/MarlboroMustangs/', 'facebook.com/profile.php?id=100064812345678', 'facebook.com/people/M-A/100064812345678'],
    x: ['twitter.com/MarlboroAD', 'x.com/a_1'] };
  for (const [platform, inputs] of Object.entries(good)) for (const input of inputs) assert.match(url(platform, input), patterns[platform]);
  for (const bad of ['http://www.instagram.com/marlboro/', 'https://www.instagram.com/marlboro', 'https://www.instagram.com/p/DAbc/x/',
    'https://www.instagram.com.example.org/marlboro/', 'https://example.org/https://www.instagram.com/marlboro/', 'javascript:alert(1)']) {
    assert.doesNotMatch(bad, patterns.instagram);
  }
  assert.doesNotMatch('https://x.com/MarlboroAD/status/1', patterns.x);
  assert.doesNotMatch('https://www.facebook.com/a/b', patterns.facebook);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /grant update \(url\) on public\.school_social_accounts/);
});

const rows = [
  { school_id: 'marlboro', platform: 'x', url: 'https://x.com/MarlboroAD' },
  { school_id: 'marlboro', platform: 'instagram', url: 'https://www.instagram.com/marlboro/' },
  { school_id: 'colts-neck', platform: 'facebook', url: 'https://www.facebook.com/ColtsNeck' },
  { school_id: 'shore-regional', platform: 'instagram', url: 'https://www.instagram.com/shoreregional/' },
  { school_id: 'shore-regional', platform: 'x', url: 'https://example.org/not-x' },
  { school_id: 'closed-school', platform: 'instagram', url: 'https://www.instagram.com/closed/' },
];
const directory = { marlboro: { name: 'Marlboro' }, 'colts-neck': { name: 'Colts Neck' }, 'shore-regional': { name: 'Shore Regional' }, holmdel: { name: 'Holmdel' } };

test('each school gets its own accounts, Instagram first, and a bad saved link is left out', () => {
  assert.equal(socialAccountsFor(rows, 'marlboro').map(account => account.platform).join(), 'instagram,x');
  assert.equal(socialAccountsFor(rows, 'shore-regional').map(account => account.label + ' ' + account.handle).join(), 'Instagram @shoreregional');
  assert.equal(socialAccountsFor(rows, 'holmdel').length, 0);
});

test('several team accounts on one platform appear together with their names', () => {
  const rows = [
    { school_id: 'marlboro', platform: 'x', account_name: 'Football', url: 'https://x.com/mhsmustangsfb' },
    { school_id: 'marlboro', platform: 'x', account_name: 'Boys soccer', url: 'https://x.com/MarlboroSoccer2' },
    { school_id: 'colts-neck', platform: 'x', account_name: 'Football', url: 'https://x.com/ColtsNeck' },
  ];
  assert.deepEqual(socialAccountsFor(rows, 'marlboro').map(account => [account.name, account.handle]),
    [['Boys soccer', '@MarlboroSoccer2'], ['Football', '@mhsmustangsfb']]);
});

test('the home page chooses among schools with accounts and can show another', () => {
  const schools = socialSchools(rows, directory);
  assert.equal(schools.map(school => school.name).join(), 'Colts Neck,Marlboro,Shore Regional');
  assert.equal(randomSocialSchool(schools, () => 0).slug, 'colts-neck');
  assert.equal(randomSocialSchool(schools, () => 0.9).slug, 'shore-regional');
  assert.notEqual(randomSocialSchool(schools, () => 0, 'colts-neck').slug, 'colts-neck');
  assert.equal(randomSocialSchool(socialSchools([rows[2]], directory)).slug, 'colts-neck');
  assert.equal(randomSocialSchool([]), null);
});

test('conference accounts mix schools, interleave their teams, and keep every valid account', () => {
  const entries = [
    { school_id: 'marlboro', platform: 'instagram', account_name: 'Football', url: 'https://instagram.com/marlborofb' },
    { school_id: 'marlboro', platform: 'instagram', account_name: 'Soccer', url: 'https://instagram.com/marlborosoccer' },
    { school_id: 'shore-regional', platform: 'instagram', url: 'https://instagram.com/shoreregional' },
    { school_id: 'colts-neck', platform: 'instagram', url: 'https://instagram.com/coltsneck' },
    { school_id: 'colts-neck', platform: 'x', url: 'https://x.com/coltsneck' },
    { school_id: 'closed-school', platform: 'instagram', url: 'https://instagram.com/closed' },
  ];
  const schools = socialSchools(entries, directory);
  const first = conferenceSocialAccounts(schools, () => 0);
  const second = conferenceSocialAccounts(schools, () => 0.99);
  const instagram = first.filter(account => account.platform === 'instagram');
  assert.equal(first.length, 5);
  assert.equal(new Set(instagram.slice(0, 3).map(account => account.schoolName)).size, 3);
  assert.notEqual(first[0].schoolName, second[0].schoolName);
  assert.equal(first[4].schoolName, 'Colts Neck');
  assert.equal(schools.find(school => school.slug === 'marlboro').accounts[0].schoolName, undefined);
  const onlyMarlboro = schools.filter(school => school.slug === 'marlboro');
  assert.notEqual(conferenceSocialAccounts(onlyMarlboro, () => 0)[0].handle,
    conferenceSocialAccounts(onlyMarlboro, () => 0.99)[0].handle);
});

test('social account loading reads every page and does not return a partial result on failure', async () => {
  const requests = [];
  let fail = false;
  const errors = [];
  const page = vm.createContext({ document: { getElementById: () => null }, AbortSignal,
    shoreSupabase: { url: 'https://example.test', publishableKey: 'public' },
    console: { error: (...args) => errors.push(args) },
    fetch: async url => {
      requests.push(url);
      const offset = Number(new URL(url).searchParams.get('offset'));
      if (fail && offset) return { ok: false, status: 503 };
      return { ok: true, json: async () => [0, 1, 2].slice(offset, offset + 2).map(id => ({ id })) };
    },
  });
  vm.runInContext(read('js/social.js') + ';globalThis.load = loadSocialRows;', page);
  const result = await page.load();
  assert.equal(result.length, 3);
  assert.deepEqual(requests.map(url => new URL(url).searchParams.get('offset')), ['0', '2', '3']);
  assert.ok(requests.every(url => new URL(url).searchParams.get('order') === 'id.asc'));
  fail = true;
  assert.equal((await page.load('marlboro')).length, 0);
  assert.equal(errors.length, 1);
});

test('social account loading stops once the reply says every account is here', async () => {
  const ask = async (perPage, contentRange) => {
    const requests = [];
    const page = vm.createContext({ document: { getElementById: () => null }, AbortSignal, console,
      shoreSupabase: { url: 'https://example.test', publishableKey: 'public' },
      fetch: async (url, options) => {
        assert.equal(options.headers.Prefer, 'count=exact');
        const offset = Number(new URL(url).searchParams.get('offset'));
        requests.push(offset);
        return { ok: true, headers: new Headers({ 'Content-Range': contentRange(offset) }),
          json: async () => [0, 1, 2].slice(offset, offset + perPage).map(id => ({ id })) };
      } });
    vm.runInContext(read('js/social.js') + ';globalThis.load = loadSocialRows;', page);
    return { count: (await page.load('marlboro')).length, requests };
  };
  assert.deepEqual(await ask(500, () => '0-2/3'), { count: 3, requests: [0] }, 'one request when they all fit');
  assert.deepEqual(await ask(2, offset => offset ? '2-2/3' : '0-1/3'), { count: 3, requests: [0, 2] }, 'a smaller server page is followed');
  assert.deepEqual(await ask(500, () => '0-2/*'), { count: 3, requests: [0, 3] }, 'no total: ask until empty, as before');
});

test('the social sections sit directly beneath the upcoming games and load no platform script up front', () => {
  for (const page of ['school.html', 'index.html']) {
    const html = read(page);
    // The school page shows social media in School info, between the address and Next games, with no tab of its
    // own; Home puts it right under the upcoming games.
    if (page === 'school.html') {
      assert.match(html, /<section id="school-info"[^>]*><\/section>\s*<!--[^>]*-->\s*<section id="social"[^>]*\shidden>[\s\S]*?<\/section>\s*<section class="school-upcoming"/, page);
      assert.doesNotMatch(html, /data-tab="social"|data-panel="social"/, page);
    }
    else assert.match(html, /id="upcoming">(?:<li[^>]*>[^<]*<\/li>)?<\/ul>\s*<\/section>\s*<!--[^>]*-->\s*<section id="social"[^>]*\shidden>/, page);
    assert.ok(html.indexOf('js/social-links.js') < html.indexOf('js/social.js'), page);
    assert.doesNotMatch(html, /instagram\.com|facebook\.net|platform\.twitter\.com/, page);
  }
  assert.match(read('index.html'), /<h2 id="social-title">Around the Shore<\/h2>/);
  assert.match(read('index.html'), /id="social-next"/);
  assert.match(read('index.html'), /id="social-more"/);
  assert.ok(read('school.html').indexOf('js/school.js') < read('school.html').indexOf('js/social.js'));
});

// ----- Staff tab -----
class Element {
  constructor(tag = 'div') { this.tag = tag; this.children = []; this.hidden = false; this.value = ''; this.textContent = ''; this.attributes = {}; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  focus() { this.focused = true; }
  querySelector() { return this.submit; }
  find(check) { return this.children.flatMap(child => child instanceof Element ? [child, ...child.find(() => true)] : []).filter(check); }
}

async function mountPublicHome(saved) {
  class PublicElement extends Element {
    constructor(tag) {
      super(tag);
      this.events = {};
      this.classList = { add() {}, toggle() {} };
    }
    getAttribute(name) { return this.attributes[name]; }
    addEventListener(name, callback) { this.events[name] = callback; }
    removeEventListener(name) { delete this.events[name]; }
  }
  const elements = Object.fromEntries(['social', 'social-accounts', 'social-school', 'social-links',
    'social-instagram-controls', 'social-school-link', 'social-more', 'social-next']
    .map(id => [id, new PublicElement()]));
  const document = { createElement: tag => new PublicElement(tag), getElementById: id => elements[id] || null };
  const media = { matches: false, addEventListener() {}, removeEventListener() {} };
  class IntersectionObserver { observe() {} disconnect() {} }
  const page = vm.createContext({ document, window: { matchMedia: () => media, IntersectionObserver },
    IntersectionObserver, URL, AbortSignal,
    shoreSupabase: { url: 'https://example.test', publishableKey: 'public' }, shoreSchools: directory,
    fetch: async url => ({ ok: true, json: async () => Number(new URL(url).searchParams.get('offset')) ? [] : saved }),
    Option: class { constructor(text, value) { this.text = text; this.value = value; } },
    setInterval: () => 1, clearInterval() {},
  });
  vm.runInContext(read('js/social-links.js') + read('js/social.js'), page);
  await new Promise(resolve => setImmediate(resolve));
  return elements;
}

test('all schools shows only Instagram while individual schools keep their X and Facebook links in the team card', async () => {
  const elements = await mountPublicHome([
    { school_id: 'marlboro', platform: 'x', url: 'https://x.com/marlboroad' },
    { school_id: 'marlboro', platform: 'facebook', url: 'https://facebook.com/marlboro' },
    { school_id: 'colts-neck', platform: 'x', url: 'https://x.com/coltsneck' },
    { school_id: 'marlboro', platform: 'instagram', url: 'https://instagram.com/marlboro' },
    { school_id: 'marlboro', platform: 'instagram', url: 'https://instagram.com/marlborofb' },
    { school_id: 'colts-neck', platform: 'instagram', url: 'https://instagram.com/coltsneck' },
    { school_id: 'shore-regional', platform: 'instagram', url: 'https://instagram.com/shoreregional' },
    { school_id: 'closed-school', platform: 'instagram', url: 'https://instagram.com/closed' },
  ]);
  assert.equal(elements.social.hidden, false);
  assert.equal(elements['social-school'].value, '');
  assert.equal(elements['social-school'].children[0].text, 'All Conference Schools');
  assert.equal(elements['social-school-link'].textContent, 'All Conference Schools');
  assert.equal(elements['social-more'].href, 'schools.html');
  assert.equal(elements['social-links'].children.length, 0);
  assert.equal(elements['social-accounts'].children.length, 4);
  assert.ok(elements['social-accounts'].children.every(frame => /^(Marlboro|Colts Neck|Shore Regional) · School athletics$/.test(frame.children[0].children[0].textContent)));
  elements['social-school'].value = 'marlboro';
  elements['social-school'].onchange();
  assert.equal(elements['social-school-link'].textContent, 'Marlboro');
  assert.equal(elements['social-more'].href, 'school.html?school=marlboro#social');
  // One team (no name saved means School athletics): two Instagram previews, with Facebook and X under the first.
  assert.equal(elements['social-links'].children.length, 0);
  const [first, second] = elements['social-accounts'].children;
  assert.equal(elements['social-accounts'].children.length, 2);
  assert.equal(first.children[0].children[0].textContent, 'School athletics');
  const rows = first.children[2].children.map(item => item.children[0].children.map(part => part.textContent).join(' '));
  assert.match(rows[0], /^Facebook marlboro /);
  assert.match(rows[1], /^X @marlboroad /);
  assert.equal(second.children.length, 2, 'the other accounts show once');
  elements['social-school'].value = '';
  elements['social-school'].onchange();
  assert.equal(elements['social-links'].children.length, 0);
  assert.equal(elements['social-accounts'].children.length, 4);
  elements['social-next'].onclick();
  assert.notEqual(elements['social-school'].value, '');
});

test('all schools explains when there are no Instagram accounts but still offers other school links', async () => {
  const elements = await mountPublicHome([{ school_id: 'marlboro', platform: 'x', url: 'https://x.com/marlboroad' }]);
  assert.equal(elements.social.hidden, false);
  assert.match(elements['social-links'].children[0].textContent, /No Instagram accounts yet/);
  assert.equal(elements['social-accounts'].children.length, 0);
  elements['social-school'].value = 'marlboro';
  elements['social-school'].onchange();
  const [card] = elements['social-links'].children;
  assert.equal(card.children[0].children[0].textContent, 'School athletics');
  assert.match(card.children[1].children[0].children[0].children.map(part => part.textContent).join(' '), /^X @marlboroad /);
});

test('public accounts wait for Instagram embeds, move smoothly, and reset when schools change', async () => {
  class PublicElement extends Element {
    constructor(tag) {
      super(tag);
      this.className = '';
      this.events = {};
      this.dataset = {};
      this.styles = {};
      this.style = { setProperty: (name, value) => { this.styles[name] = value; } };
      this.classList = {
        add: name => this.classList.toggle(name, true),
        toggle: (name, enabled) => {
          const names = new Set(this.className.split(' ').filter(Boolean));
          if (enabled) names.add(name); else names.delete(name);
          this.className = [...names].join(' ');
        },
        contains: name => this.className.split(' ').includes(name),
      };
    }
    getAttribute(name) { return this.attributes[name]; }
    addEventListener(name, callback) { this.events[name] = callback; }
    removeEventListener(name) { delete this.events[name]; }
    contains(target) { return this === target || this.children.includes(target); }
    scrollTo(options) { this.scrollLeft = options.left; this.lastScroll = options; }
    querySelector(selector) { return selector === 'iframe.instagram-media-rendered' ? this.embed : null; }
    remove() { this.removed = true; }
  }
  const elements = {
    'social-links': new PublicElement(),
    'social-instagram-controls': new PublicElement(),
  };
  let script;
  const document = { createElement: tag => new PublicElement(tag), getElementById: id => elements[id] || null,
    head: { append(element) { script = element; } } };
  let near;
  class IntersectionObserver {
    constructor(callback) { this.callback = callback; near = this; }
    observe(target) { this.target = target; }
    disconnect() { this.disconnected = true; }
  }
  const watchers = [];
  class MutationObserver {
    constructor(callback) { this.callback = callback; watchers.push(this); }
    observe(target) { this.target = target; }
    disconnect() { this.disconnected = true; }
  }
  let reduced = false;
  const mediaQueries = [];
  const matchMedia = () => {
    const media = { matches: reduced, events: {}, addEventListener(name, fn) { this.events[name] = fn; },
      removeEventListener(name) { delete this.events[name]; } };
    mediaQueries.push(media);
    return media;
  };
  const timers = new Map();
  let timerId = 0;
  const setInterval = (fn, delay) => { assert.equal(delay, 5000); timers.set(++timerId, fn); return timerId; };
  const clearInterval = id => timers.delete(id);
  const timeouts = new Map();
  const setTimeout = fn => { timeouts.set(++timerId, fn); return timerId; };
  const clearTimeout = id => timeouts.delete(id);
  let processes = 0;
  const publicPage = vm.createContext({ document, shoreSchools: { marlboro: { name: 'Marlboro', color: '#1f3a6b' } },
    window: { IntersectionObserver, matchMedia,
    instgrm: { Embeds: { process() { processes++; } } } },
    IntersectionObserver, MutationObserver, setInterval, clearInterval, setTimeout, clearTimeout });
  vm.runInContext(read('js/social.js') + ';globalThis.render = renderSocialAccounts;', publicPage);
  const host = new PublicElement();
  const accounts = (platform, count) => Array.from({ length: count }, (_, i) => ({
    platform, label: platform === 'x' ? 'X' : platform === 'facebook' ? 'Facebook' : 'Instagram',
    name: 'Team ' + i, handle: '@team' + i, url: 'https://example.com/team' + i,
  }));
  const instagramAccounts = accounts('instagram', 4);
  Object.assign(instagramAccounts[0], { schoolName: 'Marlboro', school: 'marlboro' });
  publicPage.render(host, [...instagramAccounts, ...accounts('facebook', 4), ...accounts('x', 3)]);
  assert.equal(host.children.length, 4);
  assert.equal(host.children[0].children[0].children[0].textContent, 'Marlboro · Team 0');
  assert.equal(host.children[0].styles['--embed-color'], '#1f3a6b', 'the placeholder takes the school color');
  assert.equal(host.children[1].styles['--embed-color'], undefined, 'without a school it uses the page color');
  assert.equal(host.classList.contains('social-scroll'), true);
  assert.equal(host.attributes.tabindex, '0');
  assert.equal(elements['social-instagram-controls'].hidden, false);
  // Teams 1 to 3 keep their Facebook and X accounts in their preview card; Team 0's other accounts were saved without
  // the school, so they form a team card of their own after the previews.
  assert.equal(host.children[0].children.length, 2);
  assert.equal(host.children[1].children[2].children.length, 2);
  assert.equal(host.children[3].children[2].children.length, 1);
  assert.equal(elements['social-links'].children.length, 1);
  assert.equal(elements['social-links'].children[0].children[1].children.length, 2);
  assert.equal(timers.size, 1, 'only the Instagram previews slide');

  host.clientWidth = 300;
  host.scrollWidth = 600;
  host.scrollLeft = 0;
  host.children[0].offsetLeft = 0;
  host.children[1].offsetLeft = 100;
  const tickInstagram = [...timers.values()][0];
  tickInstagram();
  assert.equal(host.scrollLeft, 0, 'automatic movement waits until embeds finish loading');
  assert.equal(near.target, host, 'the whole strip loads when it approaches the viewport');
  const firstNear = near;
  near.callback([{ isIntersecting: true }]);
  assert.equal(watchers.length, 4);
  // Each card: the name bar, then a slot holding the school-color placeholder and Instagram's quote.
  assert.equal(host.children.every(frame => frame.children[1].className === 'social-embed-slot' && frame.children[1].children.length === 2), true);
  assert.equal(host.children[0].children[1].className, 'social-embed-slot');
  assert.equal(host.children[0].children[1].children[0].className, 'social-note social-embed-placeholder');
  script.onload();
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(processes, 1, 'Instagram processes all profiles together');
  for (const watcher of watchers.slice(0, 3)) {
    watcher.target.embed = new PublicElement('iframe');
    watcher.callback();
    watcher.target.embed.events.load();
  }
  assert.equal(watchers[0].target.embed.title, 'Instagram posts from Marlboro · @team0');
  tickInstagram();
  assert.equal(host.scrollLeft, 0, 'movement waits for every profile');
  watchers[3].target.embed = new PublicElement('iframe');
  watchers[3].callback();
  tickInstagram();
  assert.equal(host.scrollLeft, 0, 'movement also waits for the iframe content to load');
  watchers[3].target.embed.events.load();
  assert.equal(timeouts.size, 0);
  tickInstagram();
  assert.equal(host.scrollLeft, 100);
  host.scrollLeft = 300;
  tickInstagram();
  assert.equal(host.scrollLeft, 200, 'automatic movement reverses one card at the end');
  host.scrollLeft = 0;
  const [previous, button, next] = elements['social-instagram-controls'].children;
  assert.equal(previous.attributes['aria-label'], 'Previous Instagram accounts');
  assert.equal(next.attributes['aria-label'], 'Next Instagram accounts');
  next.events.click();
  assert.equal(host.scrollLeft, 100);
  assert.equal(button.textContent, 'Play');
  tickInstagram();
  assert.equal(host.scrollLeft, 100);
  previous.events.click();
  assert.equal(host.scrollLeft, 0);
  button.events.click();
  button.events.click();
  assert.match(button.textContent, /^Play/);
  tickInstagram();
  assert.equal(host.scrollLeft, 0);
  button.events.click();
  host.events.focusin();
  tickInstagram();
  assert.equal(host.scrollLeft, 0);
  host.events.focusout({ relatedTarget: null });
  host.events.pointerenter();
  tickInstagram();
  assert.equal(host.scrollLeft, 0);
  host.events.pointerleave();
  tickInstagram();
  assert.equal(host.scrollLeft, 100);
  mediaQueries[1].events.change({ matches: true });
  assert.match(button.textContent, /^Play/);

  host.scrollLeft = 100;
  reduced = true;
  publicPage.render(host, [...accounts('instagram', 3), ...accounts('x', 4)]);
  assert.equal(host.children.length, 3);
  assert.equal(host.classList.contains('social-scroll'), false);
  assert.equal(host.attributes.tabindex, undefined);
  assert.equal(host.scrollLeft, 0);
  assert.equal(elements['social-instagram-controls'].hidden, true);
  assert.equal(timers.size, 0, 'three previews stay still');
  assert.equal(firstNear.disconnected, true);
  assert.equal(host.children[0].children[2].children.length, 1, 'each X account joins its team card');
  assert.equal(elements['social-links'].children.length, 1, 'a team with no Instagram gets a card of its own');

  reduced = false;
  publicPage.render(host, accounts('instagram', 4));
  near.callback([{ isIntersecting: true }]);
  const recentWatchers = watchers.slice(-4);
  recentWatchers[0].target.embed = new PublicElement('iframe');
  recentWatchers[0].callback();
  for (const timeout of [...timeouts.values()]) timeout();
  assert.equal(host.children[0].children[1].children[0].hidden, true, 'a rendered iframe is kept if its load event was missed');
  assert.match(host.children[1].children[1].children[0].children[0], /didn’t load/);
  host.scrollLeft = 0;
  host.children[0].offsetLeft = 0;
  host.children[1].offsetLeft = 100;
  [...timers.values()][0]();
  assert.equal(host.scrollLeft, 100, 'a failed profile does not block the slider');
  publicPage.render(host, accounts('instagram', 4));
  near.callback([{ isIntersecting: true }]);
  assert.equal(timeouts.size, 4);
  publicPage.render(host, []);
  assert.equal(timeouts.size, 0, 'pending profile loads are cleaned up when changing schools');
});

function mountStaff({ saved = [], error = null, writeError = null } = {}) {
  const elements = new Map();
  const document = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); },
    createElement: tag => new Element(tag),
  };
  const calls = [];
  let table = saved.map(row => ({ ...row }));
  const form = document.getElementById('social-form');
  form.elements = Object.fromEntries(['account_name', 'platform', 'url'].map(name => [name, new Element('input')]));
  form.elements.platform.value = 'instagram';
  form.submit = new Element('button');
  form.reset = () => { form.elements.account_name.value = ''; form.elements.platform.value = 'instagram'; form.elements.url.value = ''; };
  const client = { from(name) {
    let action = 'select', values = null; const filters = {};
    const query = {
      select() { return query; }, insert(row) { action = 'insert'; values = row; return query; },
      update(row) { action = 'update'; values = row; return query; }, delete() { action = 'delete'; return query; },
      eq(field, value) { filters[field] = value; return query; },
      then(resolve) {
        const match = row => Object.entries(filters).every(([field, value]) => row[field] === value);
        calls.push({ name, action, values, filters });
        const failure = action === 'select' ? error : writeError;
        if (failure) return Promise.resolve({ data: null, error: failure }).then(resolve);
        if (action === 'insert') table.push({ id: 'new-' + table.length, ...values });
        if (action === 'update') table = table.map(row => match(row) ? { ...row, ...values } : row);
        const affected = table.filter(match);
        if (action === 'delete') table = table.filter(row => !match(row));
        return Promise.resolve({ data: affected, error: null }).then(resolve);
      },
    };
    return query;
  } };
  const staff = vm.createContext({ document, URL });
  vm.runInContext(read('js/social-links.js') + read('js/staff-social.js') + ';globalThis.start = startStaffSocial;', staff);
  const controller = staff.start(client, { currentSchool: () => ({ slug: 'marlboro', name: 'Marlboro' }) });
  const el = id => document.getElementById(id);
  const row = name => el('social-list').children.find(item => item.find(child => child.tag === 'input')[0]?.value === name);
  const input = (name, index = 0) => row(name).find(child => child.tag === 'input')[index];
  const press = (name, text) => row(name).find(child => child.tag === 'button' && child.textContent === text)[0];
  const settle = () => new Promise(resolve => setImmediate(resolve));
  return { controller, el, row, input, press, form, calls, settle, rows: () => table };
}
const writes = calls => calls.filter(call => call.action !== 'select');

test('the staff tab loads one school and refuses a bad link before anything is sent', async () => {
  const staff = mountStaff({ saved: [{ id: 'a', school_id: 'marlboro', platform: 'instagram', account_name: 'Boys soccer', url: 'https://www.instagram.com/marlboroboysvs/' },
    { id: 'b', school_id: 'colts-neck', platform: 'x', account_name: 'Football', url: 'https://x.com/ColtsNeck' }] });
  await staff.controller.load();
  assert.deepEqual(staff.calls[0].filters, { school_id: 'marlboro' });
  assert.equal(staff.el('social-list').children.length, 1);
  assert.equal(staff.input('Boys soccer', 1).value, 'https://www.instagram.com/marlboroboysvs/');
  assert.equal(staff.row('Football'), undefined, 'another school’s link is not shown');
  staff.form.elements.account_name.value = 'Football';
  staff.form.elements.platform.value = 'x';
  staff.form.elements.url.value = 'https://example.org/marlboro';
  await staff.form.onsubmit({ preventDefault() {} });
  assert.match(staff.el('social-status').textContent, /^Paste the link to the school’s X account/);
  assert.equal(staff.form.elements.url.attributes['aria-invalid'], 'true');
  assert.equal(writes(staff.calls).length, 0);
});

test('an AD can add two X accounts, change one and remove the other for their school', async () => {
  const staff = mountStaff();
  await staff.controller.load();
  for (const [name, url] of [['Football', 'https://x.com/mhsmustangsfb'], ['Boys soccer', 'https://x.com/MarlboroSoccer2']]) {
    staff.form.elements.account_name.value = name;
    staff.form.elements.platform.value = 'x';
    staff.form.elements.url.value = url;
    await staff.form.onsubmit({ preventDefault() {} });
  }
  assert.equal(staff.rows().length, 2);
  assert.deepEqual({ ...writes(staff.calls)[0].values }, { school_id: 'marlboro', account_name: 'Football', platform: 'x', url: 'https://x.com/mhsmustangsfb' });
  staff.input('Boys soccer', 1).value = 'https://x.com/MarlboroSoccer2';
  await staff.press('Boys soccer', 'Save changes').onclick();
  const change = writes(staff.calls)[2];
  assert.equal(change.action, 'update');
  assert.deepEqual({ ...change.values }, { account_name: 'Boys soccer', url: 'https://x.com/MarlboroSoccer2' });
  assert.deepEqual(change.filters, { id: 'new-1', school_id: 'marlboro' });
  await staff.press('Football', 'Remove').onclick();
  assert.equal(writes(staff.calls)[3].action, 'delete');
  assert.deepEqual(writes(staff.calls)[3].filters, { id: 'new-0', school_id: 'marlboro' });
  assert.equal(staff.el('social-status').textContent, 'Football removed. It is off the public site.');
  assert.deepEqual(staff.rows().map(item => item.account_name), ['Boys soccer']);
});

test('the staff tab says so when the table is missing or the database refuses a save', async () => {
  const missing = mountStaff({ error: { code: 'PGRST205' } });
  await missing.controller.load();
  assert.match(missing.el('social-status').textContent, /latest test database migration/);
  assert.equal(missing.el('social-list').children.length, 0);
  // The database refuses the write, as it does for an AD reaching for another school.
  const refused = mountStaff({ writeError: { code: '42501' } });
  await refused.controller.load();
  refused.form.elements.account_name.value = 'Football';
  refused.form.elements.platform.value = 'x';
  refused.form.elements.url.value = 'https://x.com/MarlboroAD';
  await refused.form.onsubmit({ preventDefault() {} });
  assert.match(refused.el('social-status').textContent, /could not be added/);
  assert.equal(refused.rows().length, 0);
});

test('the space held for an Instagram preview is learned from a real one and remembered', () => {
  const root = { style: { values: {}, setProperty(name, value) { this.values[name] = value; } } };
  const saved = new Map([['shore-instagram-extra', '150']]);
  const localStorage = { getItem: key => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, value) };
  let watch;
  class ResizeObserver { constructor(callback) { watch = callback; } observe() {} disconnect() {} }
  const page = vm.createContext({ document: { documentElement: root, getElementById: () => null }, localStorage, ResizeObserver, setTimeout: () => 1 });
  vm.runInContext(read('js/social.js') + ';globalThis.learn = learnInstagramHeight;', page);
  assert.equal(root.style.values['--instagram-extra'], '150px', 'a remembered size is used straight away');
  const embed = { getBoundingClientRect: () => ({ width: 360, height: 488 }) };
  page.learn(embed);
  watch();
  assert.equal(root.style.values['--instagram-extra'], '128px');
  assert.equal(saved.get('shore-instagram-extra'), '128');
  page.learn({ getBoundingClientRect: () => ({ width: 360, height: 362 }) });
  watch();
  assert.equal(root.style.values['--instagram-extra'], '128px', 'a frame still settling is ignored');
});
