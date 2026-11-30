import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
HEADERS_FILE = ROOT / "_headers"


def parse_headers_file(path):
    rules = {}
    current_route = None
    for raw_line in path.read_text(encoding="utf-8").splitlines():
        line = raw_line.rstrip()
        if not line or line.lstrip().startswith("#"):
            continue
        if not raw_line[0].isspace():
            current_route = line.strip()
            rules[current_route] = {}
        else:
            if current_route is None or ":" not in line:
                raise AssertionError(f"Malformed _headers line: {raw_line!r}")
            name, value = line.split(":", 1)
            rules[current_route][name.strip()] = value.strip()
    return rules


def parse_csp(header_value):
    directives = {}
    for part in header_value.split(";"):
        part = part.strip()
        if not part:
            continue
        tokens = part.split()
        directives[tokens[0]] = tokens[1:]
    return directives


class SecurityHeadersTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        assert HEADERS_FILE.is_file(), "_headers file is missing"
        cls.rules = parse_headers_file(HEADERS_FILE)
        cls.global_headers = cls.rules["/*"]
        cls.csp = parse_csp(cls.global_headers["Content-Security-Policy"])

    def test_baseline_security_headers_are_present(self):
        self.assertEqual("max-age=31536000", self.global_headers.get("Strict-Transport-Security"))
        self.assertEqual("nosniff", self.global_headers.get("X-Content-Type-Options"))
        self.assertEqual("DENY", self.global_headers.get("X-Frame-Options"))
        self.assertEqual("strict-origin-when-cross-origin", self.global_headers.get("Referrer-Policy"))
        permissions = self.global_headers.get("Permissions-Policy", "")
        for feature in ("camera=()", "microphone=()", "geolocation=()", "payment=()", "usb=()"):
            self.assertIn(feature, permissions)

    def test_csp_permits_required_integrations_and_blocks_framing(self):
        self.assertEqual(["'self'"], self.csp.get("default-src"))
        self.assertEqual(["'none'"], self.csp.get("frame-ancestors"))
        self.assertEqual(["'none'"], self.csp.get("object-src"))
        self.assertEqual(["'self'"], self.csp.get("base-uri"))
        self.assertIn("upgrade-insecure-requests", self.csp)

        for origin in ("'self'", "https://www.googletagmanager.com", "https://bzrcdn.openai.com"):
            self.assertIn(origin, self.csp.get("script-src", []))

        for origin in (
            "'self'",
            "https://www.google-analytics.com",
            "https://*.google-analytics.com",
            "https://*.analytics.google.com",
            "https://www.googletagmanager.com",
            "https://bzr.openai.com",
            "https://bzrcdn.openai.com",
        ):
            self.assertIn(origin, self.csp.get("connect-src", []))

        for origin in ("'self'", "https://fonts.googleapis.com"):
            self.assertIn(origin, self.csp.get("style-src", []))
        for origin in ("'self'", "https://fonts.gstatic.com"):
            self.assertIn(origin, self.csp.get("font-src", []))

        for origin in ("'self'", "https://i.ytimg.com", "https://bzr.openai.com"):
            self.assertIn(origin, self.csp.get("img-src", []))

        for directive in ("frame-src", "form-action"):
            sources = self.csp.get(directive, [])
            for origin in (
                "'self'",
                "https://script.google.com",
                "https://script.googleusercontent.com",
                "https://*.googleusercontent.com",
            ):
                self.assertIn(origin, sources, directive)
        self.assertIn("https://www.youtube-nocookie.com", self.csp.get("frame-src", []))

    def test_csp_contains_no_invalid_partial_subdomain_wildcards(self):
        csp_raw = self.global_headers["Content-Security-Policy"]
        self.assertIsNone(re.search(r"\*-[a-z0-9]", csp_raw, re.I))

    def test_csp_script_src_disallows_unsafe_inline_and_public_pages_have_no_inline_scripts(self):
        self.assertNotIn("'unsafe-inline'", self.csp.get("script-src", []))
        for page in sorted(ROOT.rglob("*.html")):
            if "node_modules" in page.parts:
                continue
            source = page.read_text(encoding="utf-8")
            if "<!-- SHARED FOOTER:START -->" not in source:
                continue
            for tag, body in re.findall(r"<script([^>]*)>([\s\S]*?)</script>", source, re.I):
                if 'type="application/ld+json"' in tag.lower():
                    continue
                if "src=" in tag.lower():
                    self.assertEqual("", body.strip(), page.relative_to(ROOT))
                else:
                    self.fail(f"Unexpected inline executable script in {page.relative_to(ROOT)}")


if __name__ == "__main__":
    unittest.main()
