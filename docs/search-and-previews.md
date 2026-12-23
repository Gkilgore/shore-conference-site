# Search results and link previews

What Google and link previews read about each page. None of it shows on the page itself.

## Where it lives

- **Pages with one address** (Home, Schools, Calendar, Tournaments, Divisions, Information, Subscribe): the title, description, main address and link preview are in that page's `<head>`. If you change a description, change `og:description` to match.
- **Shared templates** (`school.html`, `sport.html`, `document.html`, `archive.html`, `tournament.html`): the page's script sets the title, description and main address once it knows what it is showing, with the functions in `js/page-tags.js`. Never put a fixed main address (`rel="canonical"`) or an `og:title` in the HTML of these pages. It would tell Google that every school, or every sport, is the same page.
- **Left out of search** (`noindex`): staff pages, "not found" pages, and the `sample=1` and `preview=1` views. A page that only failed to load is never left out.
- **`sitemap.xml`**: the main pages, every school and every tournament.

A shared link to a school shows the conference logo and a general description, not the school's name, because previews do not run the page's script. Showing the school's name needs a small server script on Hostinger.

## After adding or removing a school, sport or tournament

Run `node tools/update-sitemap.mjs` and commit `sitemap.xml`. A test fails until you do. Tournaments the office adds in Website updates are not in the site's files, so they do not reach the sitemap; Google finds them through the site's links.

## Changing the site's address

1. Run `node tools/update-sitemap.mjs https://new-address/`. It changes the address in every page, in `js/page-tags.js` and in the sitemap, and the links in `404.html`.
2. Run the tests, then publish.
3. When the site has a domain of its own, add a `robots.txt` with these lines. (It does nothing at the github.io address, which is a folder on a shared host.)

   ```
   User-agent: *
   Allow: /
   Sitemap: https://new-address/sitemap.xml
   ```

4. Add the site to Google Search Console and submit `sitemap.xml`. Wait for the permanent address before doing this, so Google learns one address instead of two.
