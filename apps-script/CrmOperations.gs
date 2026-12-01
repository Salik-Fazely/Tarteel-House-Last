/**
 * Tarteel House — Lightweight CRM & Teacher Capacity operations.
 *
 * Strictly additive, reversible, idempotent, owner-operated setup and
 * reporting helpers for the restricted Bookings workbook. None of these
 * functions are called by doPost() and none overwrite existing customer rows
 * or backend-managed columns.
 */

const CRM_STATUS_VALUES = [
  'New Lead',
  'Contacted',
  'Trial Scheduled',
  'Trial Completed',
  'Follow-up Required',
  'Enrolled',
  'Lost',
  'Test / Internal'
];

const CRM_TEACHERS = [
  { name: 'Farkhonda Jami', languages: ['Turkish', 'Persian'] },
  { name: 'Foruhar Rahmani', languages: ['Persian', 'English'] },
  { name: 'Fareshta Suroush', languages: ['Persian', 'English', 'Turkish'] },
  { name: 'Sadiah Hamid', languages: ['English', 'Arabic', 'Turkish', 'Persian'] }
];

const CRM_PACKAGES = [
  'Starter (6)',
  'Steady (12)',
  'Committed (25)'
];

const CRM_LOST_REASONS = [
  'No reply after contact',
  'No reply after trial',
  'Schedule / time zone',
  'Price / budget',
  'Language not offered',
  'Trial no-show',
  'Age outside 5-16',
  'Chose another option',
  'Other'
];

const CRM_EXTRA_HEADERS = [
  'trial_date',
  'package_selected',
  'enrolled_date',
  'lead_source_override',
  'lost_reason'
];

const CRM_ACCEPTING_TRIALS_VALUES = [
  'Yes',
  'Limited',
  'Waitlist',
  'Paused'
];

const CAPACITY_SHEET_NAME = 'TeacherCapacity';
const PIPELINE_SHEET_NAME = 'PipelineSummary';
const FOLLOW_UP_QUEUE_SHEET_NAME = 'FollowUpQueue';

const CAPACITY_HEADERS = [
  'teacher_name',
  'teaching_languages',
  'weekly_slot_capacity',
  'active_weekly_lessons',
  'remaining_weekly_slots',
  'accepting_trials',
  'open_trial_slots_this_week',
  'notes'
];

const FOLLOW_UP_QUEUE_HEADERS = [
  'priority',
  'bookings_row',
  'stage',
  'parent_name',
  'child_name',
  'language',
  'country',
  'preferred_schedule',
  'assigned_teacher',
  'trial_date',
  'follow_up_date',
  'recommended_action',
  'whatsapp_draft_link'
];

const LEGACY_STATUS_ALIASES = {
  '': 'New Lead',
  'new lead': 'New Lead',
  'contacted': 'Contacted',
  'trial scheduled': 'Trial Scheduled',
  'trial done': 'Trial Completed',
  'trial completed': 'Trial Completed',
  'follow-up required': 'Follow-up Required',
  'follow up required': 'Follow-up Required',
  'enrolled': 'Enrolled',
  'lost': 'Lost',
  'not a fit': 'Lost',
  'test': 'Test / Internal',
  'internal': 'Test / Internal',
  'test / internal': 'Test / Internal'
};

const LANGUAGE_ALIASES = {
  english: 'English',
  arabic: 'Arabic',
  turkish: 'Turkish',
  persian: 'Persian',
  farsi: 'Persian',
  dari: 'Persian'
};

/**
 * Normalizes CRM pipeline statuses without mutating stored cells.
 * Backwards-compatible with legacy "New lead", "Trial done", and blank cells.
 */
function normalizeCrmStatus_(value) {
  const raw = String(value == null ? '' : value).trim();
  const key = raw.toLowerCase();
  if (Object.prototype.hasOwnProperty.call(LEGACY_STATUS_ALIASES, key)) {
    return LEGACY_STATUS_ALIASES[key];
  }
  return raw;
}

/**
 * Normalizes session language casing (e.g. "arabic" / "Arabic" -> "Arabic").
 */
function normalizeSessionLanguage_(value) {
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return 'Unspecified';
  const key = raw.toLowerCase();
  return LANGUAGE_ALIASES[key] || raw;
}

/**
 * Maps numeric child age to a non-identifying age band for internal digests.
 */
function childAgeBand_(value) {
  const age = Number(String(value == null ? '' : value).trim());
  if (!Number.isFinite(age) || age <= 0) return 'unknown';
  if (age <= 7) return '5-7';
  if (age <= 11) return '8-11';
  if (age <= 16) return '12-16';
  return 'other';
}

/**
 * Detects duplicate header names in a sheet's first row so migration never
 * silently appends columns behind duplicate trailing headers.
 */
function detectHeaderDuplicates_(headers) {
  const seen = {};
  const duplicates = [];
  (headers || []).forEach(function (header, index) {
    const name = String(header == null ? '' : header).trim();
    if (!name) return;
    if (seen[name]) {
      seen[name].push(index + 1);
      if (seen[name].length === 2) duplicates.push({ header: name, columns: seen[name] });
    } else {
      seen[name] = [index + 1];
    }
  });
  return duplicates;
}

/**
 * Verifies that additive CRM headers never collide with backend-managed HEADERS.
 */
function crmHeaderCollisions_() {
  return CRM_EXTRA_HEADERS.filter(function (name) {
    return HEADERS.indexOf(name) !== -1;
  });
}

/**
 * Identifies explicit or heuristic test/internal rows for reporting only.
 * Never alters sheet cells.
 */
function isTestOrInternalRow_(record) {
  const status = normalizeCrmStatus_(record.status);
  if (status === 'Test / Internal') return true;
  const email = String(record.email || '').trim().toLowerCase();
  const parentName = String(record.parent_name || '').trim();
  const notes = String(record.notes || '').trim();
  const internalNotes = String(record.internal_notes || '').trim();
  if (email.endsWith('@tarteelhouse.com') || email.endsWith('@example.com') ||
      email.endsWith('@example.invalid') || email.endsWith('.test')) {
    return true;
  }
  if (/\[test\]/i.test(parentName) || /\[test\]/i.test(notes) || /\[test\]/i.test(internalNotes)) {
    return true;
  }
  return false;
}

/**
 * Evaluates teacher weekly capacity and per-language bottlenecks.
 * Unconfigured blank capacities stay explicitly unconfirmed (never assumed).
 */
function evaluateTeacherCapacity_(capacityRows, warningThreshold) {
  const threshold = typeof warningThreshold === 'number' ? warningThreshold : 2;
  const teachers = [];
  const languageStats = {
    English: { configuredTeachers: 0, totalTeachers: 0, remainingSlots: 0, openTrialSlots: 0 },
    Arabic: { configuredTeachers: 0, totalTeachers: 0, remainingSlots: 0, openTrialSlots: 0 },
    Turkish: { configuredTeachers: 0, totalTeachers: 0, remainingSlots: 0, openTrialSlots: 0 },
    Persian: { configuredTeachers: 0, totalTeachers: 0, remainingSlots: 0, openTrialSlots: 0 }
  };
  let configuredCount = 0;
  let unconfirmedActiveCount = 0;

  (capacityRows || []).forEach(function (row) {
    const name = String(row.teacher_name || '').trim();
    if (!name) return;
    const languages = String(row.teaching_languages || '')
      .split(',')
      .map(function (part) { return normalizeSessionLanguage_(part); })
      .filter(function (part) { return part && part !== 'Unspecified'; });

    const capRaw = String(row.weekly_slot_capacity == null ? '' : row.weekly_slot_capacity).trim();
    const activeRaw = String(row.active_weekly_lessons == null ? '' : row.active_weekly_lessons).trim();
    const trialRaw = String(row.open_trial_slots_this_week == null ? '' : row.open_trial_slots_this_week).trim();
    const hasCapacity = capRaw !== '' && Number.isFinite(Number(capRaw));
    const hasActive = activeRaw !== '' && Number.isFinite(Number(activeRaw));
    const configured = hasCapacity && hasActive;
    const capacity = hasCapacity ? Math.max(0, Number(capRaw)) : null;
    const active = hasActive ? Math.max(0, Number(activeRaw)) : null;
    const remaining = configured ? Math.max(0, capacity - active) : null;
    const openTrials = trialRaw !== '' && Number.isFinite(Number(trialRaw)) ? Math.max(0, Number(trialRaw)) : null;
    const accepting = String(row.accepting_trials || '').trim() || (configured ? 'Yes' : 'Unconfirmed');

    if (configured) {
      configuredCount += 1;
    } else if (hasCapacity && !hasActive) {
      unconfirmedActiveCount += 1;
    }

    languages.forEach(function (lang) {
      if (!languageStats[lang]) {
        languageStats[lang] = { configuredTeachers: 0, totalTeachers: 0, remainingSlots: 0, openTrialSlots: 0 };
      }
      languageStats[lang].totalTeachers += 1;
      if (configured) {
        languageStats[lang].configuredTeachers += 1;
        languageStats[lang].remainingSlots += remaining;
        if (openTrials !== null) languageStats[lang].openTrialSlots += openTrials;
      }
    });

    teachers.push({
      teacher_name: name,
      languages: languages,
      configured: configured,
      weekly_slot_capacity: capacity,
      active_weekly_lessons: active,
      remaining_weekly_slots: remaining,
      accepting_trials: accepting,
      open_trial_slots_this_week: openTrials
    });
  });

  const warnings = [];
  if (configuredCount === 0 && unconfirmedActiveCount > 0) {
    warnings.push(
      'Active weekly lesson counts are unconfirmed in TeacherCapacity (' +
      unconfirmedActiveCount + ' teacher(s) have weekly_slot_capacity set without active_weekly_lessons).'
    );
  } else if (configuredCount === 0) {
    warnings.push('Teacher capacity is not yet configured in the TeacherCapacity tab.');
  } else {
    Object.keys(languageStats).forEach(function (lang) {
      const stat = languageStats[lang];
      if (stat.totalTeachers === 0) return;
      if (stat.configuredTeachers === 0) {
        warnings.push(lang + ': capacity unconfirmed (' + stat.totalTeachers + ' teacher(s) without confirmed weekly slot counts).');
      } else if (stat.remainingSlots <= threshold) {
        warnings.push(lang + ' bottleneck: only ' + stat.remainingSlots + ' weekly slot(s) remaining across ' + stat.configuredTeachers + ' configured teacher(s).');
      }
    });
    teachers.forEach(function (teacher) {
      if (teacher.configured && teacher.remaining_weekly_slots <= 1) {
        warnings.push(teacher.teacher_name + ': ' + teacher.remaining_weekly_slots + ' weekly slot(s) remaining (' + teacher.accepting_trials + ').');
      } else if (teacher.weekly_slot_capacity !== null && teacher.active_weekly_lessons === null) {
        warnings.push(teacher.teacher_name + ': active_weekly_lessons is unconfirmed (remaining slots unknown).');
      }
    });
  }

  return {
    configured: configuredCount > 0,
    configuredCount: configuredCount,
    unconfirmedActiveCount: unconfirmedActiveCount,
    totalTeachers: teachers.length,
    teachers: teachers,
    languages: languageStats,
    warnings: warnings
  };
}

function resolveWorkbookId_(targetSpreadsheetId) {
  const id = String(targetSpreadsheetId || CONFIG.SPREADSHEET_ID || '').trim();
  if (!id) throw new Error('Spreadsheet ID is not configured.');
  return id;
}

/**
 * Read-only pre-migration audit of the configured (or staging) Bookings workbook.
 * Safe to run from the Apps Script editor at any time; performs zero writes.
 */
function auditBookingsSheetMigration(targetSpreadsheetId) {
  const spreadsheet = SpreadsheetApp.openById(resolveWorkbookId_(targetSpreadsheetId));
  const bookings = spreadsheet.getSheetByName(CONFIG.SHEET_NAME);
  if (!bookings) {
    const missing = { ok: false, error: 'Bookings sheet not found: ' + CONFIG.SHEET_NAME };
    console.log(JSON.stringify(missing, null, 2));
    return missing;
  }
  const lastCol = bookings.getLastColumn();
  const lastRow = bookings.getLastRow();
  const headers = lastCol > 0 ? bookings.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  const normalized = headers.map(function (h) { return String(h == null ? '' : h).trim(); });
  const duplicates = detectHeaderDuplicates_(headers);
  const collisions = crmHeaderCollisions_();
  const missingBackendHeaders = HEADERS.filter(function (name) {
    return normalized.indexOf(name) === -1;
  });
  const missingCrmHeaders = CRM_EXTRA_HEADERS.filter(function (name) {
    return normalized.indexOf(name) === -1;
  });
  const report = {
    ok: duplicates.length === 0 && collisions.length === 0,
    bookingsRows: Math.max(0, lastRow - 1),
    headerCount: headers.length,
    duplicateHeaders: duplicates,
    crmHeaderCollisions: collisions,
    missingBackendHeaders: missingBackendHeaders,
    missingCrmHeaders: missingCrmHeaders,
    hasTeacherCapacityTab: Boolean(spreadsheet.getSheetByName(CAPACITY_SHEET_NAME)),
    hasPipelineSummaryTab: Boolean(spreadsheet.getSheetByName(PIPELINE_SHEET_NAME)),
    hasFollowUpQueueTab: Boolean(spreadsheet.getSheetByName(FOLLOW_UP_QUEUE_SHEET_NAME))
  };
  console.log(JSON.stringify(report, null, 2));
  return report;
}

/**
 * Explicit owner-approved setup for the Lightweight CRM, Teacher Capacity,
 * Pipeline Summary, and Follow-Up Queue tabs.
 * Additive, reversible, and idempotent: preserves every existing booking row,
 * never overwrites backend-managed columns, and refuses to run if duplicate
 * headers exist on the Bookings tab.
 */
function setupCrmAndCapacitySheets(targetSpreadsheetId) {
  const collisions = crmHeaderCollisions_();
  if (collisions.length > 0) {
    throw new Error('CRM header collision with backend-managed HEADERS: ' + collisions.join(', '));
  }

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const spreadsheet = SpreadsheetApp.openById(resolveWorkbookId_(targetSpreadsheetId));
    const bookings = spreadsheet.getSheetByName(CONFIG.SHEET_NAME);
    if (!bookings) throw new Error('Bookings tab not found: ' + CONFIG.SHEET_NAME);

    ensureHeaders_(bookings);

    const lastCol = bookings.getLastColumn();
    const existingHeaders = lastCol > 0 ? bookings.getRange(1, 1, 1, lastCol).getValues()[0] : [];
    const duplicates = detectHeaderDuplicates_(existingHeaders);
    if (duplicates.length > 0) {
      throw new Error(
        'Duplicate header(s) detected in Bookings row 1 (' +
        duplicates.map(function (d) { return d.header + ' at cols ' + d.columns.join(','); }).join('; ') +
        '). Verify trailing duplicate columns are empty and remove duplicate header labels before running migration.'
      );
    }

    const normalized = existingHeaders.map(function (h) { return String(h == null ? '' : h).trim(); });
    const missingHeaders = CRM_EXTRA_HEADERS.filter(function (name) {
      return normalized.indexOf(name) === -1;
    });
    if (missingHeaders.length > 0) {
      const startCol = existingHeaders.length + 1;
      bookings.getRange(1, startCol, 1, missingHeaders.length).setValues([missingHeaders]).setFontWeight('bold');
      SpreadsheetApp.flush();
    }

    const updatedHeaders = bookings.getRange(1, 1, 1, bookings.getLastColumn()).getValues()[0]
      .map(function (h) { return String(h == null ? '' : h).trim(); });
    applyBookingsCrmValidation_(bookings, updatedHeaders);
    applyBookingsConditionalFormatting_(bookings, updatedHeaders);

    const bLastRow = bookings.getLastRow();
    const bookingRows = bLastRow > 1
      ? bookings.getRange(2, 1, bLastRow - 1, updatedHeaders.length).getValues()
      : [];

    const capacitySheet = ensureTeacherCapacityTab_(spreadsheet);
    const pipelineSheet = ensurePipelineSummaryTab_(spreadsheet, updatedHeaders);
    const queueSheet = ensureFollowUpQueueTab_(spreadsheet, updatedHeaders, bookingRows, Date.now());
    SpreadsheetApp.flush();

    const result = {
      headerCount: updatedHeaders.length,
      addedHeaders: missingHeaders,
      teacherCapacityCreated: capacitySheet.created,
      pipelineSummaryCreated: pipelineSheet.created,
      followUpQueueCreated: queueSheet.created,
      activeFollowUpCount: queueSheet.activeLeadCount,
      idempotentNoOp: missingHeaders.length === 0 && !capacitySheet.created &&
        !pipelineSheet.created && !queueSheet.created
    };
    console.log(JSON.stringify(result, null, 2));
    return result;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Safely marks explicitly verified test/internal rows as "Test / Internal"
 * without deleting any record or overwriting already-triaged customer rows.
 * Logs exact { row, previousStatus, newStatus } for reversible auditing (zero PII).
 */
function markConfirmedTestRows(rowNumbers, targetSpreadsheetId) {
  if (!Array.isArray(rowNumbers) || rowNumbers.length === 0) {
    throw new Error('Provide an explicit array of confirmed test/internal row numbers.');
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const spreadsheet = SpreadsheetApp.openById(resolveWorkbookId_(targetSpreadsheetId));
    const bookings = spreadsheet.getSheetByName(CONFIG.SHEET_NAME);
    if (!bookings) throw new Error('Bookings tab not found: ' + CONFIG.SHEET_NAME);

    const lastCol = bookings.getLastColumn();
    const lastRow = bookings.getLastRow();
    const headers = bookings.getRange(1, 1, 1, lastCol).getValues()[0]
      .map(function (h) { return String(h == null ? '' : h).trim(); });
    const statusCol = headers.indexOf('status') + 1;
    if (statusCol <= 0) throw new Error('status column not found.');

    const changes = [];
    const skipped = [];
    rowNumbers.forEach(function (rowNum) {
      const r = Number(rowNum);
      if (!Number.isInteger(r) || r < 2 || r > lastRow) {
        skipped.push({ row: rowNum, reason: 'out_of_range' });
        return;
      }
      const cell = bookings.getRange(r, statusCol);
      const current = String(cell.getValue() == null ? '' : cell.getValue()).trim();
      const lower = current.toLowerCase();
      if (lower === 'test / internal') {
        skipped.push({ row: r, reason: 'already_marked' });
        return;
      }
      if (lower !== '' && lower !== 'new lead') {
        skipped.push({ row: r, reason: 'preserved_active_status', currentStatus: current });
        return;
      }
      cell.setValue('Test / Internal');
      changes.push({ row: r, previousStatus: current, newStatus: 'Test / Internal' });
    });
    if (changes.length > 0) SpreadsheetApp.flush();
    const summary = { updatedCount: changes.length, changes: changes, skipped: skipped };
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Convenience helper for the 10 verified non-customer historical rows on live Bookings
 * (Rows 2-7, 9-10 founder tests; Row 16 .test dummy; Row 23 v9 verification row).
 * Leaves all 12 genuine external family inquiries untouched.
 */
function markInitialVerifiedTestRows() {
  return markConfirmedTestRows([2, 3, 4, 5, 6, 7, 9, 10, 16, 23]);
}

/**
 * Runs a full additive + idempotency + digest-preview verification against an
 * external staging workbook configured via Script Property TH_STAGING_SPREADSHEET_ID.
 * Refuses to run if unset or equal to CONFIG.SPREADSHEET_ID.
 */
function testMigrationOnStaging() {
  const props = PropertiesService.getScriptProperties();
  const stagingId = String(props.getProperty('TH_STAGING_SPREADSHEET_ID') || '').trim();
  if (!stagingId || stagingId === String(CONFIG.SPREADSHEET_ID || '').trim()) {
    throw new Error('Set Script Property TH_STAGING_SPREADSHEET_ID to a non-production staging spreadsheet ID first.');
  }
  const preAudit = auditBookingsSheetMigration(stagingId);
  const firstRun = setupCrmAndCapacitySheets(stagingId);
  const secondRun = setupCrmAndCapacitySheets(stagingId);
  const postAudit = auditBookingsSheetMigration(stagingId);
  const digestPreview = previewDailyBusinessDigest(stagingId);
  const summary = {
    preAuditOk: preAudit.ok,
    firstRun: firstRun,
    secondRunIdempotent: secondRun.idempotentNoOp === true,
    postAuditOk: postAudit.ok,
    postHeaderCount: postAudit.headerCount,
    hasTeacherCapacityTab: postAudit.hasTeacherCapacityTab,
    hasPipelineSummaryTab: postAudit.hasPipelineSummaryTab,
    hasFollowUpQueueTab: postAudit.hasFollowUpQueueTab,
    digestSubject: digestPreview.subject,
    digestGenuineCount: digestPreview.metrics.genuineCount,
    digestTestCount: digestPreview.metrics.testOrInternalCount
  };
  console.log(JSON.stringify(summary, null, 2));
  return summary;
}

function applyBookingsCrmValidation_(sheet, headers) {
  if (typeof SpreadsheetApp === 'undefined' || !SpreadsheetApp.newDataValidation) return;
  const maxRows = 1000;
  const rules = [
    { header: 'status', values: CRM_STATUS_VALUES },
    { header: 'assigned_teacher', values: CRM_TEACHERS.map(function (t) { return t.name; }) },
    { header: 'package_selected', values: CRM_PACKAGES },
    { header: 'lost_reason', values: CRM_LOST_REASONS }
  ];
  rules.forEach(function (spec) {
    const colIndex = headers.indexOf(spec.header) + 1;
    if (colIndex <= 0) return;
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(spec.values, true)
      .setAllowInvalid(true)
      .build();
    sheet.getRange(2, colIndex, maxRows, 1).setDataValidation(rule);
  });
}

function applyBookingsConditionalFormatting_(sheet, headers) {
  if (typeof SpreadsheetApp === 'undefined' || !SpreadsheetApp.newConditionalFormatRule ||
      typeof sheet.getConditionalFormatRules !== 'function') {
    return;
  }
  if (sheet.getConditionalFormatRules().length > 0) return;

  const statusCol = headers.indexOf('status') + 1;
  if (statusCol <= 0) return;
  const statusRange = sheet.getRange(2, statusCol, 1000, 1);

  const rules = [
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('Test / Internal')
      .setBackground('#F3F4F6')
      .setFontColor('#6B7280')
      .setRanges([statusRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('Enrolled')
      .setBackground('#E8F3EC')
      .setFontColor('#1E4D3B')
      .setRanges([statusRange])
      .build(),
    SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo('Follow-up Required')
      .setBackground('#FEF3C7')
      .setFontColor('#92400E')
      .setRanges([statusRange])
      .build()
  ];
  sheet.setConditionalFormatRules(rules);
}

function ensureTeacherCapacityTab_(spreadsheet) {
  let sheet = spreadsheet.getSheetByName(CAPACITY_SHEET_NAME);
  if (sheet) return { sheet: sheet, created: false };

  sheet = spreadsheet.insertSheet(CAPACITY_SHEET_NAME);
  sheet.getRange(1, 1, 1, CAPACITY_HEADERS.length).setValues([CAPACITY_HEADERS]).setFontWeight('bold');
  sheet.setFrozenRows(1);

  const rows = CRM_TEACHERS.map(function (teacher, idx) {
    const rowNum = idx + 2;
    return [
      teacher.name,
      teacher.languages.join(', '),
      '',
      '',
      '=IF(AND(ISNUMBER(C' + rowNum + '),ISNUMBER(D' + rowNum + ')),MAX(0,C' + rowNum + '-D' + rowNum + '),IF(ISNUMBER(C' + rowNum + '),"Active count unconfirmed",""))',
      '',
      '',
      'Leave blank until confirmed; update weekly_slot_capacity and active_weekly_lessons manually.'
    ];
  });
  sheet.getRange(2, 1, rows.length, CAPACITY_HEADERS.length).setValues(rows);

  if (typeof SpreadsheetApp !== 'undefined' && SpreadsheetApp.newDataValidation) {
    const acceptingRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(CRM_ACCEPTING_TRIALS_VALUES, true)
      .setAllowInvalid(true)
      .build();
    sheet.getRange(2, 6, rows.length, 1).setDataValidation(acceptingRule);
  }

  const langSummary = [
    ['Language', 'Teachers', 'Remaining Weekly Slots', 'Bottleneck Watch (<=2 slots)'],
    ['English', '=COUNTIF(B2:B5,"*English*")', '=SUMIF(B2:B5,"*English*",E2:E5)', '=IF(COUNTIFS(B2:B5,"*English*",C2:C5,">0",D2:D5,">=0")=0,"UNCONFIRMED",IF(C9<=2,"BOTTLENECK","OK"))'],
    ['Arabic', '=COUNTIF(B2:B5,"*Arabic*")', '=SUMIF(B2:B5,"*Arabic*",E2:E5)', '=IF(COUNTIFS(B2:B5,"*Arabic*",C2:C5,">0",D2:D5,">=0")=0,"UNCONFIRMED",IF(C10<=2,"BOTTLENECK","OK"))'],
    ['Turkish', '=COUNTIF(B2:B5,"*Turkish*")', '=SUMIF(B2:B5,"*Turkish*",E2:E5)', '=IF(COUNTIFS(B2:B5,"*Turkish*",C2:C5,">0",D2:D5,">=0")=0,"UNCONFIRMED",IF(C11<=2,"BOTTLENECK","OK"))'],
    ['Persian', '=COUNTIF(B2:B5,"*Persian*")', '=SUMIF(B2:B5,"*Persian*",E2:E5)', '=IF(COUNTIFS(B2:B5,"*Persian*",C2:C5,">0",D2:D5,">=0")=0,"UNCONFIRMED",IF(C12<=2,"BOTTLENECK","OK"))']
  ];
  sheet.getRange(8, 1, langSummary.length, 4).setValues(langSummary);
  sheet.getRange(8, 1, 1, 4).setFontWeight('bold');
  return { sheet: sheet, created: true };
}

function columnLetter_(oneBasedIndex) {
  let col = oneBasedIndex;
  let letters = '';
  while (col > 0) {
    const rem = (col - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    col = Math.floor((col - 1) / 26);
  }
  return letters;
}

function ensurePipelineSummaryTab_(spreadsheet, bookingHeaders) {
  let sheet = spreadsheet.getSheetByName(PIPELINE_SHEET_NAME);
  if (sheet) return { sheet: sheet, created: false };

  sheet = spreadsheet.insertSheet(PIPELINE_SHEET_NAME);
  const tsCol = columnLetter_(bookingHeaders.indexOf('timestamp') + 1);
  const statusCol = columnLetter_(bookingHeaders.indexOf('status') + 1);
  const langCol = columnLetter_(bookingHeaders.indexOf('session_language') + 1);
  const heardCol = columnLetter_(bookingHeaders.indexOf('heard_about') + 1);
  const pkgCol = columnLetter_(bookingHeaders.indexOf('package_selected') + 1);
  const lostReasonIndex = bookingHeaders.indexOf('lost_reason') + 1;
  const b = CONFIG.SHEET_NAME;
  const nonEmpty = b + '!' + tsCol + '2:' + tsCol + ',"<>"';
  const notTest = b + '!' + statusCol + '2:' + statusCol + ',"<>Test / Internal"';

  const summaryRows = [
    ['Pipeline Stage (Genuine Leads)', 'Count'],
    ['Total Genuine Inquiries', '=COUNTIFS(' + nonEmpty + ',' + notTest + ')'],
    ['New Lead (incl. legacy New lead & blank)', '=COUNTIFS(' + nonEmpty + ',' + b + '!' + statusCol + '2:' + statusCol + ',"New Lead")+COUNTIFS(' + nonEmpty + ',' + b + '!' + statusCol + '2:' + statusCol + ',"")'],
    ['Contacted', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Contacted")'],
    ['Trial Scheduled', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Trial Scheduled")'],
    ['Trial Completed', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Trial Completed")'],
    ['Follow-up Required', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Follow-up Required")'],
    ['Enrolled', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Enrolled")'],
    ['Lost', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Lost")'],
    ['Test / Internal (Excluded from KPIs)', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Test / Internal")'],
    ['', ''],
    ['Conversion Metrics (Genuine Leads)', 'Rate'],
    ['Trial Booking Rate (Trials Reached / Genuine)', '=IF(B2=0,"Insufficient status data",TEXT((B5+B6+B7+B8)/B2,"0.0%"))'],
    ['Trial-to-Enrolled Rate (Enrolled / Completed+Follow-up+Enrolled)', '=IF((B6+B7+B8)=0,"Insufficient status data",TEXT(B8/(B6+B7+B8),"0.0%"))'],
    ['Closed Win Rate (Enrolled / Enrolled+Lost)', '=IF((B8+B9)=0,"Insufficient status data",TEXT(B8/(B8+B9),"0.0%"))'],
    ['', ''],
    ['Genuine Language Demand (Excl. Test / Internal)', 'Count'],
    ['English', '=COUNTIFS(' + nonEmpty + ',' + b + '!' + langCol + '2:' + langCol + ',"english",' + notTest + ')'],
    ['Persian', '=COUNTIFS(' + nonEmpty + ',' + b + '!' + langCol + '2:' + langCol + ',"persian",' + notTest + ')'],
    ['Turkish', '=COUNTIFS(' + nonEmpty + ',' + b + '!' + langCol + '2:' + langCol + ',"turkish",' + notTest + ')'],
    ['Arabic', '=COUNTIFS(' + nonEmpty + ',' + b + '!' + langCol + '2:' + langCol + ',"arabic",' + notTest + ')'],
    ['', ''],
    ['Genuine Acquisition Sources (heard_about)', 'Count'],
    ['ai-assistant', '=COUNTIFS(' + nonEmpty + ',' + b + '!' + heardCol + '2:' + heardCol + ',"ai-assistant",' + notTest + ')'],
    ['search-engine', '=COUNTIFS(' + nonEmpty + ',' + b + '!' + heardCol + '2:' + heardCol + ',"search-engine",' + notTest + ')'],
    ['friend-or-family', '=COUNTIFS(' + nonEmpty + ',' + b + '!' + heardCol + '2:' + heardCol + ',"friend-or-family",' + notTest + ')'],
    ['mosque-or-community', '=COUNTIFS(' + nonEmpty + ',' + b + '!' + heardCol + '2:' + heardCol + ',"mosque-or-community",' + notTest + ')'],
    ['social-media', '=COUNTIFS(' + nonEmpty + ',' + b + '!' + heardCol + '2:' + heardCol + ',"social-media",' + notTest + ')'],
    ['other', '=COUNTIFS(' + nonEmpty + ',' + b + '!' + heardCol + '2:' + heardCol + ',"other",' + notTest + ')'],
    ['Not recorded (pre-field historical)', '=COUNTIFS(' + nonEmpty + ',' + b + '!' + heardCol + '2:' + heardCol + ',"",' + notTest + ')'],
    ['', ''],
    ['Enrolled Packages', 'Count'],
    ['Starter (6)', '=COUNTIF(' + b + '!' + pkgCol + '2:' + pkgCol + ',"Starter (6)")'],
    ['Steady (12)', '=COUNTIF(' + b + '!' + pkgCol + '2:' + pkgCol + ',"Steady (12)")'],
    ['Committed (25)', '=COUNTIF(' + b + '!' + pkgCol + '2:' + pkgCol + ',"Committed (25)")']
  ];

  const boldRows = [1, 12, 17, 23, 32];
  if (lostReasonIndex > 0) {
    const lostCol = columnLetter_(lostReasonIndex);
    summaryRows.push(['', '']);
    boldRows.push(summaryRows.length + 1);
    summaryRows.push(['Lost Reasons (Genuine Leads)', 'Count']);
    CRM_LOST_REASONS.forEach(function (reason) {
      summaryRows.push([
        reason,
        '=COUNTIFS(' + nonEmpty + ',' + b + '!' + lostCol + '2:' + lostCol + ',"' + reason + '",' + notTest + ')'
      ]);
    });
  }

  sheet.getRange(1, 1, summaryRows.length, 2).setValues(summaryRows);
  boldRows.forEach(function (headerRow) {
    sheet.getRange(headerRow, 1, 1, 2).setFontWeight('bold');
  });
  sheet.setFrozenRows(1);
  return { sheet: sheet, created: true };
}

function formatContactHyperlinkFormula_(url, label) {
  const safeUrl = String(url == null ? '' : url).trim();
  const isWhatsapp = safeUrl.indexOf('https://wa.me/') === 0;
  const isMailto = safeUrl.indexOf('mailto:') === 0 && !/[\r\n]/.test(safeUrl);
  if (!isWhatsapp && !isMailto) return '';
  const escapedUrl = safeUrl.replace(/"/g, '%22');
  const escapedLabel = String(label || 'Open Draft').replace(/"/g, '""');
  return '=HYPERLINK("' + escapedUrl + '","' + escapedLabel + '")';
}

function formatWhatsappHyperlinkFormula_(url, label) {
  const safeUrl = String(url == null ? '' : url).trim();
  if (safeUrl.indexOf('https://wa.me/') !== 0) return '';
  return formatContactHyperlinkFormula_(safeUrl, label || 'Open WhatsApp Draft');
}

/**
 * Pure Follow-Up Queue row builder. Excludes Test / Internal, Enrolled, and Lost
 * leads, sorts active genuine leads by urgency, and attaches a stage- and
 * language-matched one-tap WhatsApp draft link (or mailto: fallback when the
 * saved WhatsApp number is invalid). Guards all visitor text with
 * literalSheetValue_() so untrusted values cannot become Sheet formulas.
 */
function buildFollowUpQueueRows_(bookingHeaders, bookingRows, nowMs) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  const todayStr = formatMadridDate_(now);
  const items = [];

  (bookingRows || []).forEach(function (rawValues, index) {
    const rowNumber = index + 2;
    const hasContent = rawValues.some(function (cell) {
      return String(cell == null ? '' : cell).trim() !== '';
    });
    if (!hasContent) return;

    const record = rowToObject_(bookingHeaders, rawValues);
    if (isTestOrInternalRow_(record)) return;

    const status = normalizeCrmStatus_(record.status);
    if (status === 'Enrolled' || status === 'Lost' || status === 'Test / Internal') return;

    const createdAt = parseIsoOrDate_(record.timestamp);
    const trialDate = parseIsoOrDate_(record.trial_date);
    const followUpDate = parseIsoOrDate_(record.follow_up_date);
    const ageHours = createdAt ? Math.max(0, Math.floor((now - createdAt.getTime()) / 3600000)) : 0;
    const trialStr = trialDate ? formatMadridDate_(trialDate.getTime()) : '';
    const followUpStr = followUpDate ? formatMadridDate_(followUpDate.getTime()) : '';
    const language = normalizeSessionLanguage_(record.session_language);

    let rank = 5;
    let priorityLabel = '5 - AWAITING REPLY';
    let actionText = 'Check back on follow-up date';
    let draftStage = stageKeyForCrmStatus_(status);
    let linkLabel = 'Open WhatsApp Draft';

    if (status === 'Trial Scheduled' && trialStr && trialStr < todayStr) {
      rank = 1;
      priorityLabel = '1 - POST-TRIAL OFFER DUE';
      actionText = 'Trial date passed (' + trialStr + ') — update status & send Starter/Steady/Committed offer';
      draftStage = 'post_trial_offer';
      linkLabel = 'Send Post-Trial Offer';
    } else if (status === 'New Lead' && ageHours >= DAILY_DIGEST_POLICY.overdueContactHours) {
      rank = 1;
      priorityLabel = '1 - OVERDUE FIRST CONTACT';
      actionText = 'Waiting ' + ageHours + 'h — send first reply & propose 2 trial slots';
      draftStage = 'first_contact';
      linkLabel = 'Send First Reply';
    } else if (status === 'Trial Completed' && (!followUpStr || followUpStr <= todayStr)) {
      rank = 2;
      priorityLabel = '2 - POST-TRIAL OFFER DUE';
      actionText = 'Send trial summary & Starter/Steady/Committed package offer';
      draftStage = 'post_trial_offer';
      linkLabel = 'Send Package Offer';
    } else if (status === 'Follow-up Required' && (!followUpStr || followUpStr <= todayStr)) {
      rank = 2;
      priorityLabel = '2 - POST-TRIAL CHECK-IN DUE';
      actionText = 'Send single calm 48h check-in (or close with lost_reason if confirmed)';
      draftStage = 'post_trial_checkin';
      linkLabel = 'Send 48h Check-In';
    } else if (status === 'New Lead') {
      rank = 2;
      priorityLabel = '2 - NEW LEAD';
      actionText = 'Send first reply & propose 2 trial slots';
      draftStage = 'first_contact';
      linkLabel = 'Send First Reply';
    } else if (status === 'Contacted' &&
        ((followUpStr && followUpStr <= todayStr) || (!followUpStr && ageHours >= 72))) {
      rank = 3;
      priorityLabel = '3 - FOLLOW-UP DUE';
      actionText = 'Send polite 48h follow-up to lock in a trial day and time';
      draftStage = 'follow_up_contact';
      linkLabel = 'Send Follow-Up';
    } else if (status === 'Trial Scheduled') {
      rank = 4;
      priorityLabel = '4 - UPCOMING TRIAL';
      actionText = 'Send Zoom / Google Meet reminder before the trial';
      draftStage = 'trial_reminder';
      linkLabel = 'Send Trial Reminder';
    } else if (status === 'Trial Completed') {
      rank = 4;
      priorityLabel = '4 - SCHEDULED FOLLOW-UP';
      actionText = 'Follow up on ' + followUpStr + ' about continuing with a package';
      draftStage = 'post_trial_offer';
      linkLabel = 'Send Package Offer';
    } else if (status === 'Follow-up Required') {
      rank = 4;
      priorityLabel = '4 - SCHEDULED CHECK-IN';
      actionText = 'Send calm 48h check-in on ' + followUpStr + ' if still no reply';
      draftStage = 'post_trial_checkin';
      linkLabel = 'Send 48h Check-In';
    } else {
      rank = 5;
      priorityLabel = '5 - AWAITING REPLY';
      actionText = followUpStr ? ('Wait until ' + followUpStr + ' or send gentle check-in') : 'Wait for reply or set follow_up_date';
      draftStage = 'follow_up_contact';
      linkLabel = 'Send Follow-Up';
    }

    const waUrl = draftStage ? whatsappStageLink_(draftStage, record) : '';
    const emailUrl = (!waUrl && draftStage && typeof emailFallbackLink_ === 'function')
      ? emailFallbackLink_(draftStage, record)
      : '';
    let contactCell = '(no valid WhatsApp or email)';
    if (waUrl) {
      contactCell = formatWhatsappHyperlinkFormula_(waUrl, linkLabel);
    } else if (emailUrl) {
      contactCell = formatContactHyperlinkFormula_(emailUrl, 'Email Fallback (' + linkLabel + ')');
      actionText += ' [Invalid WhatsApp — email fallback]';
    }
    const schedule = formatPreferredSchedule_(record.preferred_days, record.preferred_time, 'english');

    items.push({
      rank: rank,
      ageHours: ageHours,
      rowNumber: rowNumber,
      urgent: rank <= 3,
      values: [
        priorityLabel,
        rowNumber,
        status,
        literalSheetValue_(cleanWhatsappPlaceholder_(record.parent_name)),
        literalSheetValue_(cleanWhatsappPlaceholder_(record.child_name)),
        language,
        literalSheetValue_(String(record.country || '').trim()),
        schedule,
        literalSheetValue_(String(record.assigned_teacher || '').trim()),
        trialStr,
        followUpStr,
        actionText,
        contactCell
      ]
    });
  });

  items.sort(function (a, b) {
    return a.rank - b.rank || b.ageHours - a.ageHours || a.rowNumber - b.rowNumber;
  });

  return items;
}

function ensureFollowUpQueueTab_(spreadsheet, bookingHeaders, bookingRows, nowMs) {
  let sheet = spreadsheet.getSheetByName(FOLLOW_UP_QUEUE_SHEET_NAME);
  const created = !sheet;
  if (!sheet) {
    sheet = spreadsheet.insertSheet(FOLLOW_UP_QUEUE_SHEET_NAME);
  }
  const items = buildFollowUpQueueRows_(bookingHeaders, bookingRows, nowMs);
  if (typeof sheet.clearContents === 'function') {
    sheet.clearContents();
  }
  const table = [FOLLOW_UP_QUEUE_HEADERS].concat(items.map(function (item) { return item.values; }));
  sheet.getRange(1, 1, table.length, FOLLOW_UP_QUEUE_HEADERS.length).setValues(table);
  sheet.getRange(1, 1, 1, FOLLOW_UP_QUEUE_HEADERS.length).setFontWeight('bold');
  sheet.setFrozenRows(1);
  return {
    sheet: sheet,
    created: created,
    activeLeadCount: items.length,
    urgentCount: items.filter(function (item) { return item.urgent; }).length
  };
}

/**
 * Owner-run action to refresh the FollowUpQueue tab from current Bookings rows.
 * Never mutates Bookings rows or affects doPost().
 */
function refreshFollowUpQueue(targetSpreadsheetId) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const spreadsheet = SpreadsheetApp.openById(resolveWorkbookId_(targetSpreadsheetId));
    const bookings = spreadsheet.getSheetByName(CONFIG.SHEET_NAME);
    if (!bookings) throw new Error('Bookings tab not found: ' + CONFIG.SHEET_NAME);

    const lastCol = bookings.getLastColumn();
    const lastRow = bookings.getLastRow();
    const bookingHeaders = lastCol > 0
      ? bookings.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h == null ? '' : h).trim(); })
      : [];
    const bookingRows = lastRow > 1
      ? bookings.getRange(2, 1, lastRow - 1, lastCol).getValues()
      : [];

    const result = ensureFollowUpQueueTab_(spreadsheet, bookingHeaders, bookingRows, Date.now());
    SpreadsheetApp.flush();
    const summary = {
      created: result.created,
      activeLeadCount: result.activeLeadCount,
      urgentCount: result.urgentCount
    };
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Adds a lightweight owner-operated menu inside the bound Bookings spreadsheet.
 * Safe no-op in web-app and non-UI test executions.
 */
function onOpen() {
  if (typeof SpreadsheetApp === 'undefined' || typeof SpreadsheetApp.getUi !== 'function') return;
  try {
    SpreadsheetApp.getUi()
      .createMenu('Tarteel House CRM')
      .addItem('Refresh Follow-Up Queue', 'refreshFollowUpQueue')
      .addItem('Preview Daily Digest (Logs Only)', 'previewDailyBusinessDigest')
      .addItem('Audit Bookings Sheet (Read-Only)', 'auditBookingsSheetMigration')
      .addToUi();
  } catch (uiError) {
    // Ignore when executed outside an interactive spreadsheet session.
  }
}
