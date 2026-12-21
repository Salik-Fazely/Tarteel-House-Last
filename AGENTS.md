# Tarteel House — Project Engineering Instructions

> Project-specific context, invariants, commands, and release rules for `Salik-Fazely/Tarteel-House-Last`. Complements the global autonomous engineering harness (`~/.gemini/AGENTS.md`) without duplicating it.
> **Public repository warning:** Never commit credentials, tokens, private workbook URLs/IDs, personal addresses beyond existing approved legal pages, parent/student PII, or private operational reports.

## 1. Business Mission & Decision Priorities

Tarteel House (`https://www.tarteelhouse.com/`) is an active, founder-led online Qur'an school offering live one-to-one lessons for children aged 5–16 (girls and boys) across Europe, the United States, and Canada, taught by a small team of vetted teachers (currently four female teachers) over Zoom or Google Meet in English, Arabic, Turkish, and Persian (Farsi & Dari).

Every engineering change should advance measurable business outcomes in priority order:
1. **Parental trust & child safeguarding** (clarity, honesty, calm editorial feel, zero hype or invented claims)
2. **Qualified trial lesson conversion** (mobile-first — ~80%+ of visitors and 100% of recent Search clicks are on mobile)
3. **Organic Search & AI-assistant discovery** (ChatGPT and Google Organic are primary acquisition channels; Turkish and Persian hubs drive major traffic)
4. **Reliability, privacy, and operational efficiency** (booking capture durability, low maintenance overhead)

## 2. Authoritative Project Sources (Read Before Changing Domain Rules)

- [docs/commercial-facts.md](docs/commercial-facts.md) — Single source of truth for prices, ages, lesson length, make-up rules, progress reviews, certificates, response timeframes, and safeguarding. Public pages and tests must never contradict it.
- [docs/brand-rules.md](docs/brand-rules.md) — Visual tokens, typography, tone, and motion rules.
- [docs/decisions.md](docs/decisions.md) — Established technical, booking, pricing, language, parent-guide, and structured-data decisions.
- [docs/project-brief.md](docs/project-brief.md) — Target audience and trust-first funnel.
- [apps-script/README.md](apps-script/README.md) — Booking backend protocol, Sheet schema (28 core booking columns + 5 additive CRM columns), abuse protection, parent confirmation email, notification recovery, and automated `clasp` CI deployment.
- [docs/release-procedure.md](docs/release-procedure.md) — CI gates, backend-first release order, read-only release verification, and rollback.
- [staff-ledger/README.md](staff-ledger/README.md) — Strictly isolated private staff workbook & container-bound Apps Script.
- [CONTRIBUTING.md](CONTRIBUTING.md) & [SECURITY.md](SECURITY.md) — Contribution boundaries, MIT code vs. reserved brand/content licensing, private vulnerability reporting.

## 3. Architecture & Technology Stack

- **Static Frontend (Zero-Framework, Zero-Build):** Hand-authored HTML, one global stylesheet (`assets/css/styles.css`), and vanilla browser JS (`assets/js/main.js`, `assets/js/consent.js`, `assets/js/analytics-events.js`, `assets/js/booking-form.js`) hosted on **Cloudflare Pages** directly from the repository root (`main`), with production HTTP security headers & strict CSP in `_headers` (no `'unsafe-inline'` in `script-src`). Legacy `CNAME` is not the hosting source of truth.
- **Public Page Inventory (54 synced pages):**
  - Core EN pages: `/`, `/how-it-works/`, `/teachers/`, `/pricing/`, `/about/`, `/faq/`, `/book-trial/`, `/success/` (`noindex`), `/404.html`, `/privacy-policy/`, `/terms/`.
  - Commercial/GEO EN pages: `/noorani-qaida-classes-for-kids/`, `/tajweed-classes-for-kids/`, `/quran-memorization-for-kids/`, `/ramadan-quran-classes-for-kids/`, `/online-quran-classes-for-kids-in-europe/`, `/online-quran-classes-for-kids-in-germany/`, `/online-quran-classes-for-kids-in-the-us/`, `/online-quran-classes-for-kids-in-the-uk/`, `/online-quran-classes-for-kids-in-the-netherlands/`, `/online-quran-classes-for-kids-in-sweden/`, `/online-quran-classes-for-kids-in-canada/`, `/online-quran-classes-for-kids-in-australia/`, `/online-quran-classes-vs-apps/`, `/female-quran-teacher-for-kids/`, `/quran-classes-in-farsi-and-dari/`, `/quran-classes-in-turkish/`.
  - Localized hubs: `/fa/`, `/fa/amoozesh-rokhani-quran-koodakan/`, `/fa/tajweed-koodakan/`, `/fa/hifz-quran-koodakan/`, `/fa/alman-va-oroupa/`, `/fa/ramadan/`, `/fa/book-trial/`, `/fa/success/` (`noindex`, RTL Persian `<html lang="fa" dir="rtl">`); `/tr/`, `/tr/cocuklar-icin-online-elifba/`, `/tr/cocuklar-icin-tecvid-ve-kuran-okuma/`, `/tr/cocuklar-icin-kisa-sure-ezberi/`, `/tr/almanya-online-kuran-dersi/`, `/tr/ramazan/`, `/tr/book-trial/`, `/tr/success/` (`noindex`, formal Turkish).
  - Parent guides: `/blog/` + 10 articles (`blog/*/index.html`).
  - Root `.html` shims + `_redirects` (20 permanent 301 rules preserving visitor query strings: `utm_*`, `gclid`, `oppref`).
  - AI/crawler discovery: `robots.txt`, `sitemap.xml` (50 indexable URLs), `llms.txt`, IndexNow key file (`1df41e3e34e1f17569b4bf324f5a2bb2.txt`).
- **Shared Chrome Sync:** Canonical header/footer fragments live in `partials/` (`header.html`, `footer.html`, `footer-no-prebooking-contact.html`, plus `-fa`, `-fa-sub`, `-fa-no-prebooking-contact`, `-tr`, `-tr-sub`, `-tr-no-prebooking-contact`). Always edit `partials/` and run `scripts/sync_shared_layout.py --write` — never hand-edit synced blocks across pages.
- **Booking Backend (`apps-script/*.gs` + `appsscript.json`):** 6 `.gs` files (`Code.gs`, `AbuseProtection.gs`, `NotificationRecovery.gs`, `ParentConfirmation.gs`, `CrmOperations.gs`, `LeadDigest.gs`) + `appsscript.json`, deployed automatically via `.github/workflows/deploy-apps-script.yml` (`@google/clasp`, live at Version 11 preserving the `/exec` URL) writing to a restricted Google Sheet (`Bookings` tab + additive `TeacherCapacity`, `PipelineSummary`, and `FollowUpQueue` tabs) and emailing `hello@tarteelhouse.com` + best-effort parent confirmation + daily PII-free internal BI digest (`08:00 Europe/Madrid`).
- **Private Staff Ledger (`staff-ledger/`):** Separate container-bound Google Sheets app (no public web endpoint, trigger, or booking import). Never merge with `apps-script/`.
- **Local QA & Verification Tooling:** Node.js 24 (`scripts/qa_server.js`, `staff-ledger/scripts/qa_server.js`, `tests/*_test.js`), Python 3.13 (`scripts/sync_shared_layout.py`, `scripts/verify_release.py`, `tests/*_test.py`), optional Playwright browser suite (`tests/browser/`). No linter or TypeScript build exists.
- **External Read-Only Analytics Client (Outside Repo):** If present locally outside Git (`../tarteel-analytics/tarteel_analytics.py` with `../tarteel-analytics/.venv`), use it for read-only GA4 (`G-ZVLW7QGYR1`) and Google Search Console (`sc-domain:tarteelhouse.com`) reporting. Never copy OAuth secrets or tokens into this repository.

## 4. Non-Negotiable Commercial, Content & Branding Rules

- **Approved commercial facts:** Ages 5–16 only (no adult classes); 40-minute free trial and 40-minute paid lessons; one package per child valid 1 year from purchase; **Starter** €120 (6 lessons, €20/lesson, no late-absence make-up), **Steady** €220 (12 lessons, ~€18.33/lesson, up to 4 make-ups, Most Popular), **Committed** €400 (25 lessons, €16/lesson, up to 4 make-ups); ≥24h notice or teacher/Tarteel House cancellation reschedules outside make-up allowance; bi-monthly 15-min parent review (or visual WhatsApp progress report if unavailable/declined); certificate requires ≥30 lessons + identifiable stage + teacher confirmation; families are *normally* contacted via WhatsApp within two days (never a guaranteed SLA); payment instructions/link shared via WhatsApp after trial (never name an unconfigured payment provider); preferred pre-booking route is WhatsApp `+34 614 494 311`.
- **Teacher & team honesty:** Small team of 4 teachers (Farkhonda Jami, Foruhar Rahmani, Fareshta Suroush, Sadiah Hamid) — spell names identically to `/teachers/`. Parents express preferences; Tarteel House matches personally. Never invent ratings, reviews, awards, or student counts.
- **Design restraint:** Preserve the calm, minimal editorial identity and existing CSS tokens (`--ink`, `--ivory`, `--paper`, `--forest`, `--bronze`, etc.), fonts (`Playfair Display`, `Inter`, `Amiri`, `Fraunces`, plus `Vazirmatn` on `/fa/`), Surah Al-Muzzammil 73:4 brand verse, and `prefers-reduced-motion` immediate visibility. Use `"Qur'an"` and `"Tarteel"` consistently. Do not introduce frontend frameworks or new design systems.
- **Localization rules:** Use formal Turkish (`siz`) and natural RTL Persian (`Vazirmatn`). Keep package names as Starter / Steady / Committed. Mark links to English-only pages with `hreflang="en"` and `(به انگلیسی)` / `(İngilizce)`. All three booking forms (`/book-trial/`, `/fa/book-trial/`, `/tr/book-trial/`) must submit identical canonical field names and enum values to Apps Script.
- **Licensing boundary:** Maintainer-authored code is MIT; brand assets (`assets/logo/`, `assets/Characters/`, `assets/blog/`), prose, testimonials, and legal copy remain reserved.

## 5. Critical User Journeys

1. **Trust-first discovery:** Visitor arrives via Google Organic, ChatGPT/AI search, or social on `/`, `/fa/`, `/tr/`, course pages, or `/blog/*` -> reviews teachers/pricing/process -> clicks trial CTA or WhatsApp.
2. **Trial booking (`/book-trial/`, `/fa/book-trial/`, `/tr/book-trial/`):** Shared controller (`assets/js/booking-form.js`) posts natively into hidden iframe (`trial-booking-response`) with CSPRNG UUIDv4 `submission_id` and per-attempt `response_token` -> Apps Script validates, computes SHA-256 fingerprint, reserves abuse budget, writes `Bookings` row, attempts founder + parent email, posts authenticated `postMessage` back -> browser stores receipt token and navigates to the localized success page (`/success/`, `/fa/success/`, or `/tr/success/`), where `analytics-events.js` strips `?booking=` and fires receipt-verified `trial_booking_confirmed` (with `page_language`) and `oaiq('measure', 'lead_created')` only if measurement consent was granted. On 30s timeout or error, form unlocks with entered values intact and displays localized status + WhatsApp fallback.
3. **Consent & measurement:** Localized consent banner (`assets/js/consent.js` in EN/FA/TR) offers equal-prominence Accept/Reject; neither GA4 nor OpenAI Pixel loads before explicit acceptance; footer `Cookie settings` allows withdrawing consent (clearing `_ga*` and `__oppref`) without losing an in-progress form.

## 6. Verified Commands

Run from the repository root (requires Node.js 24 and Python 3.13):

| Purpose | Command | Notes |
| --- | --- | --- |
| Local booking QA server | `make dev` | Loopback `http://127.0.0.1:8766/__qa/` (ports `8766`/`8767`), in-memory fakes. Use **only** `qa.parent@example.invalid` and fictional data. |
| Local staff-ledger QA | `make dev-ledger` | Loopback `http://127.0.0.1:8878/__ledger/`. |
| Sync shared header/footer | `python3 scripts/sync_shared_layout.py --write` | Follow with `--check`. |
| Standard test suite | `make check` | Runs `node --test tests/*_test.js` (286 tests), `python3 -m unittest discover -s tests -p '*_test.py'` (249 tests), layout sync check, `git diff --check`. |
| Install Playwright deps | `npm ci --prefix tests/browser` | Only needed once or after `tests/browser/package-lock.json` changes. |
| Browser regressions | `make check-browser` | Uses Chrome locally (`TARTEEL_BROWSER_CHANNEL=chromium` for pinned Chromium); starts QA servers on `8876`/`8877`/`8878` and blocks external requests. |
| Full local candidate gate | `TARTEEL_BROWSER_CHANNEL=chromium make check-release` | Runs `check` + `check-browser`. Does not publish or contact production. |
| Read-only deployed check | `make verify-release RELEASE_URL=https://www.tarteelhouse.com` | GET-only verification of sitemap pages, `/success/`, `/404.html`, 4 shared asset SHA-256 hashes, `/book-trial/` action, and 20 `_redirects` rules. Works on `https://*.pages.dev` previews too. |
| Read-only GA4 + GSC report | `../tarteel-analytics/.venv/bin/python ../tarteel-analytics/tarteel_analytics.py report --days 28` | External sibling script (also supports `check`, `inspect <url>`, and `weekly_ai_monitor.py`). |

**Sandbox note:** Loopback socket tests (6 tests in `qa_server_test.js` / `staff_ledger_qa_test.js`, 30 tests in `release_verification_test.py`, Playwright browser checks) and network commands (`gh`, `verify-release`, `tarteel_analytics.py`) require unsandboxed execution when the terminal sandbox blocks `127.0.0.1` or outbound access.

## 7. SEO & AI-Discovery Requirements

- Every indexable page requires: unique `<title>`, unique `<meta name="description">`, single `<h1>`, self-referencing `https://www.tarteelhouse.com/.../` canonical URL, complete Open Graph / Twitter metadata, and inclusion in `sitemap.xml` (no `<lastmod>`/`<priority>`/`<changefreq>` tags — enforced by `tests/technical_seo_test.py`).
- Every `hreflang` cluster (`en`/`fa`/`tr`/`x-default`) must be **strictly reciprocal** across all participating pages.
- Internal links must use trailing-slash canonical paths (no `.html` links).
- `_redirects` destinations must never contain query strings (so Cloudflare preserves visitor `utm_*`, `gclid`, and `oppref`).
- JSON-LD (`tests/structured_data_test.py`) must mirror visible page content and `docs/commercial-facts.md` only; never add `address`, `aggregateRating`, `review`, `award`, or `priceRange`.
- Keep `llms.txt` aligned with commercial facts, course URLs, language pages, and parent guides (`tests/course_pages_and_llms_test.py`).
- Parent guide publication dates equal first Git commit date; change `Updated` / `dateModified` only on substantive content changes (`tests/guide_bylines_test.py`).

## 8. Security & Child-Data Privacy Requirements

- Never submit real or test bookings to the live Apps Script endpoint or Cloudflare Pages previews (previews retain the production form `action`). Always test submissions on `make dev` with `qa.parent@example.invalid`.
- Never send parent/child names, emails, WhatsApp numbers, ages, cities, notes, or booking field values to GA4, OpenAI Pixel, error messages, or logs.
- Preserve `postMessage` authentication (`script.googleusercontent.com` origin regex + exact `submission_id` + fresh `response_token`), honeypot, `AbuseProtection.gs` budgets, `literalSheetValue_` formula guard, and fixed-copy `ParentConfirmation.gs`.
- Any change to tracked analytics events or browser storage **must** be reflected in `privacy-policy/index.html` and `tests/privacy_policy_alignment_test.py`.
- Keep `staff-ledger/` strictly isolated from the public booking project.

## 9. GitHub & Cloudflare Release Procedures

- **Branching & CI:** Work on a feature branch (e.g., `codex/<topic>`) and open a PR to `main`. Repository ruleset `Main CI gate` is active on `main`; both GitHub Actions jobs (`standard-checks` and `browser-checks`) must pass before merge. Never push directly to `main`.
- **Backend-first rule:** Apps Script (`apps-script/*.gs` + `appsscript.json`) deploys automatically via `.github/workflows/deploy-apps-script.yml` (pushing all 7 allowlisted files via locked `@google/clasp` and updating the existing `/exec` deployment in place on `main` pushes touching `apps-script/`; manual copy fallback is documented in `apps-script/README.md`). Any protocol/schema change must deploy and be verified **before** merging dependent frontend changes.
- **Cloudflare Pages deploy:** Merging to `main` automatically deploys static files to `https://www.tarteelhouse.com`. After merge, confirm the deployed revision matches `main` and run `make verify-release RELEASE_URL=https://www.tarteelhouse.com`.
- **Owner-only live checks:** Local tests and `verify-release` do **not** verify live Apps Script deployment version, Google Sheet permissions, recovery trigger status, inbox delivery (`hello@tarteelhouse.com`), or OpenAI Ads attribution. Always separate verified local/GET checks from owner-run live checks.
- **Rollback:** Follow `docs/release-procedure.md` — roll back Cloudflare production deployment (never previews) and coordinate Apps Script version + saved files + recovery trigger explicitly if backend-coupled. Never clear the `Bookings` sheet or reset abuse secrets without owner review.

## 10. Known Technical Constraints & Lessons Learned

- **Shared asset versioning (`tests/asset_versioning_test.py`):** All 54 synced HTML pages hardcode `?v=` query strings for `styles.css`, `consent.js`, `analytics-events.js`, and `main.js` (and the 3 booking forms hardcode `booking-form.js?v=`), and tests assert exact version constants and page count (`54`). Changing any shared asset requires bumping its version across all pages and updating `tests/asset_versioning_test.py` (and updating `PAGE_CONFIGS` / `sitemap.xml` / `technical_seo_test.py` whenever adding a page).
- **Strict CSP (`_headers` + `tests/security_headers_test.py`):** Zero inline executable `<script>` tags exist on any public HTML page (`script-src 'self' https://www.googletagmanager.com https://bzrcdn.openai.com`). Keep all behavioral JS in versioned files under `assets/js/` (and update `scripts/qa_server.js` if modifying `booking-form.js`'s response-origin regex).
- **Resolved legacy items (do not recreate):** Legacy PR #33 (`claude/booking-source-question`) is closed and fully superseded across EN/FA/TR booking forms; legacy GitHub Pages is disabled (`has_pages: false`, Cloudflare Pages is the sole production host).
- **Known repository hygiene constraints:** `assets/Characters/` (~30 MB) and uncompressed `assets/blog/*.png` originals are tracked alongside optimized WebP/OG variants (`tests/image_performance_test.py` asserts WebP size against `.png` originals, so do not delete `.png`s without updating tests); `docs/legal/*.md` are archived non-authoritative placeholders (edit `privacy-policy/index.html` and `terms/index.html` directly).
- **History lessons:** Always keep `form` sections immediately visible (`opacity: 1` without waiting for `IntersectionObserver`); verify mobile layout at `320px`, `390px`, `940px`, and `1280px` (`tests/browser/layout-overflow.spec.js`); keep `focus({ preventScroll: true })` on consent dismissal so booking forms do not jump to the footer.

## 11. Definition of Done

Before declaring any Tarteel House task complete:
1. Changes honor `docs/commercial-facts.md`, `docs/brand-rules.md`, and `docs/decisions.md` with zero invented service facts or PII.
2. Shared chrome changes were edited in `partials/` and synchronized via `python3 scripts/sync_shared_layout.py --write && python3 scripts/sync_shared_layout.py --check`.
3. Shared CSS/JS changes have consistent `?v=` cache-busting updates across all pages and `tests/asset_versioning_test.py`.
4. Privacy/tracking changes update `privacy-policy/index.html` and `tests/privacy_policy_alignment_test.py`.
5. Risk-calibrated verification ran and passed: `make check` for all code/content changes; `make check-browser` (and live browser inspection where applicable) for UI, booking, consent, layout, or redirect changes; `git diff --check` clean.
6. For authorized releases: PR created -> `standard-checks` & `browser-checks` green -> backend deployed first if changed -> PR merged -> `make verify-release RELEASE_URL=https://www.tarteelhouse.com` passed -> final handoff explicitly distinguishes verified checks from owner-only live checks.
