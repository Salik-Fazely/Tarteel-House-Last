/* Tarteel House shared trial booking form controller (EN / FA / TR). */
(function (factory) {
  const bookingForm = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = bookingForm;
    return;
  }

  const start = () => bookingForm.init(window, document);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
}(function () {
  'use strict';

  const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const RESPONSE_ORIGIN_PATTERN = /^https:\/\/(?:[a-z0-9-]+-)?script\.googleusercontent\.com$/;
  const RESPONSE_TIMEOUT_MS = 30000;

  const LANG_MAP = {
    en: 'english',
    english: 'english',
    ar: 'arabic',
    arabic: 'arabic',
    tr: 'turkish',
    turkish: 'turkish',
    fa: 'persian',
    farsi: 'persian',
    dari: 'persian',
    persian: 'persian',
  };

  const COUNTRY_MAP = {
    germany: 'Germany',
    de: 'Germany',
    deutschland: 'Germany',
    france: 'France',
    fr: 'France',
    netherlands: 'Netherlands',
    nl: 'Netherlands',
    belgium: 'Belgium',
    be: 'Belgium',
    sweden: 'Sweden',
    se: 'Sweden',
    norway: 'Norway',
    no: 'Norway',
    denmark: 'Denmark',
    dk: 'Denmark',
    switzerland: 'Switzerland',
    ch: 'Switzerland',
    austria: 'Austria',
    at: 'Austria',
    'united kingdom': 'United Kingdom',
    uk: 'United Kingdom',
    gb: 'United Kingdom',
    ireland: 'Ireland',
    ie: 'Ireland',
    spain: 'Spain',
    es: 'Spain',
    italy: 'Italy',
    it: 'Italy',
    canada: 'Canada',
    ca: 'Canada',
    'united states': 'United States',
    'united states of america': 'United States',
    us: 'United States',
    usa: 'United States',
    australia: 'Australia',
    au: 'Australia',
    other: 'Other',
  };

  const COUNTRY_PHONE_PLACEHOLDERS = {
    Germany: '+49 170 000 0000',
    France: '+33 6 00 00 00 00',
    Netherlands: '+31 6 0000 0000',
    Belgium: '+32 470 00 00 00',
    Sweden: '+46 70 000 00 00',
    Norway: '+47 400 00 000',
    Denmark: '+45 20 00 00 00',
    Switzerland: '+41 79 000 00 00',
    Austria: '+43 660 000 0000',
    'United Kingdom': '+44 7700 000000',
    Ireland: '+353 85 000 0000',
    Spain: '+34 600 000 000',
    Italy: '+39 320 000 0000',
    Canada: '+1 (416) 000-0000',
    'United States': '+1 (555) 000-0000',
    Australia: '+61 400 000 000',
  };

  const COPY = {
    en: {
      successPath: '/success/',
      defaultSubmit: 'Request my free trial',
      sendingBtn: 'Sending...',
      sendingStatus: 'Sending your request. Please keep this page open.',
      timeoutStatus: 'We could not confirm receipt yet. Your details are still here. You can try again, or message us on WhatsApp to check your request.',
      successStatus: 'Your request has been received. Opening the next steps…',
      genericError: 'Your request could not be completed. Please try again.',
      chooseDayError: 'Please choose at least one preferred day.',
      whatsappError: 'Enter a WhatsApp number with its country code, for example +34 600 000 000.',
    },
    fa: {
      successPath: '/fa/success/',
      defaultSubmit: 'ثبت درخواست جلسه آزمایشی رایگان',
      sendingBtn: 'در حال ارسال...',
      sendingStatus: 'در حال ارسال درخواست شما. لطفاً این صفحه را باز نگه دارید.',
      timeoutStatus: 'هنوز نتوانستیم دریافت درخواست را تأیید کنیم. اطلاعات شما پاک نشده است؛ می‌توانید دوباره تلاش کنید یا در واتس‌اپ پیام بدهید.',
      successStatus: 'درخواست شما ثبت شد. در حال باز کردن صفحه بعدی…',
      genericError: 'ثبت درخواست انجام نشد. لطفاً دوباره تلاش کنید یا در واتس‌اپ به ما پیام دهید.',
      chooseDayError: 'لطفاً دست‌کم یک روز مناسب انتخاب کنید.',
      whatsappError: 'شماره واتس‌اپ را با کد کشور وارد کنید، مثلاً +49 170 000 0000.',
      errors: {
        retryConflict: 'درخواست اولیه شما پیش‌تر ثبت شده است و این تغییرات جدید ذخیره نشد. برای اصلاح جزئیات، لطفاً در واتس‌اپ به ما پیام دهید.',
        legacyRetry: 'درخواست اولیه شما پیش‌تر ثبت شده است، اما نتوانستیم این جزئیات را تطبیق دهیم. پیش از ارسال مجدد، لطفاً در واتس‌اپ به ما پیام دهید.',
        rateLimit: 'تعداد درخواست‌های جدید بیش از حد مجاز بوده است و این درخواست ذخیره نشد. لطفاً کمی بعد دوباره تلاش کنید یا در واتس‌اپ پیام دهید.',
        tooLarge: 'حجم اطلاعات واردشده بیش از حد مجاز است. لطفاً متن را کوتاه‌تر کنید و دوباره تلاش کنید.',
        invalidChars: 'یکی از فیلدها دارای نویسه‌های نامعتبر است. لطفاً اطلاعات را بررسی کنید و دوباره تلاش کنید.',
        invalidEmail: 'نشانی ایمیل معتبر نیست. لطفاً آن را بررسی کنید.',
        invalidWhatsapp: 'لطفاً یک شماره واتس‌اپ معتبر همراه با کد کشور وارد کنید.',
        consentRequired: 'تأیید رضایت حریم خصوصی الزامی است.',
        missingField: 'برخی از فیلدهای الزامی تکمیل نشده‌اند. لطفاً فرم را بررسی کنید و دوباره تلاش کنید.',
        invalidSelection: 'یکی از گزینه‌های انتخاب‌شده معتبر نیست. لطفاً فرم را بررسی کنید و دوباره تلاش کنید.',
        reloadRequired: 'تأیید درخواست ممکن نشد. لطفاً صفحه را دوباره بارگذاری کنید و فرم را ارسال نمایید.',
        temporaryFailure: 'در حال حاضر نتوانستیم درخواست شما را تکمیل کنیم. لطفاً دوباره تلاش کنید یا در واتس‌اپ به ما پیام دهید.',
      },
    },
    tr: {
      successPath: '/tr/success/',
      defaultSubmit: 'Ücretsiz deneme dersi isteyin',
      sendingBtn: 'Gönderiliyor...',
      sendingStatus: 'Başvurunuz gönderiliyor. Lütfen bu sayfayı açık tutunuz.',
      timeoutStatus: 'Başvurunun ulaştığını henüz doğrulayamadık. Bilgileriniz hâlâ burada; tekrar deneyebilir veya WhatsApp üzerinden bize yazabilirsiniz.',
      successStatus: 'Başvurunuz alındı. Sonraki adımlar açılıyor…',
      genericError: 'Başvurunuz tamamlanamadı. Lütfen tekrar deneyiniz veya WhatsApp’tan bize yazınız.',
      chooseDayError: 'Lütfen en az bir uygun gün seçiniz.',
      whatsappError: 'Lütfen ülke koduyla bir WhatsApp numarası giriniz, örneğin +49 170 000 0000.',
      errors: {
        retryConflict: 'İlk başvurunuz zaten alındı; bu yeni değişiklikler kaydedilmedi. Bilgilerinizi güncellemek için lütfen WhatsApp’tan bize yazınız.',
        legacyRetry: 'İlk başvurunuz zaten alındı ancak bu bilgiler doğrulanamadı. Yeniden göndermeden önce lütfen WhatsApp’tan bize yazınız.',
        rateLimit: 'Çok fazla yeni başvuru alındı ve bu başvuru kaydedilmedi. Lütfen biraz bekleyip tekrar deneyiniz veya WhatsApp’tan bize yazınız.',
        tooLarge: 'Gönderilen başvuru bilgisi izin verilen sınırı aşıyor. Lütfen metni kısaltıp tekrar deneyiniz.',
        invalidChars: 'Bir alanda geçersiz karakterler bulunuyor. Lütfen bilgilerinizi kontrol edip tekrar deneyiniz.',
        invalidEmail: 'E-posta adresi geçerli değil. Lütfen kontrol ediniz.',
        invalidWhatsapp: 'Lütfen ülke koduyla birlikte geçerli bir uluslararası WhatsApp numarası giriniz.',
        consentRequired: 'Gizlilik onayı gereklidir.',
        missingField: 'Bazı zorunlu alanlar eksik. Lütfen formu kontrol edip tekrar deneyiniz.',
        invalidSelection: 'Seçilen değerlerden biri geçersiz. Lütfen formu kontrol edip tekrar deneyiniz.',
        reloadRequired: 'İstek doğrulanamadı. Lütfen sayfayı yenileyip tekrar deneyiniz.',
        temporaryFailure: 'Başvurunuzu şu anda tamamlayamadık. Lütfen tekrar deneyiniz veya sorun sürerse WhatsApp’tan bize yazınız.',
      },
    },
  };

  function resolveLanguage(doc) {
    const raw = String(doc?.documentElement?.lang || 'en').trim().toLowerCase().split('-')[0];
    return Object.prototype.hasOwnProperty.call(COPY, raw) ? raw : 'en';
  }

  function localizeServerError(lang, message) {
    const copy = COPY[lang] || COPY.en;
    const raw = typeof message === 'string' ? message.trim() : '';
    if (!raw) return copy.genericError;
    if (lang === 'en' || !copy.errors) return raw;

    const lower = raw.toLowerCase();
    if (lower.includes('already received') && lower.includes('changes were not saved')) {
      return copy.errors.retryConflict;
    }
    if (lower.includes('already received') && lower.includes('could not verify')) {
      return copy.errors.legacyRetry;
    }
    if (lower.includes('too many new requests')) return copy.errors.rateLimit;
    if (lower.includes('too large') || lower.includes('exceeds its permitted length')) {
      return copy.errors.tooLarge;
    }
    if (lower.includes('invalid characters')) return copy.errors.invalidChars;
    if (lower.includes('email address is not valid')) return copy.errors.invalidEmail;
    if (lower.includes('whatsapp')) return copy.errors.invalidWhatsapp;
    if (lower.includes('privacy consent is required')) return copy.errors.consentRequired;
    if (lower.includes('reload the booking form')) return copy.errors.reloadRequired;
    if (lower.includes('could not complete your booking request')) return copy.errors.temporaryFailure;
    if (lower.includes('missing ')) return copy.errors.missingField;
    if (lower.includes('invalid ')) return copy.errors.invalidSelection;
    return copy.genericError;
  }

  function isAllowedResponseOrigin(origin) {
    return RESPONSE_ORIGIN_PATTERN.test(origin);
  }

  function randomRequestId(win) {
    try {
      if (!win || !win.crypto) return '';
      if (typeof win.crypto.randomUUID === 'function') return win.crypto.randomUUID();
      if (typeof win.crypto.getRandomValues !== 'function') return '';
      const bytes = new Uint8Array(16);
      win.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 15) | 64;
      bytes[8] = (bytes[8] & 63) | 128;
      const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
      return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
    } catch (error) {
      return '';
    }
  }

  function buildLocalizedSuccessUrl(win, redirectValue, targetPath) {
    const parsed = new URL(redirectValue || '/success/', win.location.href);
    if (parsed.origin !== win.location.origin || parsed.pathname !== '/success/') return null;
    const localized = new URL(targetPath, win.location.origin);
    const token = parsed.searchParams.get('booking');
    if (token && UUID_PATTERN.test(token)) {
      localized.searchParams.set('booking', token);
    }
    return localized;
  }

  function preselectLanguage(win, doc) {
    try {
      const raw = new URL(win.location.href).searchParams.get('lang');
      let canonical = raw ? LANG_MAP[raw.trim().toLowerCase()] : null;
      if (!raw && typeof doc.referrer === 'string' && doc.referrer) {
        const ref = new URL(doc.referrer);
        if (ref.origin === win.location.origin) {
          if (ref.pathname === '/fa/' || ref.pathname === '/fa') canonical = 'persian';
          else if (ref.pathname === '/tr/' || ref.pathname === '/tr') canonical = 'turkish';
        }
      }
      if (!canonical) return;
      const radio = doc.getElementById(`session-language-${canonical}`);
      if (radio && radio.type === 'radio') radio.checked = true;
    } catch (error) {
      // Ignore malformed query strings or referrers.
    }
  }

  function preselectCountry(win, doc) {
    try {
      const raw = new URL(win.location.href).searchParams.get('country');
      let canonical = raw ? COUNTRY_MAP[raw.trim().toLowerCase()] : null;
      if (!raw && typeof doc.referrer === 'string' && doc.referrer) {
        const ref = new URL(doc.referrer);
        if (ref.origin === win.location.origin) {
          if (ref.pathname === '/online-quran-classes-for-kids-in-germany/' ||
              ref.pathname === '/online-quran-classes-for-kids-in-germany') {
            canonical = 'Germany';
          } else if (ref.pathname === '/online-quran-classes-for-kids-in-the-us/' ||
              ref.pathname === '/online-quran-classes-for-kids-in-the-us') {
            canonical = 'United States';
          }
        }
      }
      if (!canonical) return;
      const select = doc.getElementById('country');
      if (!select) return;
      const options = Array.from(select.options || []);
      if (options.some(option => option.value === canonical)) {
        select.value = canonical;
      }
    } catch (error) {
      // Ignore malformed query strings or referrers.
    }
  }

  function sanitizeWhatsappValue(raw) {
    return String(raw == null ? '' : raw)
      .replace(/[\u06f0-\u06f9]/g, ch => String(ch.charCodeAt(0) - 0x06f0))
      .replace(/[\u0660-\u0669]/g, ch => String(ch.charCodeAt(0) - 0x0660))
      .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
      .replace(/[\u00a0\u2000-\u200a\u202f]/g, ' ')
      .replace(/\uff0b/g, '+')
      .replace(/[.\u2010-\u2014\u2212]/g, '-');
  }

  function init(win, doc) {
    if (!win || !doc) return;

    const redirectInput = doc.getElementById('success-redirect');
    if (redirectInput) {
      try {
        redirectInput.value = new URL('/success/', win.location.href).href;
      } catch (error) {
        // Keep static fallback value.
      }
    }

    preselectLanguage(win, doc);
    preselectCountry(win, doc);

    const trialForm = doc.getElementById('trial-form');
    if (!trialForm) return;

    const lang = resolveLanguage(doc);
    const copy = COPY[lang];
    const formStatus = doc.getElementById('trial-form-status');
    const submitBtn = trialForm.querySelector('button[type="submit"]');
    const initialSubmitText = submitBtn ? submitBtn.textContent.trim() : copy.defaultSubmit;
    const preferredDayInputs = Array.from(trialForm.querySelectorAll('input[name="preferred_days"]'));
    const countrySelect = doc.getElementById('country');
    const whatsappInput = doc.getElementById('whatsapp');
    const defaultWhatsappPlaceholder = whatsappInput ? (whatsappInput.placeholder || '') : '';
    const pendingFieldGroups = Array.from(trialForm.querySelectorAll('.form-group-section, .form-consent'));
    const initialInertStates = pendingFieldGroups.map(group => Boolean(group.inert));
    const responseFrame = doc.getElementById('trial-booking-response');
    const submissionId = doc.getElementById('submission-id');
    const responseToken = doc.getElementById('response-token');
    const formHelp = doc.getElementById('trial-form-help');

    let submissionStarted = false;
    let responsePending = false;
    let responseTimer;

    function setFormStatus(message) {
      if (!formStatus) return;
      formStatus.textContent = message || '';
      formStatus.hidden = !message;
    }

    function setFieldsPending(pending) {
      // Inert blocks editing without excluding controls from the native POST.
      // The live status and help route remain outside these field groups.
      pendingFieldGroups.forEach((group, index) => {
        group.inert = pending ? true : initialInertStates[index];
      });
    }

    function resetSubmissionState() {
      submissionStarted = false;
      responsePending = false;
      setFieldsPending(false);
      if (responseTimer) win.clearTimeout(responseTimer);
      if (!submitBtn) return;
      submitBtn.disabled = false;
      submitBtn.textContent = initialSubmitText;
    }

    function prepareBookingResponse() {
      if (!responseFrame || !submissionId || !responseToken) return false;
      const id = submissionId.value || randomRequestId(win);
      const nonce = randomRequestId(win);
      if (!UUID_PATTERN.test(id) || !UUID_PATTERN.test(nonce)) return false;
      submissionId.value = id;
      responseToken.value = nonce;
      trialForm.target = responseFrame.name;
      responsePending = true;
      setFieldsPending(true);
      setFormStatus(copy.sendingStatus);
      responseTimer = win.setTimeout(() => {
        resetSubmissionState();
        setFormStatus(copy.timeoutStatus);
        if (formHelp) formHelp.hidden = false;
      }, RESPONSE_TIMEOUT_MS);
      return true;
    }

    function syncPreferredDaysValidity() {
      if (!preferredDayInputs.length) return;
      const hasSelectedDay = preferredDayInputs.some(control => control.checked);
      preferredDayInputs[0].setCustomValidity(hasSelectedDay ? '' : copy.chooseDayError);
    }

    function syncWhatsappPlaceholder() {
      if (!whatsappInput || !countrySelect) return;
      whatsappInput.placeholder =
        COUNTRY_PHONE_PLACEHOLDERS[countrySelect.value] || defaultWhatsappPlaceholder;
    }

    function normalizeWhatsappInput() {
      if (!whatsappInput) return;
      const sanitized = sanitizeWhatsappValue(whatsappInput.value);
      if (sanitized !== whatsappInput.value) {
        whatsappInput.value = sanitized;
      }
    }

    function syncWhatsappValidity() {
      if (!whatsappInput) return;
      const raw = sanitizeWhatsappValue(whatsappInput.value);
      const value = raw.trim();
      const normalized = value.replace(/[ ()-]/g, '').replace(/^00/, '+');
      const valid = raw.length <= 40 && !/[\u0000-\u001f\u007f]/.test(raw) &&
        /^(?:\+|00)[0-9 ()-]+$/.test(value) && /^\+[1-9][0-9]{6,14}$/.test(normalized);
      whatsappInput.setCustomValidity(raw === '' || valid ? '' : copy.whatsappError);
    }

    win.addEventListener('message', event => {
      // Google adds its own sandbox iframe, so the sender is not necessarily
      // responseFrame.contentWindow. Authenticate the origin and fresh nonce.
      if (!responsePending || !event.source || event.source === win) return;
      if (!isAllowedResponseOrigin(event.origin)) return;
      const result = event.data;
      if (!result || result.type !== 'tarteelhouse:booking-result' ||
          result.submission_id !== submissionId.value || result.response_token !== responseToken.value ||
          (result.status !== 'success' && result.status !== 'error')) return;

      resetSubmissionState();
      if (result.status === 'error') {
        setFormStatus(localizeServerError(lang, result.message));
        if (formHelp) formHelp.hidden = false;
        return;
      }

      // Navigate only to our own localized success page, using the locally
      // prepared conversion marker. No URL or booking fields are trusted from a message.
      const redirect = doc.getElementById('success-redirect');
      const destination = buildLocalizedSuccessUrl(win, redirect ? redirect.value : '/success/', copy.successPath);
      if (!destination) return;
      if (win.TarteelHouseAnalytics) {
        try {
          win.TarteelHouseAnalytics.recordSuccessfulBooking(destination.href);
        } catch (error) {
          // Measurement errors must never block navigation to the confirmation page.
        }
      }
      setFormStatus(copy.successStatus);
      win.location.assign(destination.href);
    });

    preferredDayInputs.forEach(control => {
      control.addEventListener('change', syncPreferredDaysValidity);
    });
    syncPreferredDaysValidity();

    if (countrySelect) {
      countrySelect.addEventListener('change', syncWhatsappPlaceholder);
      syncWhatsappPlaceholder();
    }

    if (whatsappInput) {
      whatsappInput.addEventListener('input', syncWhatsappValidity);
      whatsappInput.addEventListener('blur', () => {
        normalizeWhatsappInput();
        syncWhatsappValidity();
      });
      whatsappInput.addEventListener('change', () => {
        normalizeWhatsappInput();
        syncWhatsappValidity();
      });
      syncWhatsappValidity();
    }

    trialForm.addEventListener('submit', event => {
      setFormStatus('');
      if (formHelp) formHelp.hidden = true;
      normalizeWhatsappInput();
      syncPreferredDaysValidity();
      syncWhatsappValidity();

      if (typeof trialForm.checkValidity === 'function' && !trialForm.checkValidity()) {
        event.preventDefault();
        if (typeof trialForm.reportValidity === 'function') {
          trialForm.reportValidity();
        }
        return;
      }

      if (submissionStarted) {
        event.preventDefault();
        return;
      }
      submissionStarted = true;

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = copy.sendingBtn;
      }
      if (!prepareBookingResponse()) {
        // Fall back safely to native top-level POST when enhanced frame/crypto is unavailable.
        trialForm.target = '';
      }
    });

    win.addEventListener('pageshow', event => {
      if (event.persisted) {
        resetSubmissionState();
        if (submissionId) submissionId.value = '';
        if (responseToken) responseToken.value = '';
        setFormStatus('');
      }
    });
  }

  return {
    COPY,
    COUNTRY_PHONE_PLACEHOLDERS,
    init,
    isAllowedResponseOrigin,
    localizeServerError,
    preselectCountry,
    resolveLanguage,
    sanitizeWhatsappValue,
  };
}));
