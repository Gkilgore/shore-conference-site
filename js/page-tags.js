// Sets the search description of a page whose content depends on its address (a school, a sport, a document), next to
// the line that sets its title. Pages with one fixed address have their tags in their own HTML.

// Finds a tag in the page's head, or adds it.
function pageTag(selector, tag, attributes) {
  const element = document.head.querySelector(selector) ?? document.head.appendChild(document.createElement(tag));
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
}

// The sentence a search engine may show under the page's title.
function setPageDescription(text) {
  pageTag('meta[name="description"]', 'meta', { name: 'description', content: text });
}
