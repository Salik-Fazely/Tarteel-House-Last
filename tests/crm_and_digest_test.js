'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { appFixture } = require('./helpers/apps_script_fixture');

const BASE_HEADERS = [
  'timestamp', 'source', 'parent_name', 'child_name', 'child_age', 'quran_level',
  'session_language', 'country', 'email', 'whatsapp', 'preferred_days', 'preferred_time',
  'city_region', 'notes', 'consent', 'status', 'assigned_teacher', 'follow_up_date',
  'internal_notes', 'submission_id', 'notification_status', 'submission_fingerprint',
  'notification_attempts', 'notification_last_attempt_at', 'notification_next_attempt_at',
  'notification_error_code', 'heard_about', 'parent_confirmation_status',
  'trial_date', 'package_selected', 'enrolled_date', 'lead_source_override',
];

function makeRow(overrides = {}) {
  const row = {
    timestamp: '2026-11-28T10:00:00Z',
    source: 'website',
    parent_name: 'Secret Parent Name',
    child_name: 'Secret Child Name',
    child_age: '9',
    quran_level: 'complete-beginner',
    session_language: 'english',
    country: 'Germany',
    email: 'private.parent@domain.org',
    whatsapp: '+4915123456789',
    preferred_days: 'sat',
    preferred_time: 'afternoon',
    city_region: 'Berlin Private Street',
    notes: 'Sensitive free-text note from family',
    consent: 'yes',
    status: 'New Lead',
    assigned_teacher: '',
    follow_up_date: '',
    internal_notes: '',
    heard_about: 'ai-assistant',
    trial_date: '',
    package_selected: '',
    enrolled_date: '',
    lead_source_override: '',
    ...overrides,
  };
  return BASE_HEADERS.map(h => row[h] ?? '');
}

test('CRM normalization maps legacy status and mixed language casing cleanly', () => {
  const view = appFixture();
  assert.equal(view.context.normalizeCrmStatus_(''), 'New Lead');
  assert.equal(view.context.normalizeCrmStatus_('New lead'), 'New Lead');
  assert.equal(view.context.normalizeCrmStatus_('Trial done'), 'Trial Completed');
  assert.equal(view.context.normalizeCrmStatus_('Follow-up Required'), 'Follow-up Required');
  assert.equal(view.context.normalizeCrmStatus_('Test / Internal'), 'Test / Internal');
  assert.equal(view.context.normalizeSessionLanguage_('arabic'), 'Arabic');
  assert.equal(view.context.normalizeSessionLanguage_('Persian'), 'Persian');
  assert.equal(view.context.normalizeSessionLanguage_('Farsi'), 'Persian');
});

test('header duplicate detector flags duplicate trailing columns before migration', () => {
  const view = appFixture();
  const headersWithDups = [...BASE_HEADERS.slice(0, 28), 'parent_confirmation_status', 'parent_confirmation_status'];
  const dups = view.context.detectHeaderDuplicates_(headersWithDups);
  assert.equal(dups.length, 1);
  assert.equal(dups[0].header, 'parent_confirmation_status');
  assert.deepEqual(Array.from(dups[0].columns), [28, 29, 30]);
});

test('teacher capacity evaluator never invents slots when unconfigured and flags bottlenecks when configured', () => {
  const view = appFixture();
  const unconfigured = view.context.evaluateTeacherCapacity_([
    { teacher_name: 'Sadiah Hamid', teaching_languages: 'English, Arabic, Turkish, Persian', weekly_slot_capacity: '', active_weekly_lessons: '' },
  ], 2);
  assert.equal(unconfigured.configured, false);
  assert.match(unconfigured.warnings[0], /not yet configured/i);

  const configured = view.context.evaluateTeacherCapacity_([
    { teacher_name: 'Sadiah Hamid', teaching_languages: 'English, Arabic, Turkish, Persian', weekly_slot_capacity: 12, active_weekly_lessons: 11, accepting_trials: 'Limited', open_trial_slots_this_week: 1 },
    { teacher_name: 'Foruhar Rahmani', teaching_languages: 'Persian, English', weekly_slot_capacity: 10, active_weekly_lessons: 4, accepting_trials: 'Yes', open_trial_slots_this_week: 3 },
  ], 2);
  assert.equal(configured.configured, true);
  assert.equal(configured.languages.Arabic.remainingSlots, 1);
  assert.equal(configured.languages.English.remainingSlots, 7);
  assert.ok(configured.warnings.some(w => /Arabic bottleneck: only 1 weekly slot/i.test(w)));
  assert.ok(configured.warnings.some(w => /Sadiah Hamid: 1 weekly slot/i.test(w)));
});

test('daily digest excludes Test/Internal rows, scrubs all parent/child PII, and computes accurate counts', () => {
  const now = Date.parse('2026-11-30T08:00:00Z');
  const view = appFixture({ now });
  const rows = [
    // Row 2: Overdue genuine lead (>36h old, legacy 'New lead' casing)
    makeRow({ timestamp: '2026-11-28T10:00:00Z', status: 'New lead', session_language: 'english', country: 'Germany', heard_about: 'ai-assistant' }),
    // Row 3: Fresh inquiry (<24h old)
    makeRow({ timestamp: '2026-11-29T20:00:00Z', status: 'New Lead', session_language: 'Persian', country: 'Sweden', heard_about: 'search-engine', child_age: '6' }),
    // Row 4: Scheduled trial
    makeRow({ timestamp: '2026-11-20T10:00:00Z', status: 'Trial Scheduled', assigned_teacher: 'Sadiah Hamid', trial_date: '2026-12-02', session_language: 'arabic', country: 'France' }),
    // Row 5: Completed trial awaiting follow-up
    makeRow({ timestamp: '2026-11-15T10:00:00Z', status: 'Trial Completed', assigned_teacher: 'Farkhonda Jami', follow_up_date: '2026-11-29', session_language: 'turkish', country: 'Netherlands' }),
    // Row 6: Enrolled within last 7 days
    makeRow({ timestamp: '2026-11-10T10:00:00Z', status: 'Enrolled', assigned_teacher: 'Foruhar Rahmani', package_selected: 'Steady (12)', enrolled_date: '2026-11-26', session_language: 'english', country: 'United States' }),
    // Row 7: Explicit Test / Internal (must be excluded from genuine counts)
    makeRow({ status: 'Test / Internal', session_language: 'arabic', country: 'Spain' }),
    // Row 8: Unlabelled @tarteelhouse.com internal test (must be excluded)
    makeRow({ status: '', email: 'hello@tarteelhouse.com', session_language: 'arabic', country: 'Italy' }),
  ];

  const digest = view.context.buildDailyBusinessDigest_(
    BASE_HEADERS,
    rows,
    [],
    now,
    'https://docs.google.com/spreadsheets/d/TEST/edit'
  );

  assert.equal(digest.metrics.genuineCount, 5);
  assert.equal(digest.metrics.testOrInternalCount, 2);
  assert.equal(digest.metrics.newLast24h, 1);
  assert.equal(digest.metrics.awaitingContact, 2);
  assert.equal(digest.metrics.overdueContact, 1);
  assert.equal(digest.metrics.scheduledTrials, 1);
  assert.equal(digest.metrics.awaitingFollowUp, 1);
  assert.equal(digest.metrics.enrolledTotal, 1);
  assert.equal(digest.metrics.enrolledLast7d, 1);
  assert.equal(digest.metrics.languageCounts.Arabic, 1);
  assert.equal(digest.metrics.languageCounts.English, 2);

  // Strict PII scrubbing check: zero personal data may appear in subject or body.
  const combined = digest.subject + '\n' + digest.body;
  for (const forbidden of [
    'Secret Parent Name',
    'Secret Child Name',
    'private.parent@domain.org',
    '+4915123456789',
    'Berlin Private Street',
    'Sensitive free-text note',
  ]) {
    assert.doesNotMatch(combined, new RegExp(forbidden.replace(/[+.*]/g, '\\$&'), 'i'));
  }
  assert.match(digest.body, /Row 2/);
  assert.match(digest.body, /Steady \(12\): 1/);
  assert.match(digest.body, /not yet configured/i);
});

test('sendDailyBusinessDigest fails closed by default unless TH_DAILY_DIGEST_ENABLED is true', () => {
  const view = appFixture();
  const disabled = view.context.sendDailyBusinessDigest();
  assert.equal(disabled.sent, false);
  assert.equal(disabled.reason, 'disabled');
  assert.equal(view.sentMail.length, 0);
});
