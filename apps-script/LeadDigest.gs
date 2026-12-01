/**
 * Tarteel House — Privacy-safe Daily Business Intelligence Digest.
 *
 * Fail-closed design: sends ZERO emails unless Script Property
 * TH_DAILY_DIGEST_ENABLED is explicitly set to "true" AND the owner installs
 * the daily time-driven trigger via enableDailyDigest() / installDailyDigestTrigger().
 *
 * Privacy rule: emails ONLY CONFIG.NOTIFICATION_EMAIL (internal staff) and
 * NEVER includes parent names, child names, parent emails, WhatsApp numbers,
 * cities, or free-text notes. Actionable rows are referenced by Sheet row
 * number + age + language + country + direct link to the restricted workbook.
 */

const DAILY_DIGEST_POLICY = {
  enabledProperty: 'TH_DAILY_DIGEST_ENABLED',
  lastSentDateProperty: 'TH_DAILY_DIGEST_LAST_SENT_DATE',
  timezone: 'Europe/Madrid',
  overdueContactHours: 12,
  capacityWarningThreshold: 2,
  minRemainingQuota: 15,
  triggerHour: 8
};

function parseIsoOrDate_(value) {
  if (value instanceof Date) {
    return Number.isFinite(value.getTime()) ? value : null;
  }
  const raw = String(value == null ? '' : value).trim();
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? new Date(ms) : null;
}

function formatMadridDate_(ms) {
  if (typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function') {
    return Utilities.formatDate(new Date(ms), DAILY_DIGEST_POLICY.timezone, 'yyyy-MM-dd');
  }
  return new Date(ms).toISOString().slice(0, 10);
}

function rowToObject_(headers, values) {
  const obj = {};
  (headers || []).forEach(function (header, index) {
    const key = String(header == null ? '' : header).trim();
    if (!key || Object.prototype.hasOwnProperty.call(obj, key)) return;
    obj[key] = values[index];
  });
  return obj;
}

function incrementCount_(map, key) {
  const label = key || 'Unspecified';
  map[label] = (map[label] || 0) + 1;
}

function formatCountSummary_(map) {
  const keys = Object.keys(map).sort(function (a, b) {
    return map[b] - map[a] || a.localeCompare(b);
  });
  if (keys.length === 0) return 'None';
  return keys.map(function (k) { return k + ': ' + map[k]; }).join(', ');
}

function formatPercent_(numerator, denominator) {
  if (!denominator || denominator <= 0) return 'Insufficient status data';
  return Math.round((numerator / denominator) * 1000) / 10 + '% (' + numerator + '/' + denominator + ')';
}

/**
 * Pure report builder used by both previewDailyBusinessDigest() and
 * sendDailyBusinessDigest(). Emits zero PII.
 */
function buildDailyBusinessDigest_(bookingHeaders, bookingRows, capacityRows, nowMs, workbookUrl) {
  const now = typeof nowMs === 'number' ? nowMs : Date.now();
  const todayStr = formatMadridDate_(now);
  const cutoff24h = now - 24 * 3600 * 1000;
  const cutoff7d = now - 7 * 24 * 3600 * 1000;
  const cutoff30d = now - 30 * 24 * 3600 * 1000;

  const stageCounts = {};
  CRM_STATUS_VALUES.forEach(function (stage) { stageCounts[stage] = 0; });

  const newLast24h = [];
  const awaitingContact = [];
  const overdueContact = [];
  const scheduledTrials = [];
  const awaitingFollowUp = [];
  const enrolledLast7d = [];
  const enrolledLast30d = [];
  const languageCounts = {};
  const countryCounts = {};
  const sourceCounts = {};
  const packageCounts = {};
  const lostReasonCounts = {};

  let genuineCount = 0;
  let testOrInternalCount = 0;
  let blankHistoricalStatusCount = 0;

  (bookingRows || []).forEach(function (rawValues, index) {
    const rowNumber = index + 2;
    const hasContent = rawValues.some(function (cell) {
      return String(cell == null ? '' : cell).trim() !== '';
    });
    if (!hasContent) return;

    const record = rowToObject_(bookingHeaders, rawValues);
    if (isTestOrInternalRow_(record)) {
      testOrInternalCount += 1;
      stageCounts['Test / Internal'] = (stageCounts['Test / Internal'] || 0) + 1;
      return;
    }

    genuineCount += 1;
    const rawStatus = String(record.status == null ? '' : record.status).trim();
    if (!rawStatus) blankHistoricalStatusCount += 1;
    const status = normalizeCrmStatus_(rawStatus);
    stageCounts[status] = (stageCounts[status] || 0) + 1;

    const language = normalizeSessionLanguage_(record.session_language);
    const country = String(record.country || '').trim() || 'Unspecified';
    const ageBand = childAgeBand_(record.child_age);
    const source = String(record.lead_source_override || record.heard_about || '').trim() || 'Not recorded';
    const pkg = String(record.package_selected || '').trim();
    const rawLostReason = String(record.lost_reason || '').trim();
    const createdAt = parseIsoOrDate_(record.timestamp);
    const followUpDate = parseIsoOrDate_(record.follow_up_date);
    const trialDate = parseIsoOrDate_(record.trial_date);
    const enrolledDate = parseIsoOrDate_(record.enrolled_date);
    const ageHours = createdAt ? Math.max(0, Math.floor((now - createdAt.getTime()) / 3600000)) : null;

    incrementCount_(languageCounts, language);
    incrementCount_(countryCounts, country);
    incrementCount_(sourceCounts, source);
    if (pkg) incrementCount_(packageCounts, pkg);
    if (status === 'Lost' && rawLostReason) {
      // Allow only predefined dropdown labels in the zero-PII digest.
      const safeReason = CRM_LOST_REASONS.indexOf(rawLostReason) !== -1 ? rawLostReason : 'Other';
      incrementCount_(lostReasonCounts, safeReason);
    }

    const pointer = {
      row: rowNumber,
      ageHours: ageHours,
      language: language,
      country: country,
      ageBand: ageBand,
      status: status,
      rawStatusBlank: !rawStatus,
      assignedTeacher: String(record.assigned_teacher || '').trim() || 'Unassigned',
      trialDate: trialDate ? formatMadridDate_(trialDate.getTime()) : '',
      followUpDate: followUpDate ? formatMadridDate_(followUpDate.getTime()) : '',
      trialPassed: false
    };

    if (createdAt && createdAt.getTime() >= cutoff24h) {
      newLast24h.push(pointer);
    }

    if (status === 'New Lead') {
      awaitingContact.push(pointer);
      if (ageHours !== null && ageHours >= DAILY_DIGEST_POLICY.overdueContactHours) {
        overdueContact.push(pointer);
      }
    } else if (status === 'Contacted') {
      if (pointer.followUpDate && pointer.followUpDate <= todayStr) {
        awaitingFollowUp.push(pointer);
      }
    } else if (status === 'Trial Scheduled') {
      if (pointer.trialDate && pointer.trialDate < todayStr) {
        pointer.trialPassed = true;
        awaitingFollowUp.push(pointer);
      } else {
        scheduledTrials.push(pointer);
      }
    } else if (status === 'Trial Completed' || status === 'Follow-up Required') {
      const due = !pointer.followUpDate || pointer.followUpDate <= todayStr;
      if (due) awaitingFollowUp.push(pointer);
    } else if (status === 'Enrolled') {
      if (enrolledDate && enrolledDate.getTime() >= cutoff7d) enrolledLast7d.push(pointer);
      if (enrolledDate && enrolledDate.getTime() >= cutoff30d) enrolledLast30d.push(pointer);
    }
  });

  const capacity = evaluateTeacherCapacity_(capacityRows, DAILY_DIGEST_POLICY.capacityWarningThreshold);

  const trialsReached = (stageCounts['Trial Scheduled'] || 0) + (stageCounts['Trial Completed'] || 0) +
    (stageCounts['Follow-up Required'] || 0) + (stageCounts['Enrolled'] || 0);
  const completedOutcomes = (stageCounts['Trial Completed'] || 0) +
    (stageCounts['Follow-up Required'] || 0) + (stageCounts['Enrolled'] || 0);
  const closedOutcomes = (stageCounts['Enrolled'] || 0) + (stageCounts['Lost'] || 0);

  const lines = [
    'Tarteel House — Daily Business Intelligence Digest (' + todayStr + ', ' + DAILY_DIGEST_POLICY.timezone + ')',
    '====================================================================',
    'Privacy notice: Internal aggregate summary only (no parent/child PII).',
    workbookUrl ? 'Open Bookings Sheet: ' + workbookUrl : '',
    '',
    '1. NEW INQUIRIES (LAST 24 HOURS): ' + newLast24h.length,
    newLast24h.length
      ? newLast24h.map(function (p) {
          return '   - Row ' + p.row + ' | ' + p.language + ' | ' + p.country + ' | Ages ' + p.ageBand + ' | ' + p.status;
        }).join('\n')
      : '   - No new genuine inquiries in the last 24 hours.',
    '',
    '2. LEADS AWAITING FIRST CONTACT: ' + awaitingContact.length + ' (Overdue >' + DAILY_DIGEST_POLICY.overdueContactHours + 'h: ' + overdueContact.length + (blankHistoricalStatusCount ? '; Legacy blank status: ' + blankHistoricalStatusCount : '') + ')',
    overdueContact.length
      ? overdueContact.map(function (p) {
          return '   - [OVERDUE ' + p.ageHours + 'h] Row ' + p.row + ' | ' + p.language + ' | ' + p.country + ' | Ages ' + p.ageBand + (p.rawStatusBlank ? ' (status blank)' : '');
        }).join('\n')
      : '   - No leads overdue past ' + DAILY_DIGEST_POLICY.overdueContactHours + ' hours.',
    '',
    '3. SCHEDULED TRIALS: ' + scheduledTrials.length,
    scheduledTrials.length
      ? scheduledTrials.map(function (p) {
          return '   - Row ' + p.row + ' | Trial: ' + (p.trialDate || 'date not entered') + ' | Teacher: ' + p.assignedTeacher + ' | ' + p.language;
        }).join('\n')
      : '   - No active Trial Scheduled rows.',
    '',
    '4. COMPLETED TRIALS / FOLLOW-UPS DUE: ' + awaitingFollowUp.length,
    awaitingFollowUp.length
      ? awaitingFollowUp.map(function (p) {
          const prefix = p.trialPassed ? '[TRIAL PASSED ' + p.trialDate + '] ' : '';
          return '   - ' + prefix + 'Row ' + p.row + ' | ' + p.status + ' | Follow-up: ' + (p.followUpDate || 'unset') + ' | Teacher: ' + p.assignedTeacher;
        }).join('\n')
      : '   - No completed trials or follow-ups currently overdue.',
    '',
    '5. PAID ENROLLMENTS:',
    '   - Total Enrolled: ' + (stageCounts['Enrolled'] || 0) + ' | Last 7d: ' + enrolledLast7d.length + ' | Last 30d: ' + enrolledLast30d.length,
    '   - Packages recorded: ' + formatCountSummary_(packageCounts),
    '',
    '6. TEACHER CAPACITY & BOTTLENECK WARNINGS:',
    capacity.warnings.length
      ? capacity.warnings.map(function (w) { return '   - WARNING: ' + w; }).join('\n')
      : '   - All configured teachers and languages have >' + DAILY_DIGEST_POLICY.capacityWarningThreshold + ' weekly slots open.',
    '',
    '7. CONVERSION & DEMAND SNAPSHOT (Genuine leads: ' + genuineCount + '; Excluded test/internal: ' + testOrInternalCount + '):',
    '   - Trial booking rate (Trials reached / Genuine leads): ' + formatPercent_(trialsReached, genuineCount),
    '   - Trial-to-enrolled rate (Enrolled / Completed+Follow-up+Enrolled): ' + formatPercent_(stageCounts['Enrolled'] || 0, completedOutcomes),
    '   - Closed win rate (Enrolled / Enrolled+Lost): ' + formatPercent_(stageCounts['Enrolled'] || 0, closedOutcomes),
    '   - Languages: ' + formatCountSummary_(languageCounts),
    '   - Countries: ' + formatCountSummary_(countryCounts),
    '   - Acquisition sources: ' + formatCountSummary_(sourceCounts),
    Object.keys(lostReasonCounts).length
      ? '   - Lost reasons recorded: ' + formatCountSummary_(lostReasonCounts)
      : ''
  ].filter(function (line) { return line !== ''; });

  return {
    date: todayStr,
    subject: 'Tarteel House Daily Digest (' + todayStr + ') — ' + newLast24h.length + ' new, ' + overdueContact.length + ' overdue',
    body: lines.join('\n'),
    metrics: {
      genuineCount: genuineCount,
      testOrInternalCount: testOrInternalCount,
      blankHistoricalStatusCount: blankHistoricalStatusCount,
      newLast24h: newLast24h.length,
      awaitingContact: awaitingContact.length,
      overdueContact: overdueContact.length,
      scheduledTrials: scheduledTrials.length,
      awaitingFollowUp: awaitingFollowUp.length,
      enrolledTotal: stageCounts['Enrolled'] || 0,
      enrolledLast7d: enrolledLast7d.length,
      enrolledLast30d: enrolledLast30d.length,
      languageCounts: languageCounts,
      countryCounts: countryCounts,
      sourceCounts: sourceCounts,
      lostReasonCounts: lostReasonCounts,
      capacity: capacity
    }
  };
}

/**
 * Extracts only the top teacher rows from TeacherCapacity, stopping at the
 * first blank separator row or the "Language" summary section header.
 */
function extractTeacherCapacityRows_(cHeaders, cValues) {
  const capacityRows = [];
  for (let i = 0; i < (cValues || []).length; i++) {
    const row = cValues[i];
    const obj = rowToObject_(cHeaders, row);
    const name = String(obj.teacher_name == null ? '' : obj.teacher_name).trim();
    if (!name || name.toLowerCase() === 'language') break;
    capacityRows.push(obj);
  }
  return capacityRows;
}

function readDigestInputs_(targetSpreadsheetId) {
  const workbookId = resolveWorkbookId_(targetSpreadsheetId);
  const spreadsheet = SpreadsheetApp.openById(workbookId);
  const bookings = spreadsheet.getSheetByName(CONFIG.SHEET_NAME);
  if (!bookings) throw new Error('Bookings sheet not found: ' + CONFIG.SHEET_NAME);

  const bLastCol = bookings.getLastColumn();
  const bLastRow = bookings.getLastRow();
  const bookingHeaders = bLastCol > 0 ? bookings.getRange(1, 1, 1, bLastCol).getValues()[0] : [];
  const bookingRows = bLastRow > 1 ? bookings.getRange(2, 1, bLastRow - 1, bLastCol).getValues() : [];

  let capacityRows = [];
  const capacitySheet = spreadsheet.getSheetByName(CAPACITY_SHEET_NAME);
  if (capacitySheet && capacitySheet.getLastRow() > 1 && capacitySheet.getLastColumn() > 0) {
    const cHeaders = capacitySheet.getRange(1, 1, 1, capacitySheet.getLastColumn()).getValues()[0];
    const cValues = capacitySheet.getRange(2, 1, capacitySheet.getLastRow() - 1, capacitySheet.getLastColumn()).getValues();
    capacityRows = extractTeacherCapacityRows_(cHeaders, cValues);
  }

  return {
    bookingHeaders: bookingHeaders,
    bookingRows: bookingRows,
    capacityRows: capacityRows,
    workbookUrl: 'https://docs.google.com/spreadsheets/d/' + workbookId + '/edit'
  };
}

/**
 * Read-only preview of today's digest. Sends zero emails and performs zero writes.
 */
function previewDailyBusinessDigest(targetSpreadsheetId) {
  const inputs = readDigestInputs_(targetSpreadsheetId);
  const digest = buildDailyBusinessDigest_(
    inputs.bookingHeaders,
    inputs.bookingRows,
    inputs.capacityRows,
    Date.now(),
    inputs.workbookUrl
  );
  console.log(digest.subject + '\n\n' + digest.body);
  return digest;
}

/**
 * Sends the daily internal BI digest to CONFIG.NOTIFICATION_EMAIL only if:
 * 1) Script Property TH_DAILY_DIGEST_ENABLED === "true" (fail-closed default)
 * 2) Today's digest (Europe/Madrid) has not already been sent (duplicate guard)
 * 3) MailApp daily quota remains safely above DAILY_DIGEST_POLICY.minRemainingQuota
 */
function sendDailyBusinessDigest() {
  const props = PropertiesService.getScriptProperties();
  const enabled = String(props.getProperty(DAILY_DIGEST_POLICY.enabledProperty) || '').trim().toLowerCase() === 'true';
  if (!enabled) {
    return { sent: false, reason: 'disabled' };
  }

  const now = Date.now();
  const todayStr = formatMadridDate_(now);
  const lastSent = String(props.getProperty(DAILY_DIGEST_POLICY.lastSentDateProperty) || '').trim();
  if (lastSent === todayStr) {
    return { sent: false, reason: 'already_sent_today', date: todayStr };
  }

  const quota = MailApp.getRemainingDailyQuota();
  if (typeof quota !== 'number' || !Number.isFinite(quota) || quota < DAILY_DIGEST_POLICY.minRemainingQuota) {
    return { sent: false, reason: 'low_quota', remainingQuota: quota };
  }

  const inputs = readDigestInputs_();
  const digest = buildDailyBusinessDigest_(
    inputs.bookingHeaders,
    inputs.bookingRows,
    inputs.capacityRows,
    now,
    inputs.workbookUrl
  );

  // Record sent date before MailApp to fail safe against duplicate delivery if retried.
  props.setProperty(DAILY_DIGEST_POLICY.lastSentDateProperty, todayStr);
  try {
    MailApp.sendEmail({
      to: CONFIG.NOTIFICATION_EMAIL,
      subject: digest.subject,
      body: digest.body
    });
  } catch (mailError) {
    props.deleteProperty(DAILY_DIGEST_POLICY.lastSentDateProperty);
    throw mailError;
  }
  return { sent: true, date: digest.date, metrics: digest.metrics };
}

/**
 * Explicit owner helper to install ONE daily time-driven trigger at ~08:00
 * Europe/Madrid without affecting retryFailedNotifications or any other trigger.
 */
function installDailyDigestTrigger() {
  const existing = ScriptApp.getProjectTriggers().filter(function (trigger) {
    return trigger.getHandlerFunction() === 'sendDailyBusinessDigest';
  });
  if (existing.length > 0) return { created: false, triggerCount: existing.length };
  const builder = ScriptApp.newTrigger('sendDailyBusinessDigest')
    .timeBased()
    .everyDays(1)
    .atHour(DAILY_DIGEST_POLICY.triggerHour);
  if (typeof builder.inTimezone === 'function') {
    builder.inTimezone(DAILY_DIGEST_POLICY.timezone);
  }
  builder.create();
  return { created: true, triggerCount: 1, timezone: DAILY_DIGEST_POLICY.timezone, hour: DAILY_DIGEST_POLICY.triggerHour };
}

/**
 * Explicit owner rollback helper: removes only sendDailyBusinessDigest triggers.
 */
function removeDailyDigestTrigger() {
  let removed = 0;
  ScriptApp.getProjectTriggers().forEach(function (trigger) {
    if (trigger.getHandlerFunction() === 'sendDailyBusinessDigest') {
      ScriptApp.deleteTrigger(trigger);
      removed += 1;
    }
  });
  return { removed: removed };
}

/**
 * Owner-authorized activation helper: sets TH_DAILY_DIGEST_ENABLED="true" and
 * ensures exactly one 08:00 Europe/Madrid trigger exists (preserving all other triggers).
 */
function enableDailyDigest() {
  PropertiesService.getScriptProperties().setProperty(DAILY_DIGEST_POLICY.enabledProperty, 'true');
  const triggerResult = installDailyDigestTrigger();
  const health = getDailyDigestHealth();
  return { enabled: true, trigger: triggerResult, health: health };
}

/**
 * Owner rollback helper: sets TH_DAILY_DIGEST_ENABLED="false" and removes
 * only sendDailyBusinessDigest triggers. Leaves retryFailedNotifications intact.
 */
function disableDailyDigest() {
  PropertiesService.getScriptProperties().setProperty(DAILY_DIGEST_POLICY.enabledProperty, 'false');
  const removed = removeDailyDigestTrigger();
  const health = getDailyDigestHealth();
  return { enabled: false, removed: removed.removed, health: health };
}

/**
 * Read-only status check for the daily digest and preserved recovery trigger.
 */
function getDailyDigestHealth() {
  const props = PropertiesService.getScriptProperties();
  const triggers = ScriptApp.getProjectTriggers();
  const digestTriggers = triggers.filter(function (t) { return t.getHandlerFunction() === 'sendDailyBusinessDigest'; }).length;
  const recoveryTriggers = triggers.filter(function (t) { return t.getHandlerFunction() === 'retryFailedNotifications'; }).length;
  const health = {
    enabled: String(props.getProperty(DAILY_DIGEST_POLICY.enabledProperty) || '').trim().toLowerCase() === 'true',
    lastSentDate: String(props.getProperty(DAILY_DIGEST_POLICY.lastSentDateProperty) || ''),
    digestTriggers: digestTriggers,
    recoveryTriggers: recoveryTriggers,
    remainingQuota: MailApp.getRemainingDailyQuota(),
    timezone: DAILY_DIGEST_POLICY.timezone,
    targetHour: DAILY_DIGEST_POLICY.triggerHour
  };
  console.log(JSON.stringify(health, null, 2));
  return health;
}
