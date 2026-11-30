/**
 * Tarteel House — Lightweight CRM & Teacher Capacity operations.
 *
 * Strictly additive, owner-operated setup and reporting helpers for the
 * restricted Bookings workbook. None of these functions are called by doPost()
 * and none modify existing customer rows or booking intake behavior.
 *
 * Deployment note: Do NOT run setupCrmAndCapacitySheets() on production until
 * the owner has reviewed auditBookingsSheetMigration() output and approved
 * adding the four operational CRM columns and TeacherCapacity / PipelineSummary tabs.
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

const CRM_EXTRA_HEADERS = [
  'trial_date',
  'package_selected',
  'enrolled_date',
  'lead_source_override'
];

const CRM_ACCEPTING_TRIALS_VALUES = [
  'Yes',
  'Limited',
  'Waitlist',
  'Paused'
];

const CAPACITY_SHEET_NAME = 'TeacherCapacity';
const PIPELINE_SHEET_NAME = 'PipelineSummary';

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
    const configured = capRaw !== '' && Number.isFinite(Number(capRaw));
    const capacity = configured ? Math.max(0, Number(capRaw)) : null;
    const active = activeRaw !== '' && Number.isFinite(Number(activeRaw)) ? Math.max(0, Number(activeRaw)) : 0;
    const remaining = configured ? Math.max(0, capacity - active) : null;
    const openTrials = trialRaw !== '' && Number.isFinite(Number(trialRaw)) ? Math.max(0, Number(trialRaw)) : null;
    const accepting = String(row.accepting_trials || '').trim() || (configured ? 'Yes' : 'Unconfirmed');

    if (configured) configuredCount += 1;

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
      active_weekly_lessons: configured ? active : null,
      remaining_weekly_slots: remaining,
      accepting_trials: accepting,
      open_trial_slots_this_week: openTrials
    });
  });

  const warnings = [];
  if (configuredCount === 0) {
    warnings.push('Teacher capacity is not yet configured in the TeacherCapacity tab.');
  } else {
    Object.keys(languageStats).forEach(function (lang) {
      const stat = languageStats[lang];
      if (stat.totalTeachers === 0) return;
      if (stat.configuredTeachers === 0) {
        warnings.push(lang + ': capacity unconfirmed (' + stat.totalTeachers + ' teacher(s) without weekly slot numbers).');
      } else if (stat.remainingSlots <= threshold) {
        warnings.push(lang + ' bottleneck: only ' + stat.remainingSlots + ' weekly slot(s) remaining across ' + stat.configuredTeachers + ' configured teacher(s).');
      }
    });
    teachers.forEach(function (teacher) {
      if (teacher.configured && teacher.remaining_weekly_slots <= 1) {
        warnings.push(teacher.teacher_name + ': ' + teacher.remaining_weekly_slots + ' weekly slot(s) remaining (' + teacher.accepting_trials + ').');
      }
    });
  }

  return {
    configured: configuredCount > 0,
    configuredCount: configuredCount,
    totalTeachers: teachers.length,
    teachers: teachers,
    languages: languageStats,
    warnings: warnings
  };
}

/**
 * Read-only pre-migration audit of the configured Bookings workbook.
 * Safe to run from the Apps Script editor at any time; performs zero writes.
 */
function auditBookingsSheetMigration() {
  const spreadsheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const bookings = spreadsheet.getSheetByName(CONFIG.SHEET_NAME);
  if (!bookings) {
    const missing = { ok: false, error: 'Bookings sheet not found: ' + CONFIG.SHEET_NAME };
    console.log(JSON.stringify(missing, null, 2));
    return missing;
  }
  const lastCol = bookings.getLastColumn();
  const lastRow = bookings.getLastRow();
  const headers = lastCol > 0 ? bookings.getRange(1, 1, 1, lastCol).getValues()[0] : [];
  const duplicates = detectHeaderDuplicates_(headers);
  const missingCrmHeaders = CRM_EXTRA_HEADERS.filter(function (name) {
    return headers.indexOf(name) === -1;
  });
  const report = {
    ok: duplicates.length === 0,
    bookingsRows: Math.max(0, lastRow - 1),
    headerCount: headers.length,
    duplicateHeaders: duplicates,
    missingCrmHeaders: missingCrmHeaders,
    hasTeacherCapacityTab: Boolean(spreadsheet.getSheetByName(CAPACITY_SHEET_NAME)),
    hasPipelineSummaryTab: Boolean(spreadsheet.getSheetByName(PIPELINE_SHEET_NAME))
  };
  console.log(JSON.stringify(report, null, 2));
  return report;
}

/**
 * Explicit owner-approved setup for the Lightweight CRM & Teacher Capacity tabs.
 * Non-destructive: preserves every existing booking row and refuses to run if
 * duplicate headers exist on the Bookings tab.
 */
function setupCrmAndCapacitySheets() {
  const spreadsheet = SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID);
  const bookings = spreadsheet.getSheetByName(CONFIG.SHEET_NAME);
  if (!bookings) throw new Error('Bookings tab not found: ' + CONFIG.SHEET_NAME);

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

  const missingHeaders = CRM_EXTRA_HEADERS.filter(function (name) {
    return existingHeaders.indexOf(name) === -1;
  });
  if (missingHeaders.length > 0) {
    const startCol = existingHeaders.length + 1;
    bookings.getRange(1, startCol, 1, missingHeaders.length).setValues([missingHeaders]).setFontWeight('bold');
  }

  const updatedHeaders = bookings.getRange(1, 1, 1, bookings.getLastColumn()).getValues()[0];
  applyBookingsCrmValidation_(bookings, updatedHeaders);

  const capacitySheet = ensureTeacherCapacityTab_(spreadsheet);
  const pipelineSheet = ensurePipelineSummaryTab_(spreadsheet, updatedHeaders);
  SpreadsheetApp.flush();

  return {
    addedHeaders: missingHeaders,
    teacherCapacityCreated: capacitySheet.created,
    pipelineSummaryCreated: pipelineSheet.created
  };
}

function applyBookingsCrmValidation_(sheet, headers) {
  if (typeof SpreadsheetApp === 'undefined' || !SpreadsheetApp.newDataValidation) return;
  const maxRows = 1000;
  const rules = [
    { header: 'status', values: CRM_STATUS_VALUES },
    { header: 'assigned_teacher', values: CRM_TEACHERS.map(function (t) { return t.name; }) },
    { header: 'package_selected', values: CRM_PACKAGES }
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
      '=IF(ISNUMBER(C' + rowNum + '),MAX(0,C' + rowNum + '-N(D' + rowNum + ')),"")',
      '',
      '',
      'Enter confirmed weekly_slot_capacity and active_weekly_lessons manually.'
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

  // Language capacity summary block (rows 8-12) using native spreadsheet formulas.
  const langSummary = [
    ['Language', 'Teachers', 'Remaining Weekly Slots', 'Bottleneck Watch (<=2 slots)'],
    ['English', '=COUNTIF(B2:B5,"*English*")', '=SUMIF(B2:B5,"*English*",E2:E5)', '=IF(COUNTIFS(B2:B5,"*English*",C2:C5,">0")=0,"UNCONFIRMED",IF(C9<=2,"BOTTLENECK","OK"))'],
    ['Arabic', '=COUNTIF(B2:B5,"*Arabic*")', '=SUMIF(B2:B5,"*Arabic*",E2:E5)', '=IF(COUNTIFS(B2:B5,"*Arabic*",C2:C5,">0")=0,"UNCONFIRMED",IF(C10<=2,"BOTTLENECK","OK"))'],
    ['Turkish', '=COUNTIF(B2:B5,"*Turkish*")', '=SUMIF(B2:B5,"*Turkish*",E2:E5)', '=IF(COUNTIFS(B2:B5,"*Turkish*",C2:C5,">0")=0,"UNCONFIRMED",IF(C11<=2,"BOTTLENECK","OK"))'],
    ['Persian', '=COUNTIF(B2:B5,"*Persian*")', '=SUMIF(B2:B5,"*Persian*",E2:E5)', '=IF(COUNTIFS(B2:B5,"*Persian*",C2:C5,">0")=0,"UNCONFIRMED",IF(C12<=2,"BOTTLENECK","OK"))']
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
  const statusCol = columnLetter_(bookingHeaders.indexOf('status') + 1);
  const langCol = columnLetter_(bookingHeaders.indexOf('session_language') + 1);
  const pkgCol = columnLetter_(bookingHeaders.indexOf('package_selected') + 1);
  const b = CONFIG.SHEET_NAME;

  const summaryRows = [
    ['Pipeline Stage', 'Count'],
    ['New Lead (incl. legacy blank)', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"New Lead")+COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"New lead")'],
    ['Contacted', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Contacted")'],
    ['Trial Scheduled', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Trial Scheduled")'],
    ['Trial Completed', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Trial Completed")'],
    ['Follow-up Required', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Follow-up Required")'],
    ['Enrolled', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Enrolled")'],
    ['Lost', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Lost")'],
    ['Test / Internal (Excluded)', '=COUNTIF(' + b + '!' + statusCol + '2:' + statusCol + ',"Test / Internal")'],
    ['', ''],
    ['Genuine Language Demand (Excl. Test / Internal)', 'Count'],
    ['English', '=COUNTIFS(' + b + '!' + langCol + '2:' + langCol + ',"english",' + b + '!' + statusCol + '2:' + statusCol + ',"<>Test / Internal")'],
    ['Persian', '=COUNTIFS(' + b + '!' + langCol + '2:' + langCol + ',"persian",' + b + '!' + statusCol + '2:' + statusCol + ',"<>Test / Internal")'],
    ['Turkish', '=COUNTIFS(' + b + '!' + langCol + '2:' + langCol + ',"turkish",' + b + '!' + statusCol + '2:' + statusCol + ',"<>Test / Internal")'],
    ['Arabic', '=COUNTIFS(' + b + '!' + langCol + '2:' + langCol + ',"arabic",' + b + '!' + statusCol + '2:' + statusCol + ',"<>Test / Internal")'],
    ['', ''],
    ['Enrolled Packages', 'Count'],
    ['Starter (6)', '=COUNTIF(' + b + '!' + pkgCol + '2:' + pkgCol + ',"Starter (6)")'],
    ['Steady (12)', '=COUNTIF(' + b + '!' + pkgCol + '2:' + pkgCol + ',"Steady (12)")'],
    ['Committed (25)', '=COUNTIF(' + b + '!' + pkgCol + '2:' + pkgCol + ',"Committed (25)")']
  ];

  sheet.getRange(1, 1, summaryRows.length, 2).setValues(summaryRows);
  sheet.getRange(1, 1, 1, 2).setFontWeight('bold');
  sheet.getRange(11, 1, 1, 2).setFontWeight('bold');
  sheet.getRange(17, 1, 1, 2).setFontWeight('bold');
  sheet.setFrozenRows(1);
  return { sheet: sheet, created: true };
}
