# Updating the Books page

The English catalogue lives in `books/index.html`. Each edition is a static article, so purchasing and reading a sample work even when scripting is disabled. The optional script at `assets/js/books.js` adds a shared Amazon store selector and a keyboard-accessible sample reader. The page does not store the reader's selection.

## Add an edition

1. An approved excerpt may be listed before the Kindle edition goes on sale. Label it “Sample only” and omit the buy link, marketplace list and JSON-LD `sameAs`. When the edition is live, open the published product page in each supported market. Confirm the title, contributor, language, Kindle format and ASIN. Add only verified public links and remove the sample-only label.
2. Put the approved front cover in `assets/books/` at 320 and 640 pixels wide, keeping the original proportions. Add only illustrations and text cleared for the sample. Never add the full book, upload package or retailer account screenshots.
3. Copy one `article.edition`. Assign a stable slug, unique heading ID and matching `aria-labelledby`. Update the cover and alt text, volume number, title, subtitle, description, accessible link labels, US link and alternate store links. Each `data-store` code must match its option. The seller handles regional prices, checkout and delivery.
4. Use one `section.story-leaf` for each short extract. Omit the entire sample disclosure if no extract is available. Adjust the collection introduction, metadata and JSON-LD list, including the same slug and correct list position. Keep the purchase URL in sync with the visible listing.
5. Extend `tests/browser/books.spec.js` with the new public identifier and market mapping. Check the page using `make dev`, then run `TARTEEL_BROWSER_CHANNEL=chromium make check-release`. Verify keyboard access, the no-script links and the smallest phone layout. Do not place test orders.

## Understand the counts

With measurement consent, `book_preview_open` counts an opened excerpt and `book_buy_click` counts a visit to an external Amazon listing. Only the public book slug and, for a store click, the marketplace code are passed with these events. Use the seller's reports for actual orders.
