# Tarteel House — Growth Operations & Lead Management Guide

> Public-repository-safe operational playbook for `Salik-Fazely/Tarteel-House-Last`. Contains **zero customer PII, zero private workbook URLs/IDs, and zero private financial/student counts**.

## 1. Lightweight CRM Workflow (`Bookings` Tab)

The existing `Bookings` sheet remains the single source of truth for inbound trial requests without introducing paid CRM software or modifying live booking capture (`Code.gs`).

### Approved Pipeline Statuses (`status` column)

| Status | Meaning | Next Owner Action |
| :--- | :--- | :--- |
| `New Lead` | New inbound trial request awaiting first WhatsApp outreach *(legacy `New lead` and blank cells map here automatically in reporting)* | Send personalized WhatsApp greeting normally within two days (alert threshold: 36 hours). |
| `Contacted` | Initial WhatsApp message sent; confirming child's level and schedule | Follow up gently if no reply after 48–72 hours. |
| `Trial Scheduled` | Free 40-minute Zoom / Google Meet trial booked with an assigned teacher | Record `assigned_teacher` and `trial_date`; send meeting link ahead of session. |
| `Trial Completed` | 40-minute free trial finished; awaiting parent decision | Record `follow_up_date` (normally 24–48 hours later) and send calm WhatsApp check-in. |
| `Follow-up Required` | Parent requested time to decide, sibling coordination, or future start date (e.g. before Ramadan) | Re-contact on `follow_up_date`. |
| `Enrolled` | Parent confirmed and paid for a package (`Starter (6)`, `Steady (12)`, or `Committed (25)`) | Record `package_selected` and `enrolled_date`, then open the child's package in the **isolated Private Staff Ledger**. |
| `Lost` | Parent declined, became unreachable after follow-up, or requested an unsupported service (e.g. adult classes) | Log short non-sensitive reason in `internal_notes`. |
| `Test / Internal` | Owner/QA verification submissions, dummy tests, or duplicate records | Excluded automatically from genuine lead, language, and conversion reporting. |

### Four Additive CRM Columns (Appended Right of Column 28 on Approval)

1. `trial_date` (`YYYY-MM-DD`) — scheduled/completed date of the 40-minute free trial.
2. `package_selected` — dropdown: `Starter (6)`, `Steady (12)`, `Committed (25)`.
3. `enrolled_date` (`YYYY-MM-DD`) — date the first paid package was confirmed.
4. `lead_source_override` — optional normalized source for non-form leads (e.g. direct WhatsApp inquiries) supplementing form `heard_about`.

### Non-Destructive Migration Procedure (Owner-Approved Only)

1. Run `auditBookingsSheetMigration()` in the Apps Script editor (strictly read-only) to check for missing columns and any trailing duplicate header labels.
2. If duplicate trailing header labels exist on empty columns, confirm the columns contain no data and clear the duplicate header labels manually.
3. Run `setupCrmAndCapacitySheets()` once. It appends only missing CRM headers, applies non-destructive dropdown validation (`setAllowInvalid(true)` so legacy rows remain untouched), and creates the `TeacherCapacity` and `PipelineSummary` tabs.
4. Keep the **Private Staff Ledger** (`staff-ledger/`) strictly isolated in its own workbook for financial receipts, attendance journals, and make-up balances.

## 2. Teacher Capacity Management (`TeacherCapacity` Tab)

Track weekly availability for the four female teachers (`Farkhonda Jami`, `Foruhar Rahmani`, `Fareshta Suroush`, `Sadiah Hamid`) using one manual weekly update (takes ~2 minutes):

- `weekly_slot_capacity` — confirmed maximum weekly 40-minute lessons each teacher can teach (leave blank if unconfirmed; never estimate).
- `active_weekly_lessons` — current recurring weekly lessons assigned (read from the Private Staff Ledger).
- `remaining_weekly_slots` — formula `=IF(ISNUMBER(C2),MAX(0,C2-N(D2)),"")`.
- `accepting_trials` — dropdown (`Yes`, `Limited`, `Waitlist`, `Paused`).
- `open_trial_slots_this_week` — open slots available for 40-minute free trials this week.
- **Language Bottleneck Summary (Rows 8–12):** Automatically sums remaining weekly slots for English, Arabic, Turkish, and Persian and flags `BOTTLENECK` when any configured language has `<= 2` weekly slots remaining (or `UNCONFIRMED` if slot capacity has not been entered).

## 3. Privacy-Safe Daily Business Intelligence Digest (`LeadDigest.gs`)

- **Fail-closed default:** Controlled by Script Property `TH_DAILY_DIGEST_ENABLED` (default off). Sends **zero emails** until the owner explicitly sets `TH_DAILY_DIGEST_ENABLED = "true"` and runs `installDailyDigestTrigger()`.
- **Dry-run before activation:** Run `previewDailyBusinessDigest()` in the Apps Script editor to inspect the exact report in Execution Logs with zero mail sent.
- **Strict PII minimization:** Sent solely to `CONFIG.NOTIFICATION_EMAIL`; references rows by Sheet Row #, lead age (hours), normalized language, country, and child age band — never parent names, child names, emails, WhatsApp numbers, cities, or free-text notes.
- **Quota safety:** Skips digest delivery if `MailApp.getRemainingDailyQuota() < 15`, preserving daily quota for live parent booking alerts.
- **Rollback:** Set `TH_DAILY_DIGEST_ENABLED = "false"` and run `removeDailyDigestTrigger()` (leaves `retryFailedNotifications` untouched).

## 4. Repeatable AI Search Visibility Protocol

Run monthly in fresh logged-out sessions across **ChatGPT Search**, **Gemini**, and **Perplexity** using realistic parent queries in English, Persian, Turkish, and Arabic (both branded disambiguation and non-branded commercial intent). Record:

1. Whether Tarteel House is mentioned or cited (exact URL).
2. Whether Tarteel House is accurately described as a live 1-to-1 human school (not an automated mobile app).
3. Which competing schools or directories earn citations when Tarteel House does not.
4. Correlate monthly against GA4 AI-assistant referrals (`chatgpt.com`, `perplexity.ai`, `gemini.google.com`) and self-reported `heard_about = ai-assistant` bookings.

## 5. Ethical Trust & Review Operations

- Invite **every** enrolled family using the same neutral wording at a consistent milestone (e.g. after completing 6 paid lessons or the first 2-month parent progress review).
- Never offer discounts, free lessons, or incentives in exchange for reviews, and never filter invitations to only positive experiences.
- Never publish or promote videos featuring children without documented parent/guardian consent on file; prioritize teacher-only educational clips for public YouTube and Instagram distribution.
