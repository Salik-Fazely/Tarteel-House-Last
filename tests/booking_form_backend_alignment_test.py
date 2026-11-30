import re
import unittest
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
BOOKING_FORMS = (
    ("book-trial/index.html", "How did you hear about us?", "(optional)"),
    ("fa/book-trial/index.html", "چگونه با ما آشنا شدید؟", "(اختیاری)"),
    ("tr/book-trial/index.html", "Bizi nereden duydunuz?", "(isteğe bağlı)"),
)
BACKEND = (ROOT / "apps-script/Code.gs").read_text(encoding="utf-8")
POLICY = (ROOT / "privacy-policy/index.html").read_text(encoding="utf-8")
DECISIONS = (ROOT / "docs/decisions.md").read_text(encoding="utf-8")


def backend_values(name, following):
    """Return the quoted values of one ALLOWED_VALUES list in Code.gs."""
    block = re.search(
        rf"\n  {name}:\s*\[(.*?)\]\s*{following}", BACKEND, re.DOTALL
    )
    if block is None:
        raise AssertionError(f"ALLOWED_VALUES.{name} not found in Code.gs")
    return re.findall(r"'([^']+)'", block.group(1))


class BookingFormBackendAlignmentTests(unittest.TestCase):
    """A value any localized form offers but the backend rejects loses a real booking."""

    def test_every_country_all_three_forms_offer_is_accepted_by_the_backend(self):
        expected = backend_values("country", r",\s*child_age:")
        for relative, _, _ in BOOKING_FORMS:
            form = (ROOT / relative).read_text(encoding="utf-8")
            with self.subTest(page=relative):
                select = re.search(
                    r'<select id="country" name="country".*?</select>', form, re.DOTALL
                )
                self.assertIsNotNone(select, "country select not found")
                options = re.findall(r'<option value="([^"]*)"', select.group())
                self.assertEqual("", options[0], "the placeholder option comes first")
                self.assertEqual(expected, options[1:])
                self.assertIn("Australia", options)
                self.assertEqual("Other", options[-1])

    def test_the_decision_record_lists_the_same_countries(self):
        listed = re.search(
            r"Country is a required dropdown shortlist:\n\s+(.*?)\.\n", DECISIONS
        )
        self.assertIsNotNone(listed, "country shortlist not found in decisions")
        self.assertEqual(
            backend_values("country", r",\s*child_age:"),
            [name.strip() for name in listed.group(1).split(",")],
        )

    def test_source_question_matches_backend_and_is_optional_across_all_three_forms(self):
        expected = backend_values("heard_about", r"\n\};")
        for relative, heading, note in BOOKING_FORMS:
            form = (ROOT / relative).read_text(encoding="utf-8")
            with self.subTest(page=relative):
                controls = re.findall(r'<input[^>]*name="heard_about"[^>]*>', form)
                self.assertEqual(6, len(controls))
                values = [
                    re.search(r'value="([^"]*)"', control).group(1)
                    for control in controls
                ]
                self.assertEqual(expected, values)
                for control in controls:
                    self.assertIn('type="radio"', control)
                    self.assertNotIn("required", control)
                ids = [
                    re.search(r'id="([^"]*)"', control).group(1)
                    for control in controls
                ]
                self.assertEqual(len(ids), len(set(ids)))
                for control_id in ids:
                    self.assertEqual(1, form.count(f'for="{control_id}"'), control_id)

                fieldset = re.search(
                    rf"<fieldset[^>]*>\s*<legend[^>]*>\s*{re.escape(heading)}"
                    r".*?</fieldset>",
                    form,
                    re.DOTALL,
                )
                self.assertIsNotNone(fieldset, "source question fieldset not found")
                self.assertIn(note, fieldset.group())
                self.assertNotIn("data-required", fieldset.group())

    def test_source_question_is_not_in_the_backend_required_or_fingerprint_fields(self):
        required = re.search(r"const REQUIRED_FIELDS = \[(.*?)\];", BACKEND, re.DOTALL)
        fingerprint = re.search(
            r"const BOOKING_DETAIL_FIELDS = \[(.*?)\];", BACKEND, re.DOTALL
        )
        self.assertNotIn("heard_about", required.group(1))
        self.assertNotIn("heard_about", fingerprint.group(1))
        self.assertIn("const OPTIONAL_DETAIL_FIELDS = ['heard_about'];", BACKEND)

    def test_privacy_policy_lists_the_optional_source_answer(self):
        text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", POLICY))
        self.assertIn("how you heard about us, if you choose to tell us", text)


if __name__ == "__main__":
    unittest.main()
