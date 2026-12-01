/**
 * Parent confirmation email and the founder's one-tap WhatsApp reply link.
 *
 * The confirmation is sent at most once for a newly saved booking, after the
 * founder notification. It is best effort: there is no retry queue, and a
 * failure never changes the acknowledgment the parent already received.
 *
 * Every word of the email is fixed in this file. No name, note or other
 * submitted value is placed in it, so the public form cannot be used to send
 * someone else's text to an arbitrary address. The existing new-request
 * budgets in AbuseProtection.gs bound how many can be sent.
 */
const PARENT_CONFIRMATION = {
  // Set to false to stop sending confirmations without changing anything else.
  enabled: true,
  // Leave this much of the daily mail quota for founder notifications and
  // their retries. Below it, the confirmation is recorded as "Not sent".
  minRemainingQuota: 20,
  replyTo: 'hello@tarteelhouse.com',
  senderName: 'Tarteel House',
  whatsappUrl: 'https://wa.me/34614494311',
  checklistUrl: 'https://www.tarteelhouse.com/blog/free-online-quran-trial-lesson-parent-checklist/'
};

// Wording follows docs/commercial-facts.md and the approved /fa/ and /tr/
// pages: a free 40-minute trial, contact normally within two days, no payment.
// Arabic-lesson requests receive the English email; the booking form itself
// is in English.
const PARENT_CONFIRMATION_COPY = {
  english: {
    lang: 'en',
    dir: 'ltr',
    subject: 'We have received your free trial request | Tarteel House',
    heading: 'Your request has been received',
    intro: 'Thank you for requesting a free trial lesson with Tarteel House.',
    stepsHeading: 'What happens next',
    steps: [
      'We read every request personally and match your child with a suitable teacher.',
      'We normally contact families on WhatsApp within two days to agree a day and time.',
      'The trial is a free 40-minute, one-to-one lesson, normally on Zoom or Google Meet. No payment and no commitment.'
    ],
    question: 'A question in the meantime? Reply to this email or message us on WhatsApp:',
    checklist: 'How to prepare for the trial lesson:',
    signoff: 'With warm regards,',
    footer: 'You are receiving this email because a free trial lesson was requested for this address at tarteelhouse.com. If that was not you, please reply to let us know.'
  },
  persian: {
    lang: 'fa',
    dir: 'rtl',
    subject: 'درخواست جلسه آزمایشی رایگان شما را دریافت کردیم | Tarteel House',
    heading: 'درخواست شما به دست ما رسید',
    intro: 'از اینکه برای فرزندتان جلسه آزمایشی رایگان Tarteel House را درخواست کردید، سپاسگزاریم.',
    stepsHeading: 'قدم‌های بعدی',
    steps: [
      'هر درخواست را خودمان می‌خوانیم و معلمی مناسب برای فرزندتان انتخاب می‌کنیم.',
      'برای هماهنگی روز و ساعت، معمولاً ظرف دو روز از طریق واتس‌اپ با شما تماس می‌گیریم.',
      'جلسه آزمایشی رایگان، ۴۰ دقیقه‌ای و یک‌به‌یک است و معمولاً در Zoom یا Google Meet برگزار می‌شود. بدون پرداخت و بدون تعهد.'
    ],
    question: 'اگر در این فاصله پرسشی دارید، به همین ایمیل پاسخ دهید یا در واتس‌اپ به فارسی پیام بدهید:',
    checklist: 'چگونه برای جلسه آزمایشی آماده شویم؟ (به انگلیسی):',
    signoff: 'با احترام،',
    footer: 'این ایمیل را دریافت کرده‌اید چون در tarteelhouse.com برای این نشانی، جلسه آزمایشی رایگان درخواست شده است. اگر این درخواست از طرف شما نبوده، لطفاً با پاسخ به همین ایمیل به ما اطلاع دهید.'
  },
  turkish: {
    lang: 'tr',
    dir: 'ltr',
    subject: 'Ücretsiz deneme dersi talebinizi aldık | Tarteel House',
    heading: 'Talebiniz bize ulaştı',
    intro: 'Tarteel House’tan ücretsiz deneme dersi talep ettiğiniz için teşekkür ederiz.',
    stepsHeading: 'Bundan sonra ne olacak?',
    steps: [
      'Her talebi kendimiz okuyor ve çocuğunuz için uygun bir öğretmen belirliyoruz.',
      'Gün ve saati birlikte belirlemek için genellikle iki gün içinde WhatsApp üzerinden sizinle iletişime geçeriz.',
      'Deneme dersi ücretsiz, 40 dakikalık ve birebirdir; genellikle Zoom veya Google Meet üzerinden yapılır. Ödeme yok, taahhüt yok.'
    ],
    question: 'Bu arada bir sorunuz olursa bu e-postayı yanıtlayabilir veya WhatsApp’tan Türkçe yazabilirsiniz:',
    checklist: 'Deneme dersine nasıl hazırlanılır? (İngilizce):',
    signoff: 'Saygılarımızla,',
    footer: 'Bu e-postayı, tarteelhouse.com üzerinden bu adres için ücretsiz deneme dersi talep edildiği için alıyorsunuz. Talep size ait değilse lütfen bu e-postayı yanıtlayarak bize bildirin.'
  }
};

// The founder's first WhatsApp message, pre-written in the family's language.
// It opens as a draft in WhatsApp and can be edited before sending.
const WHATSAPP_REPLY_COPY = {
  english: 'Hello {parent}, this is Tarteel House. Thank you for requesting a free 40-minute Qur\'an trial lesson for {child}. Which day and time would suit you this week?',
  persian: 'سلام {parent} عزیز، از Tarteel House پیام می‌دهیم. از درخواست جلسه آزمایشی رایگان ۴۰ دقیقه‌ای قرآن برای {child} سپاسگزاریم. این هفته چه روز و ساعتی برای شما مناسب است؟',
  turkish: 'Merhaba {parent}, Tarteel House’tan yazıyoruz. {child} için ücretsiz 40 dakikalık Kur’an deneme dersi talebiniz için teşekkür ederiz. Bu hafta hangi gün ve saat sizin için uygun olur?'
};

const WHATSAPP_REPLY_WITH_SCHEDULE_COPY = {
  english: 'Hello {parent}, this is Tarteel House. Thank you for requesting a free 40-minute Qur\'an trial lesson for {child}. I saw you prefer {schedule} — I can suggest two open times that fit your schedule. Which day and time would work best this week?',
  persian: 'سلام {parent} عزیز، از Tarteel House پیام می‌دهیم. از درخواست جلسه آزمایشی رایگان ۴۰ دقیقه‌ای قرآن برای {child} سپاسگزاریم. دیدم زمان ترجیحی شما {schedule} است؛ می‌توانم دو وقت آزاد متناسب با برنامه شما پیشنهاد بدهم. کدام روز و ساعت این هفته برای شما مناسب‌تر است؟',
  turkish: 'Merhaba {parent}, Tarteel House’tan yazıyoruz. {child} için ücretsiz 40 dakikalık Kur’an deneme dersi talebiniz için teşekkür ederiz. Tercih ettiğiniz zamanın {schedule} olduğunu gördük; programınıza uygun iki boş saat paylaşabiliriz. Bu hafta hangi gün ve saat sizin için en uygun olur?'
};

const WHATSAPP_DAY_LABELS = {
  english: { mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' },
  persian: { mon: 'دوشنبه', tue: 'سه‌شنبه', wed: 'چهارشنبه', thu: 'پنج‌شنبه', fri: 'جمعه', sat: 'شنبه', sun: 'یک‌شنبه' },
  turkish: { mon: 'Pzt', tue: 'Sal', wed: 'Çar', thu: 'Per', fri: 'Cum', sat: 'Cmt', sun: 'Paz' }
};

const WHATSAPP_TIME_LABELS = {
  english: { morning: 'mornings', afternoon: 'afternoons', evening: 'evenings' },
  persian: { morning: 'صبح‌ها', afternoon: 'بعدازظهرها', evening: 'عصر / شب' },
  turkish: { morning: 'sabahları', afternoon: 'öğleden sonraları', evening: 'akşamları' }
};

// Stage-aware WhatsApp follow-up templates in EN / FA / TR aligned strictly with
// docs/commercial-facts.md (no unconfigured payment providers, no discounts, no SLAs).
const WHATSAPP_STAGE_COPY = {
  follow_up_contact: {
    english: 'Hello {parent}, following up gently from Tarteel House about {child}\'s free 40-minute Qur\'an trial lesson. Would you still like us to suggest a couple of times for {schedule_or_week}?',
    persian: 'سلام {parent} عزیز، از Tarteel House پیگیر جلسه آزمایشی رایگان ۴۰ دقیقه‌ای قرآن برای {child} هستیم. آیا همچنان مایل هستید چند وقت مناسب برای {schedule_or_week} پیشنهاد بدهیم؟',
    turkish: 'Merhaba {parent}, Tarteel House’tan {child} için ücretsiz 40 dakikalık Kur’an deneme dersi hakkında nazikçe hatırlatma yapmak istedik. {schedule_or_week} birkaç uygun saat önermemizi ister misiniz?'
  },
  trial_reminder: {
    english: 'Hello {parent}, looking forward to {child}\'s free 40-minute Qur\'an trial lesson{trial_on}. We will meet live on Zoom or Google Meet — please let us know if you need any help joining beforehand.',
    persian: 'سلام {parent} عزیز، منتظر جلسه آزمایشی رایگان ۴۰ دقیقه‌ای قرآن برای {child}{trial_on} هستیم. کلاس به‌صورت زنده در Zoom یا Google Meet برگزار می‌شود؛ اگر پیش از جلسه برای اتصال به کمک نیاز داشتید حتماً به ما اطلاع دهید.',
    turkish: 'Merhaba {parent}, {child} için ücretsiz 40 dakikalık Kur’an deneme dersini{trial_on} heyecanla bekliyoruz. Dersimiz Zoom veya Google Meet üzerinden canlı yapılacaktır; öncesinde bağlantı konusunda desteğe ihtiyacınız olursa bize yazabilirsiniz.'
  },
  post_trial_offer: {
    english: 'Hello {parent}, thank you for joining {child}\'s free trial lesson with Tarteel House. How did {child} find the session? If you would like to continue 40-minute one-to-one lessons with the same dedicated teacher, our packages are Starter (6 lessons, €120), Steady (12 lessons, €220, up to 4 make-up lessons — most popular), or Committed (25 lessons, €400, up to 4 make-up lessons). Each package is valid for one year with no monthly subscription. Let me know which package fits best and I will share payment details and confirm {child}\'s weekly slot.',
    persian: 'سلام {parent} عزیز، از حضور شما و {child} در جلسه آزمایشی رایگان Tarteel House سپاسگزاریم. جلسه برای {child} چطور بود؟ اگر مایل به ادامه کلاس‌های یک‌به‌یک ۴۰ دقیقه‌ای با همان معلم ثابت هستید، بسته‌های ما عبارت‌اند از: Starter (۶ جلسه، ۱۲۰ یورو)، Steady (۱۲ جلسه، ۲۲۰ یورو، تا ۴ جلسه جبرانی — محبوب‌ترین انتخاب) و Committed (۲۵ جلسه، ۴۰۰ یورو، تا ۴ جلسه جبرانی). هر بسته یک سال اعتبار دارد و اشتراک ماهانه ندارد. هر بسته‌ای برایتان مناسب‌تر است بفرمایید تا اطلاعات پرداخت را ارسال کنیم و زمان هفتگی {child} را قطعی کنیم.',
    turkish: 'Merhaba {parent}, {child} ile Tarteel House ücretsiz deneme dersimize katıldığınız için teşekkür ederiz. {child} dersi nasıl buldu? Aynı öğretmenle 40 dakikalık birebir derslere devam etmek isterseniz paketlerimiz: Starter (6 ders, 120 €), Steady (12 ders, 220 €, 4 telafi dersine kadar — en çok tercih edilen) ve Committed (25 ders, 400 €, 4 telafi dersine kadar). Her paket bir yıl geçerlidir ve aylık abonelik yoktur. Sizin için uygun paketi paylaşmanız halinde ödeme bilgilerini gönderip {child} için haftalık ders saatini netleştirebiliriz.'
  }
};

const WHATSAPP_FALLBACK_WEEK = {
  english: 'this week',
  persian: 'این هفته',
  turkish: 'bu hafta için'
};

// Called only while the shared booking script lock is held. Rereads the saved
// row so request values cannot redirect or reword the email.
function attemptParentConfirmation_(sheet, headers, rowNumber, now) {
  const column = headers.indexOf('parent_confirmation_status') + 1;
  if (!PARENT_CONFIRMATION.enabled || !column) return 'skipped';
  const values = sheet.getRange(rowNumber, 1, 1, headers.length).getValues()[0];
  const saved = notificationRecord_(headers, values);
  // Only a new row is Pending. Legacy rows, retries of a settled booking and
  // an interrupted "Sending" are never emailed again.
  if (saved.parent_confirmation_status !== 'Pending') return 'skipped';

  const cell = sheet.getRange(rowNumber, column);
  const email = String(saved.email == null ? '' : saved.email).trim().replace(/^'(?=[=+\-@'])/, '');
  const timestamp = typeof now === 'number' && Number.isSafeInteger(now) ? now : Date.now();
  let quota = -1;
  try {
    quota = MailApp.getRemainingDailyQuota();
  } catch (quotaError) {
    quota = -1;
  }
  let hasBudget = false;
  if (isValidEmail_(email)) {
    try {
      hasBudget = hasParentConfirmationCapacity_(email, timestamp);
    } catch (budgetError) {
      hasBudget = false;
    }
  }
  if (!isValidEmail_(email) || !hasBudget || typeof quota !== 'number' || !Number.isFinite(quota) ||
      quota < PARENT_CONFIRMATION.minRemainingQuota) {
    cell.setValue('Not sent');
    SpreadsheetApp.flush();
    return 'not_sent';
  }

  // Durable claim before MailApp is called: if anything after this point is
  // uncertain, the row stays "Sending" and is not emailed twice.
  cell.setValue('Sending');
  SpreadsheetApp.flush();
  let reserved = false;
  try {
    reserved = reserveParentConfirmationCapacity_(email, timestamp);
  } catch (reserveError) {
    reserved = false;
  }
  if (!reserved) {
    cell.setValue('Not sent');
    SpreadsheetApp.flush();
    return 'not_sent';
  }
  let failed = false;
  try {
    MailApp.sendEmail(parentConfirmationMessage_(email, saved.session_language));
  } catch (mailError) {
    failed = true;
  }
  cell.setValue(failed ? 'Failed' : 'Sent');
  SpreadsheetApp.flush();
  return failed ? 'failed' : 'sent';
}

function parentConfirmationCopy_(sessionLanguage) {
  const key = String(sessionLanguage == null ? '' : sessionLanguage).trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(PARENT_CONFIRMATION_COPY, key) ?
    PARENT_CONFIRMATION_COPY[key] : PARENT_CONFIRMATION_COPY.english;
}

function parentConfirmationMessage_(email, sessionLanguage) {
  const copy = parentConfirmationCopy_(sessionLanguage);
  const text = [
    copy.heading,
    '',
    copy.intro,
    '',
    copy.stepsHeading,
    '1. ' + copy.steps[0],
    '2. ' + copy.steps[1],
    '3. ' + copy.steps[2],
    '',
    copy.question,
    PARENT_CONFIRMATION.whatsappUrl,
    '',
    copy.checklist,
    PARENT_CONFIRMATION.checklistUrl,
    '',
    copy.signoff,
    'Tarteel House',
    '',
    copy.footer
  ].join('\n');

  const align = copy.dir === 'rtl' ? 'right' : 'left';
  const body = 'font-family:-apple-system,BlinkMacSystemFont,\'Segoe UI\',Roboto,Helvetica,Arial,sans-serif;' +
    'font-size:16px;line-height:1.65;color:#1a1814;';
  const link = 'color:#1f3a2e;text-decoration:underline;';
  const html =
    '<!doctype html>' +
    '<html lang="' + copy.lang + '" dir="' + copy.dir + '">' +
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;padding:0;background:#f5f1e8;">' +
    '<div style="max-width:34rem;margin:0 auto;padding:32px 24px;text-align:' + align + ';' + body + '">' +
      '<p style="margin:0 0 28px;font-family:Georgia,\'Times New Roman\',serif;font-size:18px;' +
        'letter-spacing:0.02em;color:#1f3a2e;" dir="ltr"><em>Tarteel</em> ' +
        '<span style="font-family:Helvetica,Arial,sans-serif;font-size:12px;letter-spacing:0.28em;">HOUSE</span></p>' +
      '<h1 style="margin:0 0 16px;font-family:Georgia,\'Times New Roman\',serif;font-weight:normal;' +
        'font-size:26px;line-height:1.25;color:#1a1814;">' + escapeHtml_(copy.heading) + '</h1>' +
      '<p style="margin:0 0 24px;">' + escapeHtml_(copy.intro) + '</p>' +
      '<p style="margin:0 0 8px;font-weight:600;color:#7a5a2e;">' + escapeHtml_(copy.stepsHeading) + '</p>' +
      '<ol style="margin:0 0 24px;padding-' + (copy.dir === 'rtl' ? 'right' : 'left') + ':22px;">' +
        copy.steps.map(function (step) {
          return '<li style="margin:0 0 8px;">' + escapeHtml_(step) + '</li>';
        }).join('') +
      '</ol>' +
      '<p style="margin:0 0 16px;">' + escapeHtml_(copy.question) + ' ' +
        '<a style="' + link + '" href="' + escapeHtml_(PARENT_CONFIRMATION.whatsappUrl) + '">WhatsApp</a></p>' +
      '<p style="margin:0 0 28px;">' + escapeHtml_(copy.checklist) + ' ' +
        '<a style="' + link + '" href="' + escapeHtml_(PARENT_CONFIRMATION.checklistUrl) + '" dir="ltr">tarteelhouse.com</a></p>' +
      '<p style="margin:0 0 28px;">' + escapeHtml_(copy.signoff) + '<br>Tarteel House</p>' +
      '<p style="margin:0;padding-top:16px;border-top:1px solid rgba(26,24,20,0.12);font-size:13px;' +
        'line-height:1.55;color:#5c5245;">' + escapeHtml_(copy.footer) + '</p>' +
    '</div></body></html>';

  return {
    to: email,
    subject: copy.subject,
    body: text,
    htmlBody: html,
    replyTo: PARENT_CONFIRMATION.replyTo,
    name: PARENT_CONFIRMATION.senderName
  };
}

// Country codes whose national numbers are written with a leading 0 at home
// and never with one internationally: Germany, France, Netherlands, Belgium,
// Sweden, Switzerland, Austria, United Kingdom, Ireland, Australia, Türkiye.
// Parents often keep that 0 after the country code (+32 0488 ...), which
// WhatsApp cannot open. Italy (39) is deliberately absent: its 0 is real.
const WHATSAPP_TRUNK_ZERO_CODES = ['353', '49', '33', '31', '32', '46', '41', '43', '44', '61', '90'];

// The number WhatsApp can open. The saved value is left exactly as submitted;
// only the link drops a stray 0 after one of the country codes above.
function whatsappLinkDigits_(value) {
  // Older rows may hold the 00 international prefix instead of a plus sign.
  let digits = String(value == null ? '' : value).replace(/[^0-9]/g, '').replace(/^00/, '');
  for (let index = 0; index < WHATSAPP_TRUNK_ZERO_CODES.length; index++) {
    const code = WHATSAPP_TRUNK_ZERO_CODES[index];
    if (digits.indexOf(code + '0') === 0) {
      digits = code + digits.slice(code.length + 1);
      break;
    }
  }
  return /^[1-9][0-9]{6,14}$/.test(digits) ? digits : '';
}

function whatsappLanguageKey_(sessionLanguage) {
  const key = String(sessionLanguage == null ? '' : sessionLanguage).trim().toLowerCase();
  if (key === 'persian' || key === 'farsi' || key === 'dari') return 'persian';
  if (key === 'turkish') return 'turkish';
  return 'english';
}

function formatPreferredSchedule_(daysRaw, timeRaw, langKey) {
  const dayMap = WHATSAPP_DAY_LABELS[langKey] || WHATSAPP_DAY_LABELS.english;
  const timeMap = WHATSAPP_TIME_LABELS[langKey] || WHATSAPP_TIME_LABELS.english;
  const separator = langKey === 'persian' ? '، ' : ', ';
  const days = String(daysRaw == null ? '' : daysRaw)
    .split(',')
    .map(function (item) { return item.trim().toLowerCase(); })
    .filter(function (item) { return Object.prototype.hasOwnProperty.call(dayMap, item); })
    .map(function (item) { return dayMap[item]; });
  const timeKey = String(timeRaw == null ? '' : timeRaw).trim().toLowerCase();
  const timeLabel = Object.prototype.hasOwnProperty.call(timeMap, timeKey) ? timeMap[timeKey] : '';
  if (days.length && timeLabel) return days.join(separator) + ' (' + timeLabel + ')';
  if (days.length) return days.join(separator);
  return timeLabel;
}

function formatWhatsappTrialDate_(value, langKey) {
  let iso = '';
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    iso = formatMadridDate_(value.getTime());
  } else {
    const raw = String(value == null ? '' : value).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) iso = raw;
  }
  if (!iso) return '';
  if (langKey === 'persian') return ' در تاریخ ' + iso;
  if (langKey === 'turkish') return ' (' + iso + ')';
  return ' on ' + iso;
}

function cleanWhatsappPlaceholder_(value) {
  return String(value == null ? '' : value)
    .replace(/^'(?=[=+\-@'])/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function stageKeyForCrmStatus_(status) {
  const normalized = typeof normalizeCrmStatus_ === 'function'
    ? normalizeCrmStatus_(status)
    : String(status == null ? '' : status).trim();
  if (normalized === 'New Lead') return 'first_contact';
  if (normalized === 'Contacted') return 'follow_up_contact';
  if (normalized === 'Trial Scheduled') return 'trial_reminder';
  if (normalized === 'Trial Completed' || normalized === 'Follow-up Required') return 'post_trial_offer';
  return '';
}

function whatsappStageDraft_(stageKey, saved) {
  if (!saved) return '';
  const langKey = whatsappLanguageKey_(saved.session_language);
  const parent = cleanWhatsappPlaceholder_(saved.parent_name);
  const child = cleanWhatsappPlaceholder_(saved.child_name);
  const schedule = formatPreferredSchedule_(saved.preferred_days, saved.preferred_time, langKey);
  let template = '';
  if (stageKey === 'first_contact') {
    template = schedule ? WHATSAPP_REPLY_WITH_SCHEDULE_COPY[langKey] : WHATSAPP_REPLY_COPY[langKey];
  } else if (Object.prototype.hasOwnProperty.call(WHATSAPP_STAGE_COPY, stageKey)) {
    template = WHATSAPP_STAGE_COPY[stageKey][langKey] || WHATSAPP_STAGE_COPY[stageKey].english;
  } else {
    return '';
  }
  const scheduleOrWeek = schedule
    ? (langKey === 'turkish' ? schedule + ' için' : schedule)
    : WHATSAPP_FALLBACK_WEEK[langKey];
  const trialOn = formatWhatsappTrialDate_(saved.trial_date, langKey);
  return template
    .split('{parent}').join(parent)
    .split('{child}').join(child)
    .split('{schedule}').join(schedule)
    .split('{schedule_or_week}').join(scheduleOrWeek)
    .split('{trial_on}').join(trialOn);
}

function whatsappStageLink_(stageKey, saved) {
  const digits = whatsappLinkDigits_(saved && saved.whatsapp);
  if (!digits) return '';
  const message = whatsappStageDraft_(stageKey, saved);
  if (!message) return '';
  return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message);
}

// A wa.me link that opens the family's chat with a first message drafted in
// their lesson language. Used inside the founder's notification email.
function whatsappReplyLink_(saved) {
  return whatsappStageLink_('first_contact', saved);
}
