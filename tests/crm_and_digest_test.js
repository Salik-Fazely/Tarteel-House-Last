'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { appFixture, validParameters } = require('./helpers/apps_script_fixture');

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

test('Code.gs initializeSheet locks, trims whitespace headers, and appendRow writes only first duplicate column', () => {
  const paddedHeaders = [
    ...BASE_HEADERS.slice(0, 27),
    ' parent_confirmation_status ',
    'parent_confirmation_status',
  ];
  const view = appFixture({ initialHeaders: paddedHeaders });
  view.context.initializeSheet();
  // Trimmed match prevents ensureHeaders_ from adding a third parent_confirmation_status column.
  assert.equal(view.headers.length, paddedHeaders.length);
  assert.equal(view.locked, false);

  const output = view.context.doPost({ parameter: validParameters() });
  assert.match(output.html, /request has been received/i);
  const appended = view.appendedRows.at(-1);
  // Duplicate trailing parent_confirmation_status stays blank instead of receiving ghost Pending.
  assert.equal(appended[28], '');
});

test('header duplicate detector and CRM collision guard protect backend-managed columns', () => {
  const view = appFixture();
  assert.deepEqual(Array.from(view.context.crmHeaderCollisions_()), []);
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

test('daily digest fails closed, sends at most once per day when enabled, and respects quota & recovery triggers', () => {
  const now = Date.parse('2026-11-30T08:00:00Z');
  const view = appFixture({ now, initialHeaders: BASE_HEADERS, initialRows: [makeRow()] });
  // Install existing notification recovery trigger first to prove digest helpers preserve it.
  view.context.installNotificationRecoveryTrigger();

  // Fail closed by default.
  const disabledDefault = view.context.sendDailyBusinessDigest();
  assert.equal(disabledDefault.sent, false);
  assert.equal(disabledDefault.reason, 'disabled');
  assert.equal(view.sentMail.length, 0);

  // Enable digest -> creates exactly one digest trigger while preserving recovery trigger.
  const enabled = view.context.enableDailyDigest();
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.health.digestTriggers, 1);
  assert.equal(enabled.health.recoveryTriggers, 1);

  // Re-running installDailyDigestTrigger is idempotent (no duplicate triggers).
  const secondInstall = view.context.installDailyDigestTrigger();
  assert.equal(secondInstall.created, false);
  assert.equal(secondInstall.triggerCount, 1);

  // First send succeeds; second send on same day is suppressed by idempotency guard.
  const firstSend = view.context.sendDailyBusinessDigest();
  assert.equal(firstSend.sent, true);
  assert.equal(view.sentMail.length, 1);
  assert.equal(view.sentMail[0].to, 'hello@tarteelhouse.com');

  const duplicateSend = view.context.sendDailyBusinessDigest();
  assert.equal(duplicateSend.sent, false);
  assert.equal(duplicateSend.reason, 'already_sent_today');
  assert.equal(view.sentMail.length, 1);

  // Disable rollback removes ONLY digest trigger and keeps retryFailedNotifications intact.
  const disabled = view.context.disableDailyDigest();
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.health.digestTriggers, 0);
  assert.equal(disabled.health.recoveryTriggers, 1);
});

test('daily digest skips sending when MailApp daily quota is below minimum reserve', () => {
  const now = Date.parse('2026-11-30T08:00:00Z');
  const view = appFixture({ now, quota: 10, initialHeaders: BASE_HEADERS, initialRows: [makeRow()] });
  view.context.enableDailyDigest();
  const res = view.context.sendDailyBusinessDigest();
  assert.equal(res.sent, false);
  assert.equal(res.reason, 'low_quota');
  assert.equal(view.sentMail.length, 0);
});

test('markConfirmedTestRows updates only blank/New lead target rows and preserves active customer statuses', () => {
  const initialRows = [
    makeRow({ status: '' }),             // Row 2: test row (blank -> Test / Internal)
    makeRow({ status: 'New lead' }),     // Row 3: test row (New lead -> Test / Internal)
    makeRow({ status: 'Enrolled' }),     // Row 4: active customer (MUST NOT be overwritten!)
    makeRow({ status: 'New Lead' }),     // Row 5: untouched genuine lead
  ];
  const view = appFixture({ initialHeaders: BASE_HEADERS, initialRows });
  const result = view.context.markConfirmedTestRows([2, 3, 4]);
  assert.equal(result.updatedCount, 2);
  assert.equal(result.skipped.length, 1);
  assert.equal(result.skipped[0].reason, 'preserved_active_status');

  const statusIdx = BASE_HEADERS.indexOf('status');
  assert.equal(view.appendedRows[0][statusIdx], 'Test / Internal');
  assert.equal(view.appendedRows[1][statusIdx], 'Test / Internal');
  assert.equal(view.appendedRows[2][statusIdx], 'Enrolled');
  assert.equal(view.appendedRows[3][statusIdx], 'New Lead');
});

test('extractTeacherCapacityRows_ ignores blank separator and lower Language summary table', () => {
  const view = appFixture();
  const cHeaders = [
    'teacher_name', 'teaching_languages', 'weekly_slot_capacity', 'active_weekly_lessons',
    'remaining_weekly_slots', 'accepting_trials', 'open_trial_slots_this_week', 'notes',
  ];
  const cValues = [
    ['Farkhonda Jami', 'Turkish, Persian', '', '', '', '', '', ''],
    ['Foruhar Rahmani', 'Persian, English', '', '', '', '', '', ''],
    ['Fareshta Suroush', 'Persian, English, Turkish', '', '', '', '', '', ''],
    ['Sadiah Hamid', 'English, Arabic, Turkish, Persian', '', '', '', '', '', ''],
    ['', '', '', '', '', '', '', ''],
    ['', '', '', '', '', '', '', ''],
    ['Language', 'Teachers', 'Remaining Weekly Slots', 'Bottleneck Watch (<=2 slots)', '', '', '', ''],
    ['English', 3, 0, 'UNCONFIRMED', '', '', '', ''],
    ['Arabic', 1, 0, 'UNCONFIRMED', '', '', '', ''],
  ];
  const extracted = view.context.extractTeacherCapacityRows_(cHeaders, cValues);
  assert.equal(extracted.length, 4);
  const evalResult = view.context.evaluateTeacherCapacity_(extracted, 2);
  assert.equal(evalResult.configured, false);
  assert.equal(evalResult.warnings.length, 1);
  assert.match(evalResult.warnings[0], /not yet configured/i);
});

test('booking doPost remains fully compatible after CRM columns are appended to Bookings headers', () => {
  const view = appFixture({ initialHeaders: BASE_HEADERS });
  const output = view.context.doPost({ parameter: validParameters({ heard_about: 'ai-assistant' }) });
  assert.match(output.html, /request has been received/i);
  assert.equal(view.appendedRows.length, 1);
  const saved = view.appendedRows[0];
  assert.equal(saved.length, BASE_HEADERS.length);
  assert.equal(saved[BASE_HEADERS.indexOf('status')], 'New lead');
  assert.equal(saved[BASE_HEADERS.indexOf('heard_about')], 'ai-assistant');
  assert.equal(saved[BASE_HEADERS.indexOf('trial_date')], '');
  assert.equal(saved[BASE_HEADERS.indexOf('package_selected')], '');
  assert.equal(saved[BASE_HEADERS.indexOf('enrolled_date')], '');
  assert.equal(saved[BASE_HEADERS.indexOf('lead_source_override')], '');
});

test('FollowUpQueue sorts active leads by urgency, builds stage-matched WhatsApp links, and neutralizes formula injection', () => {
  const now = Date.parse('2026-12-01T10:00:00Z');
  const headersWithLost = [...BASE_HEADERS, 'lost_reason'];
  const toRow = overrides => {
    const base = makeRow(overrides);
    base.push(overrides.lost_reason ?? '');
    return base;
  };
  const rows = [
    // Row 2: Enrolled -> excluded
    toRow({ status: 'Enrolled', parent_name: 'Enrolled Parent', whatsapp: '+491701111111' }),
    // Row 3: Lost -> excluded
    toRow({ status: 'Lost', lost_reason: 'Price / budget', parent_name: 'Lost Parent', whatsapp: '+491702222222' }),
    // Row 4: Test / Internal -> excluded
    toRow({ status: 'Test / Internal', parent_name: 'Internal Test', whatsapp: '+491703333333' }),
    // Row 5: Upcoming Trial Scheduled (future) -> rank 4 trial_reminder
    toRow({ status: 'Trial Scheduled', trial_date: '2026-12-04', parent_name: 'Upcoming Parent', child_name: 'Lina', session_language: 'turkish', whatsapp: '+49 0170 4444444' }),
    // Row 6: Contacted > 72h with no follow_up_date -> rank 3 follow_up_contact
    toRow({ timestamp: '2026-11-26T10:00:00Z', status: 'Contacted', parent_name: 'Stale Contacted', child_name: 'Omar', session_language: 'persian', whatsapp: '+491705555555' }),
    // Row 7: Trial Scheduled with PAST trial date -> rank 1 post_trial_offer + formula-leading name neutralized
    toRow({ timestamp: '2026-11-25T10:00:00Z', status: 'Trial Scheduled', trial_date: '2026-11-29', parent_name: '=HYPERLINK("http://evil","Click")', child_name: '+BadChild', session_language: 'english', whatsapp: '+34600123456' }),
    // Row 8: Overdue New Lead (>36h) -> rank 1 first_contact
    toRow({ timestamp: '2026-11-29T08:00:00Z', status: 'New Lead', parent_name: 'Overdue Parent', child_name: 'Noor', session_language: 'english', whatsapp: '+44 07700 900123' }),
  ];

  const view = appFixture({ now, initialHeaders: headersWithLost, initialRows: rows });
  const queueItems = view.context.buildFollowUpQueueRows_(headersWithLost, rows, now);
  assert.equal(queueItems.length, 4, 'only active genuine leads appear in FollowUpQueue');

  // Row 7 (past trial, older) & Row 8 (overdue new lead) are both rank 1, ordered by age desc
  assert.equal(queueItems[0].rowNumber, 7);
  assert.match(queueItems[0].values[0], /^1 - POST-TRIAL OFFER DUE/);
  assert.ok(String(queueItems[0].values[3]).startsWith("'="), 'formula-leading parent_name stays literal');
  assert.ok(String(queueItems[0].values[4]).startsWith("'+"), 'formula-leading child_name stays literal');
  assert.match(queueItems[0].values[12], /^=HYPERLINK\("https:\/\/wa\.me\/34600123456\?text=.*Starter.*Steady.*Committed/i);

  assert.equal(queueItems[1].rowNumber, 8);
  assert.match(queueItems[1].values[0], /^1 - OVERDUE FIRST CONTACT/);
  assert.match(queueItems[1].values[12], /^=HYPERLINK\("https:\/\/wa\.me\/447700900123\?text=/);

  assert.equal(queueItems[2].rowNumber, 6);
  assert.match(queueItems[2].values[0], /^3 - FOLLOW-UP DUE/);
  assert.match(queueItems[2].values[12], /^=HYPERLINK\("https:\/\/wa\.me\/491705555555\?text=/);

  assert.equal(queueItems[3].rowNumber, 5);
  assert.match(queueItems[3].values[0], /^4 - UPCOMING TRIAL/);
  assert.match(queueItems[3].values[12], /^=HYPERLINK\("https:\/\/wa\.me\/491704444444\?text=/);

  // Full setup creates TeacherCapacity, PipelineSummary, FollowUpQueue and is idempotent on second run.
  const firstSetup = view.context.setupCrmAndCapacitySheets();
  assert.equal(firstSetup.teacherCapacityCreated, true);
  assert.equal(firstSetup.pipelineSummaryCreated, true);
  assert.equal(firstSetup.followUpQueueCreated, true);
  assert.equal(firstSetup.activeFollowUpCount, 4);
  assert.equal(view.extraTabs.get('FollowUpQueue').rows.length, 5, 'header + 4 active leads');

  const secondSetup = view.context.setupCrmAndCapacitySheets();
  assert.equal(secondSetup.idempotentNoOp, true);

  const refreshed = view.context.refreshFollowUpQueue();
  assert.equal(refreshed.created, false);
  assert.equal(refreshed.activeLeadCount, 4);
  assert.equal(refreshed.urgentCount, 3);
  assert.equal(view.appendedRows.length, rows.length, 'refreshFollowUpQueue never mutates Bookings rows');
});

test('daily digest surfaces past-due trials, due Contacted follow-ups, and scrubs custom lost_reason text', () => {
  const now = Date.parse('2026-12-01T08:00:00Z');
  const headersWithLost = [...BASE_HEADERS, 'lost_reason'];
  const toRow = overrides => {
    const base = makeRow(overrides);
    base.push(overrides.lost_reason ?? '');
    return base;
  };
  const rows = [
    // Row 2: Contacted with overdue follow_up_date -> surfaced in awaitingFollowUp
    toRow({ status: 'Contacted', follow_up_date: '2026-11-30', session_language: 'english' }),
    // Row 3: Contacted with future follow_up_date -> NOT overdue yet
    toRow({ status: 'Contacted', follow_up_date: '2026-12-05', session_language: 'turkish' }),
    // Row 4: Trial Scheduled whose trial_date already passed -> surfaced with [TRIAL PASSED ...]
    toRow({ status: 'Trial Scheduled', trial_date: '2026-11-29', assigned_teacher: 'Sadiah Hamid' }),
    // Row 5: Lost with approved dropdown reason
    toRow({ status: 'Lost', lost_reason: 'Schedule / time zone' }),
    // Row 6: Lost with accidental PII typed in lost_reason -> bucketed as Other (zero PII leak!)
    toRow({ status: 'Lost', lost_reason: 'Parent John Doe said phone 555-9999' }),
  ];

  const view = appFixture({ now });
  const digest = view.context.buildDailyBusinessDigest_(
    headersWithLost,
    rows,
    [],
    now,
    'https://docs.google.com/spreadsheets/d/TEST/edit'
  );

  assert.equal(digest.metrics.scheduledTrials, 0);
  assert.equal(digest.metrics.awaitingFollowUp, 2);
  assert.equal(digest.metrics.lostReasonCounts['Schedule / time zone'], 1);
  assert.equal(digest.metrics.lostReasonCounts.Other, 1);
  assert.match(digest.body, /\[TRIAL PASSED 2026-11-29\] Row 4/);
  assert.match(digest.body, /Row 2 \| Contacted \| Follow-up: 2026-11-30/);
  assert.match(digest.body, /Lost reasons recorded:.*Schedule \/ time zone: 1/);
  assert.doesNotMatch(digest.body, /John Doe|555-9999/);
});
