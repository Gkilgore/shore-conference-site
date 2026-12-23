// Sets what search engines read on a page whose content depends on its address (a school, a sport, a document): its
// description, its main address, and whether to leave it out. Each page's script calls these beside the line that sets
// its title. Pages with one fixed address have their tags in their own HTML.

// The site's public address, ending in a slash. To change it, run: node tools/update-sitemap.mjs https://new-address/
// (docs/search-and-previews.md), which also changes it in the pages and the sitemap.
const shoreSiteAddress = 'https://gkilgore.github.io/shore-conference-site/';

// Finds a tag in the page's head, or adds it.
function pageTag(selector, tag, attributes) {
  const element = document.head.querySelector(selector) ?? document.head.appendChild(document.createElement(tag));
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
}

// The sentence a search engine may show under the page's title.
function setPageDescription(text) {
  pageTag('meta[name="description"]', 'meta', { name: 'description', content: text });
}

// The one address search engines should list for what the page shows ("school.html?school=marlboro"), whatever else is
// in the address bar. Never put one in the HTML of school.html or sport.html: it would make every school one page.
function setPageAddress(address) {
  pageTag('link[rel="canonical"]', 'link', { rel: 'canonical', href: shoreSiteAddress + address });
}

// Keeps a page out of search: "not found" pages and made-up sample views. Never call it when something only failed to
// load, or a short outage could take real pages out of search.
function hidePageFromSearch() {
  pageTag('meta[name="robots"]', 'meta', { name: 'robots', content: 'noindex' });
  document.head.querySelector('link[rel="canonical"]')?.remove();
}
