"""Regression checks protecting ChatGPT and AI-search discovery signals.

Verifies that core pages associated with ChatGPT referrals, crawler access
rules, query-preserving redirects, llms.txt, and the Germany/US regional
landing pages stay indexable, truthful, and aligned with commercial facts.
"""

import json
import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
BASE_URL = "https://www.tarteelhouse.com"

PROTECTED_AI_DISCOVERY_PAGES = {
    "/": "index.html",
    "/teachers/": "teachers/index.html",
    "/pricing/": "pricing/index.html",
    "/about/": "about/index.html",
    "/faq/": "faq/index.html",
    "/fa/": "fa/index.html",
    "/tr/": "tr/index.html",
    "/quran-classes-in-farsi-and-dari/": "quran-classes-in-farsi-and-dari/index.html",
    "/quran-classes-in-turkish/": "quran-classes-in-turkish/index.html",
    "/online-quran-classes-for-kids-in-australia/": "online-quran-classes-for-kids-in-australia/index.html",
    "/online-quran-classes-for-kids-in-canada/": "online-quran-classes-for-kids-in-canada/index.html",
    "/online-quran-classes-for-kids-in-europe/": "online-quran-classes-for-kids-in-europe/index.html",
    "/online-quran-classes-for-kids-in-germany/": "online-quran-classes-for-kids-in-germany/index.html",
    "/online-quran-classes-for-kids-in-the-uk/": "online-quran-classes-for-kids-in-the-uk/index.html",
    "/online-quran-classes-for-kids-in-the-us/": "online-quran-classes-for-kids-in-the-us/index.html",
    "/female-quran-teacher-for-kids/": "female-quran-teacher-for-kids/index.html",
}

REGIONAL_EXPANSION_PAGES = {
    "/online-quran-classes-for-kids-in-germany/": {
        "file": "online-quran-classes-for-kids-in-germany/index.html",
        "prefill_href": 'href="/book-trial/?country=Germany"',
        "required_phrases": (
            "cet/cest",
            "germany",
            "we do not currently teach in german",
            "barcelona, spain",
        ),
    },
    "/online-quran-classes-for-kids-in-the-us/": {
        "file": "online-quran-classes-for-kids-in-the-us/index.html",
        "prefill_href": 'href="/book-trial/?country=United%20States"',
        "required_phrases": (
            "united states",
            "eastern",
            "pacific",
            "barcelona, spain",
            "with no us walk-in center",
        ),
    },
    "/online-quran-classes-for-kids-in-the-uk/": {
        "file": "online-quran-classes-for-kids-in-the-uk/index.html",
        "prefill_href": 'href="/book-trial/?country=United%20Kingdom"',
        "required_phrases": (
            "united kingdom",
            "gmt/bst",
            "barcelona, spain",
        ),
    },
    "/online-quran-classes-for-kids-in-canada/": {
        "file": "online-quran-classes-for-kids-in-canada/index.html",
        "prefill_href": 'href="/book-trial/?country=Canada"',
        "required_phrases": (
            "canada",
            "eastern",
            "pacific",
            "barcelona, spain",
        ),
    },
    "/online-quran-classes-for-kids-in-australia/": {
        "file": "online-quran-classes-for-kids-in-australia/index.html",
        "prefill_href": 'href="/book-trial/?country=Australia"',
        "required_phrases": (
            "australia",
            "aedt",
            "awst",
            "barcelona, spain",
        ),
    },
}


def read(relative):
    return (ROOT / relative).read_text(encoding="utf-8")


class AiDiscoveryRegressionTests(unittest.TestCase):
    def test_01_robots_txt_keeps_openai_and_search_crawlers_allowed(self):
        robots = read("robots.txt")
        self.assertIn("User-agent: *", robots)
        self.assertIn("Allow: /", robots)
        self.assertIn(f"Sitemap: {BASE_URL}/sitemap.xml", robots)
        self.assertNotIn("Disallow: /", robots)
        for bot in ("OAI-SearchBot", "ChatGPT-User", "Googlebot", "Bingbot", "PerplexityBot"):
            self.assertNotRegex(
                robots,
                rf"(?is)User-agent:\s*{re.escape(bot)}\b[^#]*?Disallow:\s*/",
                f"{bot} must not be disallowed in robots.txt",
            )

    def test_02_winning_chatgpt_and_regional_pages_remain_indexable_and_listed(self):
        sitemap = read("sitemap.xml")
        llms = read("llms.txt")
        for path, relative in PROTECTED_AI_DISCOVERY_PAGES.items():
            html = read(relative)
            canonical = f"{BASE_URL}{path}"
            with self.subTest(page=path):
                self.assertIn(f"<loc>{canonical}</loc>", sitemap)
                self.assertIn(canonical, llms)
                self.assertIn(f'<link rel="canonical" href="{canonical}" />', html)
                self.assertNotRegex(html.lower(), r'<meta\s+name="robots"[^>]*noindex')
                self.assertRegex(html, r"<title>[^<]{10,}</title>")
                self.assertEqual(1, html.count("<h1"))

    def test_03_redirects_preserve_visitor_query_strings_for_ai_attribution(self):
        redirects = read("_redirects")
        for line in redirects.splitlines():
            stripped = line.strip()
            if not stripped or stripped.startswith("#"):
                continue
            parts = stripped.split()
            self.assertGreaterEqual(len(parts), 3, stripped)
            self.assertNotIn("?", parts[1], f"Redirect target must preserve UTM/referrer params: {stripped}")

    def test_04_germany_and_us_pages_are_truthful_localized_and_structured(self):
        footer = read("partials/footer.html")
        europe = read("online-quran-classes-for-kids-in-europe/index.html")
        for path, spec in REGIONAL_EXPANSION_PAGES.items():
            html = read(spec["file"])
            lower = html.lower()
            with self.subTest(page=path):
                self.assertIn(f'href="{path}"', footer)
                self.assertIn(f'href="{path}"', europe)
                self.assertIn('href="/book-trial/"', html)
                self.assertIn(spec["prefill_href"], html)
                for required in (
                    "40-minute",
                    "valid for one year",
                    "if a parent is unavailable or does not want a meeting",
                    "120",
                    "220",
                    "400",
                    *spec["required_phrases"],
                ):
                    self.assertIn(required, lower, required)
                self.assertRegex(lower, r"normally.{0,35}within two days")
                for forbidden in ("tarteel ai", "guarantee", "discount", "coupon", "5-star"):
                    self.assertNotIn(forbidden, lower, forbidden)

                blocks = re.findall(
                    r'<script type="application/ld\+json">(.*?)</script>', html, re.S
                )
                self.assertEqual(1, len(blocks))
                graph = json.loads(blocks[0]).get("@graph", [])
                types = {item.get("@type") for item in graph}
                self.assertTrue({"Course", "FAQPage", "BreadcrumbList"}.issubset(types))
                serialized = json.dumps(graph)
                for forbidden_key in ('"address"', '"aggregateRating"', '"review"', '"award"', '"priceRange"'):
                    self.assertNotIn(forbidden_key, serialized)

    def test_05_language_overview_pages_link_to_native_booking_forms(self):
        fa_overview = read("quran-classes-in-farsi-and-dari/index.html")
        self.assertIn('href="/fa/book-trial/"', fa_overview)
        self.assertNotIn("The booking form is in English and takes a few minutes.", fa_overview)

        tr_overview = read("quran-classes-in-turkish/index.html")
        self.assertIn('href="/tr/book-trial/"', tr_overview)
        self.assertNotIn("The booking form is in English and takes a few minutes.", tr_overview)

    def test_06_conversion_funnel_whatsapp_and_booking_ergonomics(self):
        # All three success pages promote WhatsApp as the primary CTA and stay truthful.
        for relative, home_href in (
            ("success/index.html", "/"),
            ("fa/success/index.html", "/fa/"),
            ("tr/success/index.html", "/tr/"),
        ):
            html = read(relative)
            with self.subTest(success_page=relative):
                self.assertRegex(
                    html,
                    r'<a href="https://wa\.me/34614494311\?text=[^"]+" class="btn btn--primary" target="_blank" rel="noopener noreferrer">',
                )
                self.assertIn(f'<a href="{home_href}" class="btn btn--ghost">', html)
                self.assertIn("/blog/free-online-quran-trial-lesson-parent-checklist/", html)

        # All three booking forms include mobile email ergonomics, dial-code assist, and inline validation slots.
        for relative in ("book-trial/index.html", "fa/book-trial/index.html", "tr/book-trial/index.html"):
            html = read(relative)
            with self.subTest(booking_page=relative):
                self.assertIn('autocapitalize="none" spellcheck="false"', html)
                self.assertIn('id="whatsapp-code-helper"', html)
                self.assertIn('id="whatsapp-error"', html)
                self.assertIn('id="preferred-days-error"', html)

        # Prefilled WhatsApp links across public HTML pages stay natural (no robotic "(from the ... page)" tags).
        for path in sorted(ROOT.rglob("*.html")):
            if "node_modules" in path.parts or "partials" in path.parts:
                continue
            html = path.read_text(encoding="utf-8")
            self.assertNotRegex(
                html,
                r"wa\.me/34614494311\?text=[^\"']*from%20the%20",
                f"Robotic page-suffix tag found in {path.relative_to(ROOT)}",
            )

    def test_07_localized_persian_and_turkish_course_and_diaspora_pages(self):
        sitemap = read("sitemap.xml")
        llms = read("llms.txt")
        specs = (
            {
                "path": "/fa/alman-va-oroupa/",
                "file": "fa/alman-va-oroupa/index.html",
                "lang": "fa",
                "booking": "/fa/book-trial/?country=Germany",
                "required": ("۴۰ دقیقه", "یک سال", "دو روز", "دو ماه", "۱۲۰", "۲۲۰", "۴۰۰"),
                "forbidden": ("tarteel ai", "guarantee", "تخفیف", "تضمین", "stripe", "paypal", "iban"),
            },
            {
                "path": "/fa/hifz-quran-koodakan/",
                "file": "fa/hifz-quran-koodakan/index.html",
                "lang": "fa",
                "booking": "/fa/book-trial/",
                "required": ("۴۰ دقیقه", "یک سال", "دو روز", "دو ماه", "۱۲۰", "۲۲۰", "۴۰۰"),
                "forbidden": ("tarteel ai", "guarantee", "تخفیف", "تضمین", "stripe", "paypal", "iban"),
            },
            {
                "path": "/fa/tajweed-koodakan/",
                "file": "fa/tajweed-koodakan/index.html",
                "lang": "fa",
                "booking": "/fa/book-trial/",
                "required": ("۴۰ دقیقه", "یک سال", "دو روز", "دو ماه", "۱۲۰", "۲۲۰", "۴۰۰"),
                "forbidden": ("tarteel ai", "guarantee", "تخفیف", "تضمین", "stripe", "paypal", "iban"),
            },
            {
                "path": "/tr/almanya-online-kuran-dersi/",
                "file": "tr/almanya-online-kuran-dersi/index.html",
                "lang": "tr",
                "booking": "/tr/book-trial/?country=Germany",
                "required": ("40", "bir yıl", "iki gün", "ayda bir", "120", "220", "400"),
                "forbidden": ("tarteel ai", "guarantee", "indirim", "kampanya", "garanti", "stripe", "paypal", "iban"),
            },
            {
                "path": "/tr/cocuklar-icin-kisa-sure-ezberi/",
                "file": "tr/cocuklar-icin-kisa-sure-ezberi/index.html",
                "lang": "tr",
                "booking": "/tr/book-trial/",
                "required": ("40", "bir yıl", "iki gün", "ayda bir", "120", "220", "400"),
                "forbidden": ("tarteel ai", "guarantee", "indirim", "kampanya", "garanti", "stripe", "paypal", "iban"),
            },
            {
                "path": "/tr/cocuklar-icin-tecvid-ve-kuran-okuma/",
                "file": "tr/cocuklar-icin-tecvid-ve-kuran-okuma/index.html",
                "lang": "tr",
                "booking": "/tr/book-trial/",
                "required": ("40", "bir yıl", "iki gün", "ayda bir", "120", "220", "400"),
                "forbidden": ("tarteel ai", "guarantee", "indirim", "kampanya", "garanti", "stripe", "paypal", "iban"),
            },
        )
        for spec in specs:
            html = read(spec["file"])
            lower = html.lower()
            canonical = f"{BASE_URL}{spec['path']}"
            with self.subTest(page=spec["path"]):
                self.assertIn(f"<loc>{canonical}</loc>", sitemap)
                self.assertIn(canonical, llms)
                self.assertIn(f'<link rel="canonical" href="{canonical}" />', html)
                self.assertIn(f'href="{spec["booking"]}"', html)
                if spec["lang"] == "fa":
                    self.assertIn('<html lang="fa" dir="rtl">', html)
                else:
                    self.assertIn('<html lang="tr">', html)
                for required in spec["required"]:
                    self.assertIn(required, lower, required)
                for forbidden in spec["forbidden"]:
                    self.assertNotIn(forbidden, lower, forbidden)
                blocks = re.findall(
                    r'<script type="application/ld\+json">(.*?)</script>', html, re.S
                )
                self.assertEqual(1, len(blocks))
                graph = json.loads(blocks[0]).get("@graph", [])
                types = {item.get("@type") for item in graph}
                self.assertTrue({"Course", "FAQPage", "BreadcrumbList"}.issubset(types))
                alts = dict(
                    re.findall(
                        r'<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"',
                        html,
                    )
                )
                self.assertEqual({"en", "fa", "tr", "x-default"}, set(alts))
                self.assertEqual(canonical, alts[spec["lang"]])


if __name__ == "__main__":
    unittest.main()
