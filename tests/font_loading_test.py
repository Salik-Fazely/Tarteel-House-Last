from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit
import re
import unittest


ROOT = Path(__file__).resolve().parents[1]

FONT_STYLESHEET = (
    "https://fonts.googleapis.com/css2?"
    "family=Playfair+Display:ital,wght@0,400;0,500;0,600;0,700;"
    "1,400;1,500;1,600&family=Inter:wght@400;500;600&"
    "family=Amiri:wght@400;700&"
    "family=Fraunces:ital,opsz,wght@1,9..144,400&display=swap"
)

CANONICAL_PAGES = (
    "index.html",
    "about/index.html",
    "blog/index.html",
    "blog/help-children-memorize-short-surahs/index.html",
    "blog/how-parents-can-track-their-childs-quran-progress/index.html",
    "blog/juz-amma-memorization-order-for-kids/index.html",
    "blog/online-quran-classes-for-kids-parents-look-for/index.html",
    "blog/one-to-one-quran-classes-vs-group-classes-for-children/index.html",
    "blog/ramadan-quran-plan-for-kids/index.html",
    "blog/what-age-should-a-child-start-learning-quran/index.html",
    "book-trial/index.html",
    "faq/index.html",
    "female-quran-teacher-for-kids/index.html",
    "how-it-works/index.html",
    "noorani-qaida-classes-for-kids/index.html",
    "online-quran-classes-for-kids-in-australia/index.html",
    "online-quran-classes-for-kids-in-canada/index.html",
    "online-quran-classes-for-kids-in-europe/index.html",
    "online-quran-classes-for-kids-in-germany/index.html",
    "online-quran-classes-for-kids-in-sweden/index.html",
    "online-quran-classes-for-kids-in-the-netherlands/index.html",
    "online-quran-classes-for-kids-in-the-uk/index.html",
    "online-quran-classes-for-kids-in-the-us/index.html",
    "pricing/index.html",
    "privacy-policy/index.html",
    "quran-memorization-for-kids/index.html",
    "ramadan-quran-classes-for-kids/index.html",
    "success/index.html",
    "tajweed-classes-for-kids/index.html",
    "teachers/index.html",
    "terms/index.html",
)


class LinkParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag == "link":
            self.links.append(dict(attrs))


def parse_links(relative_path):
    parser = LinkParser()
    parser.feed((ROOT / relative_path).read_text(encoding="utf-8"))
    return parser.links


class FontLoadingTest(unittest.TestCase):
    def test_local_stylesheet_does_not_import_google_fonts(self):
        stylesheet = (ROOT / "assets/css/styles.css").read_text(encoding="utf-8")
        self.assertIsNone(
            re.search(r"@import[^;]*fonts\.googleapis\.com[^;]*;", stylesheet)
        )

    def test_canonical_pages_load_the_exact_font_query_once_in_order(self):
        for relative_path in CANONICAL_PAGES:
            with self.subTest(page=relative_path):
                links = parse_links(relative_path)
                font_links = [
                    (index, link)
                    for index, link in enumerate(links)
                    if link.get("rel") == "stylesheet"
                    and link.get("href", "").startswith(
                        "https://fonts.googleapis.com/css2?"
                    )
                ]
                google_preconnects = [
                    index
                    for index, link in enumerate(links)
                    if link.get("rel") == "preconnect"
                    and link.get("href") == "https://fonts.googleapis.com"
                ]
                gstatic_preconnects = [
                    index
                    for index, link in enumerate(links)
                    if link.get("rel") == "preconnect"
                    and link.get("href") == "https://fonts.gstatic.com"
                    and "crossorigin" in link
                ]
                local_stylesheets = [
                    index
                    for index, link in enumerate(links)
                    if link.get("rel") == "stylesheet"
                    and urlsplit(link.get("href", "")).path == "/assets/css/styles.css"
                ]

                self.assertEqual(1, len(font_links))
                self.assertEqual(FONT_STYLESHEET, font_links[0][1]["href"])
                self.assertEqual(1, len(google_preconnects))
                self.assertEqual(1, len(gstatic_preconnects))
                self.assertEqual(1, len(local_stylesheets))
                self.assertLess(google_preconnects[0], font_links[0][0])
                self.assertLess(gstatic_preconnects[0], font_links[0][0])
                self.assertLess(font_links[0][0], local_stylesheets[0])

    def test_persian_pages_load_only_vazirmatn_and_amiri(self):
        expected = (
            "https://fonts.googleapis.com/css2?"
            "family=Amiri:wght@400;700&"
            "family=Vazirmatn:wght@400;500;600;700&display=swap"
        )
        fa_pages = sorted((ROOT / "fa").rglob("index.html"))
        self.assertEqual(8, len(fa_pages))
        for page in fa_pages:
            rel = str(page.relative_to(ROOT))
            with self.subTest(page=rel):
                links = parse_links(rel)
                font_links = [
                    link["href"]
                    for link in links
                    if link.get("rel") == "stylesheet"
                    and link.get("href", "").startswith("https://fonts.googleapis.com/css2?")
                ]
                self.assertEqual([expected], font_links)


if __name__ == "__main__":
    unittest.main()
