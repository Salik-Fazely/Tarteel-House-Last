/* Tarteel House privacy-safe booking funnel and conversion events. */
(function (factory) {
  const analyticsEvents = factory();

  if (typeof module === 'object' && module.exports) {
    module.exports = analyticsEvents;
    return;
  }

  window.TarteelHouseAnalytics = Object.freeze({
    recordSuccessfulBooking: destination => analyticsEvents.recordSuccessfulBooking(window, destination),
  });

  const start = () => analyticsEvents.init(window, document, window.TarteelHouseConsent);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start, { once: true });
  } else {
    start();
  }
}(function () {
  'use strict';

  const BOOKING_PATH = '/book-trial/';
  const BOOKING_PATHS = new Set(['/book-trial/', '/fa/book-trial/', '/tr/book-trial/']);
  const SUCCESS_PATH = '/success/';
  const SUCCESS_PATHS = new Set(['/success/', '/fa/success/', '/tr/success/']);
  const FORM_ID = 'trial-form';
  const INIT_FLAG = '__tarteelHouseAnalyticsEventsInitialized';
  const CONVERSION_STORAGE_KEY = 'tarteelhouse.trialConversionToken';
  const RECEIPT_STORAGE_KEY = 'tarteelhouse.trialReceivedToken';
  const CONVERSION_QUERY_PARAM = 'booking';
  const CONSENT_EVENT = 'tarteelhouse:measurement-consent-change';
  const TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const NON_EDITABLE_INPUT_TYPES = new Set(['button', 'hidden', 'image', 'reset', 'submit']);

  function consentStatus(win, consentApi) {
    if (!consentApi || typeof consentApi.readSavedPreference !== 'function') return null;

    let storage;
    try {
      storage = win.localStorage;
    } catch (error) {
      return null;
    }

    const preference = consentApi.readSavedPreference(storage);
    return preference?.status || null;
  }

  function hasGrantedConsent(win, consentApi) {
    return consentStatus(win, consentApi) === 'granted';
  }

  function sendEvent(win, consentApi, eventName, parameters) {
    if (!hasGrantedConsent(win, consentApi)) return false;
    if (!win.__tarteelHouseGa4Initialized || typeof win.gtag !== 'function') return false;

    try {
      win.gtag('event', eventName, parameters);
      return true;
    } catch (error) {
      return false;
    }
  }

  function normalizedBookingPath(pathname) {
    let normalized = pathname.replace(/\/index\.html$/i, '/');
    if (normalized.length > 1 && !normalized.endsWith('/')) normalized += '/';
    return normalized;
  }

  function ctaDestination(element) {
    if (element.tagName === 'A') return element.getAttribute('href');
    if (element.tagName === 'BUTTON') {
      return element.getAttribute('formaction') || element.getAttribute('data-href');
    }
    return null;
  }

  function bookingCta(win, target) {
    if (!target || typeof target.closest !== 'function') return null;

    const element = target.closest('a[href], button[formaction], button[data-href]');
    if (!element) return null;

    try {
      const destination = new URL(ctaDestination(element), win.location.href);
      if (destination.origin !== win.location.origin) return null;
      return BOOKING_PATHS.has(normalizedBookingPath(destination.pathname)) ? element : null;
    } catch (error) {
      return null;
    }
  }

  function whatsappLink(win, target) {
    if (!target || typeof target.closest !== 'function') return null;

    const element = target.closest('a[href]');
    if (!element) return null;

    try {
      const destination = new URL(element.getAttribute('href'), win.location.href);
      if (destination.protocol !== 'https:') return null;
      if (destination.hostname !== 'wa.me' && destination.hostname !== 'api.whatsapp.com') return null;
      return element;
    } catch (error) {
      return null;
    }
  }

  function pageLanguage(doc) {
    const lang = String(doc?.documentElement?.lang || '').trim().toLowerCase();
    return lang || 'en';
  }

  function normalizedCtaText(element) {
    const text = typeof element.innerText === 'string' ? element.innerText : element.textContent;
    return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  }

  function isEditableControl(form, control) {
    if (!control || !form.contains(control) || control.disabled || control.readOnly) return false;

    const tagName = control.tagName?.toUpperCase();
    if (tagName === 'TEXTAREA' || tagName === 'SELECT') return true;
    if (tagName !== 'INPUT') return false;
    return !NON_EDITABLE_INPUT_TYPES.has(String(control.type || 'text').toLowerCase());
  }

  function sessionStorageFor(win) {
    try {
      return win.sessionStorage || null;
    } catch (error) {
      return null;
    }
  }

  function createConversionToken(win) {
    const crypto = win?.crypto;
    if (!crypto) return null;

    try {
      if (typeof crypto.randomUUID === 'function') {
        const token = crypto.randomUUID();
        if (TOKEN_PATTERN.test(token)) return token.toLowerCase();
      }

      if (typeof crypto.getRandomValues !== 'function') return null;
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
      return [
        hex.slice(0, 8),
        hex.slice(8, 12),
        hex.slice(12, 16),
        hex.slice(16, 20),
        hex.slice(20),
      ].join('-');
    } catch (error) {
      return null;
    }
  }

  function prepareSuccessRedirect(win, form) {
    const redirect = form.querySelector('input[name="success_redirect"]');
    const storage = sessionStorageFor(win);
    const token = createConversionToken(win);
    if (!redirect || !storage || !token) return false;

    try {
      const destination = new URL(SUCCESS_PATH, win.location.origin);
      destination.searchParams.set(CONVERSION_QUERY_PARAM, token);
      storage.removeItem(RECEIPT_STORAGE_KEY);
      storage.setItem(CONVERSION_STORAGE_KEY, token);
      redirect.value = destination.href;
      return true;
    } catch (error) {
      try {
        storage.removeItem(CONVERSION_STORAGE_KEY);
        storage.removeItem(RECEIPT_STORAGE_KEY);
      } catch (storageError) {
        // A stale marker cannot be trusted without the matching redirect URL.
      }
      return false;
    }
  }

  function resetPreparedConversion(win, form) {
    const storage = sessionStorageFor(win);
    if (storage) {
      try {
        storage.removeItem(CONVERSION_STORAGE_KEY);
        storage.removeItem(RECEIPT_STORAGE_KEY);
      } catch (error) {
        // A new submission will overwrite the marker if storage is available.
      }
    }

    const redirect = form.querySelector('input[name="success_redirect"]');
    if (!redirect) return;

    try {
      redirect.value = new URL(SUCCESS_PATH, win.location.origin).href;
    } catch (error) {
      redirect.value = SUCCESS_PATH;
    }
  }

  function successMarker(win) {
    const currentPath = normalizedBookingPath(win.location.pathname);
    if (!SUCCESS_PATHS.has(currentPath)) return null;

    const storage = sessionStorageFor(win);
    if (!storage) return null;

    try {
      const destination = new URL(win.location.href);
      const token = destination.searchParams.get(CONVERSION_QUERY_PARAM);
      if (!token || !TOKEN_PATTERN.test(token)) return null;
      if (storage.getItem(CONVERSION_STORAGE_KEY) !== token) return null;
      if (storage.getItem(RECEIPT_STORAGE_KEY) !== token) return null;
      return { storage, token, path: currentPath };
    } catch (error) {
      return null;
    }
  }

  function consumeMarker(marker) {
    try {
      marker.storage.removeItem(RECEIPT_STORAGE_KEY);
      marker.storage.removeItem(CONVERSION_STORAGE_KEY);
      return marker.storage.getItem(CONVERSION_STORAGE_KEY) === null;
    } catch (error) {
      return false;
    }
  }

  // Called only after the booking form authenticates a successful response.
  // A prepared redirect alone does not prove a saved booking.
  function recordSuccessfulBooking(win, value) {
    const storage = sessionStorageFor(win);
    if (!storage) return false;
    try {
      const destination = new URL(value, win.location.href);
      const token = destination.searchParams.get(CONVERSION_QUERY_PARAM);
      const destinationPath = normalizedBookingPath(destination.pathname);
      if (destination.origin !== win.location.origin || !SUCCESS_PATHS.has(destinationPath) ||
          !TOKEN_PATTERN.test(token || '') || storage.getItem(CONVERSION_STORAGE_KEY) !== token) return false;
      storage.setItem(RECEIPT_STORAGE_KEY, token);
      return true;
    } catch (error) {
      return false;
    }
  }

  function cleanSuccessUrl(win, targetPath) {
    try {
      const destination = new URL(win.location.href);
      if (targetPath && SUCCESS_PATHS.has(targetPath)) {
        destination.pathname = targetPath;
      }
      destination.searchParams.delete(CONVERSION_QUERY_PARAM);
      const cleanPath = destination.pathname + (destination.search || '') + (destination.hash || '');
      win.history.replaceState(win.history.state, '', cleanPath);
    } catch (error) {
      // Marker consumption still prevents a refresh from firing again.
    }
  }

  function stripStrayBookingParam(win) {
    try {
      const current = new URL(win.location.href);
      if (!current.searchParams.has(CONVERSION_QUERY_PARAM)) return;
      if (!SUCCESS_PATHS.has(normalizedBookingPath(current.pathname))) return;
      cleanSuccessUrl(win, normalizedBookingPath(current.pathname));
    } catch (error) {
      // Ignore unavailable history or malformed locations.
    }
  }

  function handleSuccessfulLead(win, doc, consentApi) {
    const marker = successMarker(win);
    if (!marker) {
      stripStrayBookingParam(win);
      return;
    }

    let settled = false;
    const settle = () => {
      if (settled) return;
      const status = consentStatus(win, consentApi);
      if (status !== 'granted' && status !== 'denied') return;

      settled = true;
      const consumed = consumeMarker(marker);
      cleanSuccessUrl(win, marker.path);
      if (status !== 'granted' || !consumed) return;

      sendEvent(win, consentApi, 'trial_booking_confirmed', {
        source_path: marker.path,
        page_language: pageLanguage(doc),
      });

      if (typeof win.oaiq !== 'function') return;

      try {
        win.oaiq('measure', 'lead_created', { type: 'customer_action' });
      } catch (error) {
        // Conversion reporting must not interrupt the successful booking page.
      }
    };

    settle();
    if (!settled && typeof win.addEventListener === 'function') {
      win.addEventListener(CONSENT_EVENT, settle);
    }
  }

  function init(win, doc, consentApi) {
    if (!win || !doc || win[INIT_FLAG]) return;
    win[INIT_FLAG] = true;

    doc.addEventListener('click', event => {
      if (win.location.pathname === '/books/') {
        const action = event.target.closest?.('a[data-store], .edition__sample > summary');
        const edition = action?.closest?.('article.edition');
        if (edition) {
          const book_slug = edition.id;
          if (action.dataset.store) {
            sendEvent(win, consentApi, 'book_buy_click', { book_slug, store_code: action.dataset.store });
          } else if (!action.parentElement.open) {
            sendEvent(win, consentApi, 'book_preview_open', { book_slug });
          }
          return;
        }
      }

      const waLink = whatsappLink(win, event.target);
      if (waLink) {
        sendEvent(win, consentApi, 'whatsapp_click', {
          source_path: win.location.pathname,
          page_language: pageLanguage(doc),
        });
        return;
      }

      const cta = bookingCta(win, event.target);
      if (!cta) return;

      let destinationPath = BOOKING_PATH;
      try {
        destinationPath = normalizedBookingPath(new URL(ctaDestination(cta), win.location.href).pathname);
      } catch (error) {
        destinationPath = BOOKING_PATH;
      }

      sendEvent(win, consentApi, 'trial_cta_click', {
        source_path: win.location.pathname,
        destination_path: destinationPath,
        cta_text: normalizedCtaText(cta),
        page_language: pageLanguage(doc),
      });
    });

    handleSuccessfulLead(win, doc, consentApi);

    const form = doc.getElementById(FORM_ID);
    if (!form) return;

    let formStarted = false;
    let submitAttempted = false;
    let conversionPrepared = false;
    const handleFormStart = event => {
      if (formStarted || !isEditableControl(form, event.target)) return;
      formStarted = sendEvent(win, consentApi, 'trial_form_start', {
        source_path: win.location.pathname,
        form_id: FORM_ID,
        page_language: pageLanguage(doc),
      });
    };

    ['input', 'change', 'focusin'].forEach(type => form.addEventListener(type, handleFormStart));
    if (typeof win.addEventListener === 'function') {
      win.addEventListener('pageshow', event => {
        if (!event.persisted) return;

        formStarted = false;
        submitAttempted = false;
        conversionPrepared = false;
        resetPreparedConversion(win, form);
      });
    }

    form.addEventListener('submit', () => {
      if (typeof form.checkValidity === 'function' && !form.checkValidity()) return;

      if (!conversionPrepared) {
        conversionPrepared = prepareSuccessRedirect(win, form);
      }

      if (submitAttempted) return;

      submitAttempted = sendEvent(win, consentApi, 'trial_form_submit_attempt', {
        source_path: win.location.pathname,
        form_id: FORM_ID,
        page_language: pageLanguage(doc),
      });
    });
  }

  return {
    BOOKING_PATH,
    CONVERSION_QUERY_PARAM,
    CONVERSION_STORAGE_KEY,
    RECEIPT_STORAGE_KEY,
    FORM_ID,
    SUCCESS_PATH,
    SUCCESS_PATHS,
    init,
    recordSuccessfulBooking,
  };
}));
