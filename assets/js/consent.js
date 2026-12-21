/* Tarteel House measurement consent. Optional measurement loads only after acceptance. */
(function (factory) {
  const consent = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = consent;
    return;
  }

  window.TarteelHouseConsent = Object.freeze({
    readSavedPreference: consent.readSavedPreference,
  });

  const start = () => consent.init(window, document);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
}(function () {
  'use strict';

  const STORAGE_KEY = 'tarteelhouse.analyticsConsent';
  const CONSENT_VERSION = 2;
  const CONSENT_EVENT = 'tarteelhouse:measurement-consent-change';
  const MEASUREMENT_ID = 'G-ZVLW7QGYR1';
  const OPENAI_PIXEL_ID = 'CyfMjLQ5sFcxkzzrRdDeDb';
  const OPENAI_PIXEL_SRC = 'https://bzrcdn.openai.com/sdk/oaiq.min.js';
  const VALID_STATUSES = new Set(['granted', 'denied']);
  const BANNER_ID = 'analytics-consent';
  const TITLE_ID = 'analytics-consent-title';
  const OPENAI_INIT_FLAG = '__tarteelHouseOpenAiPixelInitialized';
  const BOOKING_QUERY_PARAM = 'booking';

  const COPY = {
    en: {
      dir: null,
      title: 'Your privacy choices',
      body: 'We use optional measurement technologies to understand website use and attribute successful trial requests. You can accept or reject measurement. Your choice can be changed at any time.',
      privacyLabel: 'Privacy Policy',
      privacyHreflang: null,
      accept: 'Accept measurement',
      reject: 'Reject measurement',
      settings: 'Cookie settings',
    },
    fa: {
      dir: 'rtl',
      title: 'انتخاب‌های حریم خصوصی شما',
      body: 'ما از فناوری‌های اختیاری سنجش برای درک نحوه استفاده از وب‌سایت و ثبت درخواست‌های موفق جلسه آزمایشی استفاده می‌کنیم. می‌توانید سنجش را بپذیرید یا رد کنید و هر زمان خواستید انتخاب خود را تغییر دهید.',
      privacyLabel: 'سیاست حریم خصوصی (به انگلیسی)',
      privacyHreflang: 'en',
      accept: 'پذیرش سنجش',
      reject: 'رد سنجش',
      settings: 'تنظیمات کوکی',
    },
    tr: {
      dir: null,
      title: 'Gizlilik tercihleriniz',
      body: 'Web sitesi kullanımını anlamak ve başarılı deneme dersi başvurularını ölçmek için isteğe bağlı ölçüm teknolojileri kullanıyoruz. Ölçümü kabul edebilir veya reddedebilirsiniz; tercihinizi dilediğiniz zaman değiştirebilirsiniz.',
      privacyLabel: 'Gizlilik Politikası (İngilizce)',
      privacyHreflang: 'en',
      accept: 'Ölçümü kabul edin',
      reject: 'Ölçümü reddedin',
      settings: 'Çerez ayarları',
    },
  };

  function resolveCopy(doc) {
    const raw = String(doc?.documentElement?.lang || '').trim().toLowerCase();
    const base = raw.split('-')[0];
    return Object.prototype.hasOwnProperty.call(COPY, base) ? COPY[base] : COPY.en;
  }

  function createPreference(status, now = Date.now()) {
    if (!VALID_STATUSES.has(status)) throw new TypeError('Invalid measurement consent status');

    const expiry = new Date(now);
    expiry.setFullYear(expiry.getFullYear() + 1);
    return { status, expiresAt: expiry.getTime(), version: CONSENT_VERSION };
  }

  function parsePreference(raw, now = Date.now()) {
    if (!raw) return null;
    try {
      const preference = JSON.parse(raw);
      if (!VALID_STATUSES.has(preference.status)) return null;
      if (!Number.isFinite(preference.expiresAt) || preference.expiresAt <= now) return null;
      if (preference.status === 'granted' && preference.version !== CONSENT_VERSION) return null;

      const parsed = { status: preference.status, expiresAt: preference.expiresAt };
      if (preference.version === CONSENT_VERSION) parsed.version = CONSENT_VERSION;
      return parsed;
    } catch (error) {
      return null;
    }
  }

  function readSavedPreference(storage, now = Date.now()) {
    if (!storage) return null;
    try {
      const raw = storage.getItem(STORAGE_KEY);
      const preference = parsePreference(raw, now);
      if (raw && !preference) storage.removeItem(STORAGE_KEY);
      return preference;
    } catch (error) {
      return null;
    }
  }

  function savePreference(storage, status, now = Date.now()) {
    const preference = createPreference(status, now);
    if (storage) {
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(preference));
      } catch (error) {
        // Consent still applies to this document when storage is unavailable.
      }
    }
    return preference;
  }

  function sanitizedPageLocation(win) {
    try {
      const href = win?.location?.href;
      if (!href) return null;
      const url = new URL(href);
      if (!url.searchParams.has(BOOKING_QUERY_PARAM)) return null;
      url.searchParams.delete(BOOKING_QUERY_PARAM);
      return url.href;
    } catch (error) {
      return null;
    }
  }

  function loadAnalytics(win, doc) {
    win[`ga-disable-${MEASUREMENT_ID}`] = false;
    if (win.__tarteelHouseGa4Initialized) return;
    try {
      win.dataLayer = win.dataLayer || [];
      win.gtag = win.gtag || function () {
        win.dataLayer.push(arguments);
      };
      win.gtag('js', new Date());
      const cleanLocation = sanitizedPageLocation(win);
      if (cleanLocation) {
        win.gtag('config', MEASUREMENT_ID, { page_location: cleanLocation });
      } else {
        win.gtag('config', MEASUREMENT_ID);
      }

      const src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
      if (!doc.querySelector(`script[src="${src}"]`)) {
        const script = doc.createElement('script');
        script.async = true;
        script.src = src;
        doc.head.appendChild(script);
      }
      win.__tarteelHouseGa4Initialized = true;
    } catch (error) {
      win.__tarteelHouseGa4Initialized = false;
      // Optional measurement must never trap the consent UI or booking form.
    }
  }

  function loadOpenAiPixel(win, doc) {
    if (!win || !doc || win[OPENAI_INIT_FLAG]) return;
    win[OPENAI_INIT_FLAG] = true;

    if (typeof win.oaiq !== 'function') {
      const queue = function () {
        queue.q.push(arguments);
      };
      queue.q = [];
      win.oaiq = queue;
    }

    try {
      win.oaiq('consent', false);
      win.oaiq('init', { pixelId: OPENAI_PIXEL_ID });
    } catch (error) {
      // Pixel failures must never interrupt the website or booking flow.
    }

    try {
      if (!doc.querySelector(`script[src="${OPENAI_PIXEL_SRC}"]`)) {
        const script = doc.createElement('script');
        script.async = true;
        script.src = OPENAI_PIXEL_SRC;
        doc.head.appendChild(script);
      }
    } catch (error) {
      // A blocked or unavailable loader leaves the rest of the site unaffected.
    }
  }

  function setOpenAiConsent(win, granted) {
    if (!win || typeof win.oaiq !== 'function') return false;
    try {
      win.oaiq('consent', Boolean(granted));
      return true;
    } catch (error) {
      return false;
    }
  }

  function enableMeasurement(win, doc) {
    loadOpenAiPixel(win, doc);
    setOpenAiConsent(win, true);
    loadAnalytics(win, doc);
  }

  function notifyConsentChange(win, status) {
    if (!win || typeof win.dispatchEvent !== 'function' || typeof win.CustomEvent !== 'function') return;
    try {
      win.dispatchEvent(new win.CustomEvent(CONSENT_EVENT, { detail: { status } }));
    } catch (error) {
      // Consent still applies even if another script cannot receive the update.
    }
  }

  function analyticsCookieNames(cookieString) {
    if (!cookieString) return [];
    return Array.from(new Set(
      cookieString
        .split(';')
        .map(cookie => cookie.split('=')[0].trim())
        .filter(name => name === '_ga' || name.startsWith('_ga_') || name === '__oppref'),
    ));
  }

  function cookieDomains(hostname) {
    if (!hostname || hostname === 'localhost' || /^\d+(?:\.\d+){3}$/.test(hostname)) return [''];
    const parts = hostname.split('.');
    const domains = ['', hostname, `.${hostname}`];
    if (parts.length > 2) {
      const parent = parts.slice(1).join('.');
      domains.push(parent, `.${parent}`);
    }
    return Array.from(new Set(domains));
  }

  function clearAnalyticsCookies(win, doc) {
    const names = analyticsCookieNames(doc.cookie);
    const domains = cookieDomains(win.location.hostname);
    const expired = 'Thu, 01 Jan 1970 00:00:00 GMT';

    names.forEach(name => {
      domains.forEach(domain => {
        const domainAttribute = domain ? `; Domain=${domain}` : '';
        doc.cookie = `${name}=; Max-Age=0; Expires=${expired}; Path=/${domainAttribute}; SameSite=Lax`;
      });
    });
  }

  function makeElement(doc, tag, className, text) {
    const element = doc.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  function buildInterface(doc) {
    const copy = resolveCopy(doc);
    const banner = makeElement(doc, 'section', 'consent-banner');
    banner.id = BANNER_ID;
    banner.hidden = true;
    banner.setAttribute('aria-labelledby', TITLE_ID);
    if (copy.dir) banner.setAttribute('dir', copy.dir);

    const inner = makeElement(doc, 'div', 'consent-banner__inner');
    const copyBlock = makeElement(doc, 'div', 'consent-banner__copy');
    const title = makeElement(doc, 'h2', 'consent-banner__title', copy.title);
    title.id = TITLE_ID;
    title.tabIndex = -1;
    const body = makeElement(doc, 'p', 'consent-banner__body', copy.body);
    const privacy = makeElement(doc, 'a', 'consent-banner__privacy', copy.privacyLabel);
    privacy.href = '/privacy-policy/';
    if (copy.privacyHreflang) privacy.setAttribute('hreflang', copy.privacyHreflang);

    const actions = makeElement(doc, 'div', 'consent-banner__actions');
    const accept = makeElement(doc, 'button', 'consent-banner__button', copy.accept);
    accept.type = 'button';
    accept.dataset.consentChoice = 'granted';
    const reject = makeElement(doc, 'button', 'consent-banner__button', copy.reject);
    reject.type = 'button';
    reject.dataset.consentChoice = 'denied';

    copyBlock.append(title, body, privacy);
    actions.append(accept, reject);
    inner.append(copyBlock, actions);
    banner.append(inner);
    doc.body.append(banner);

    const settings = makeElement(doc, 'button', 'footer__cookie-settings', copy.settings);
    settings.type = 'button';
    settings.setAttribute('aria-controls', BANNER_ID);
    settings.setAttribute('aria-expanded', 'false');
    const footerBottom = doc.querySelector('.footer__bottom');
    if (footerBottom) footerBottom.append(settings);

    return { banner, title, accept, reject, settings };
  }

  function getStorage(win) {
    try {
      return win.localStorage;
    } catch (error) {
      return null;
    }
  }

  function init(win, doc) {
    const storage = getStorage(win);
    let preference = readSavedPreference(storage);
    const ui = buildInterface(doc);

    const show = (moveFocus = false) => {
      ui.banner.hidden = false;
      ui.settings.setAttribute('aria-expanded', 'true');
      if (moveFocus) ui.title.focus();
    };
    const hide = () => {
      ui.banner.hidden = true;
      ui.settings.setAttribute('aria-expanded', 'false');
    };

    ui.settings.addEventListener('click', () => show(true));
    ui.accept.addEventListener('click', () => {
      preference = savePreference(storage, 'granted');
      enableMeasurement(win, doc);
      hide();
      notifyConsentChange(win, 'granted');
      ui.settings.focus({ preventScroll: true });
    });
    ui.reject.addEventListener('click', () => {
      preference = savePreference(storage, 'denied');
      // Stop future collection while preserving the in-progress booking form.
      win[`ga-disable-${MEASUREMENT_ID}`] = true;
      setOpenAiConsent(win, false);
      clearAnalyticsCookies(win, doc);
      hide();
      notifyConsentChange(win, 'denied');

      ui.settings.focus({ preventScroll: true });
    });

    if (!preference) {
      show();
    } else if (preference.status === 'granted') {
      enableMeasurement(win, doc);
    }
  }

  return {
    STORAGE_KEY,
    CONSENT_VERSION,
    CONSENT_EVENT,
    MEASUREMENT_ID,
    OPENAI_PIXEL_ID,
    OPENAI_PIXEL_SRC,
    analyticsCookieNames,
    clearAnalyticsCookies,
    createPreference,
    init,
    loadAnalytics,
    loadOpenAiPixel,
    parsePreference,
    readSavedPreference,
    sanitizedPageLocation,
    savePreference,
    setOpenAiConsent,
  };
}));
