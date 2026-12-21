const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');


const bookingFormModule = require('../assets/js/booking-form.js');
const source = fs.readFileSync(path.join(__dirname, '../assets/js/booking-form.js'), 'utf8');


function listenerTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, listener) {
      const registered = listeners.get(type) || [];
      registered.push(listener);
      listeners.set(type, registered);
    },
    dispatch(type, event = {}) {
      for (const listener of listeners.get(type) || []) listener(event);
    },
  };
}


function bookingFixture({
  valid = true,
  enhanced = false,
  search = '',
  referrer = '',
  lang = 'en',
  pagePath = '/book-trial/',
  redirectValue = '/success/',
  whatsappValue = '+34600000000',
} = {}) {
  const formEvents = listenerTarget();
  const selectedDays = [
    {
      ...listenerTarget(),
      value: 'mon',
      checked: true,
      attrs: new Map(),
      setAttribute(name, value) { this.attrs.set(name, String(value)); },
      removeAttribute(name) { this.attrs.delete(name); },
      setCustomValidity(message) { this.validationMessage = message; },
    },
    {
      ...listenerTarget(),
      value: 'wed',
      checked: true,
      setCustomValidity(message) { this.validationMessage = message; },
    },
  ];
  const submitButton = { disabled: false, textContent: 'Request my free trial' };
  const fieldGroups = [{ inert: false }, { inert: false }];
  let whatsappFocused = false;
    const whatsappInput = {
      ...listenerTarget(),
      value: whatsappValue,
      placeholder: '+34 600 000 000',
      validationMessage: '',
      attrs: new Map([['aria-describedby', 'whatsapp-help']]),
      setAttribute(name, value) { this.attrs.set(name, String(value)); },
      getAttribute(name) { return this.attrs.get(name) ?? null; },
      removeAttribute(name) { this.attrs.delete(name); },
      setCustomValidity(message) { this.validationMessage = message; },
      focus() { whatsappFocused = true; },
    };
  const whatsapp = whatsappInput;
  const preferredDaysFieldset = {
    attrs: new Map([['aria-describedby', 'preferred-days-requirement']]),
    setAttribute(name, value) { this.attrs.set(name, String(value)); },
    getAttribute(name) { return this.attrs.get(name) ?? null; },
    removeAttribute(name) { this.attrs.delete(name); },
  };
  const whatsappCodeHelperDataset = {};
  const whatsappCodeHelper = {
    ...listenerTarget(),
    hidden: true,
    textContent: '',
    get dataset() { return whatsappCodeHelperDataset; },
  };
  const whatsappError = { hidden: true, textContent: '' };
  const preferredDaysError = {
    hidden: true,
    textContent: '',
    closest(selector) { return selector === 'fieldset' ? preferredDaysFieldset : null; },
  };
  const country = {
    ...listenerTarget(),
    value: '',
    options: [
      { value: '' },
      { value: 'Germany' },
      { value: 'Netherlands' },
      { value: 'Sweden' },
      { value: 'United States' },
      { value: 'United Kingdom' },
      { value: 'Canada' },
      { value: 'Australia' },
      { value: 'Ireland' },
      { value: 'Italy' },
      { value: 'Spain' },
      { value: 'Other' },
    ],
  };
  const status = { hidden: true, textContent: '' };
  const formHelp = { hidden: true };
  const windowEvents = listenerTarget();
  let reportValidityCalls = 0;
  let fetchCalls = 0;
  let formDataCalls = 0;
  const recordedDestinations = [];
  const location = { href: `https://www.tarteelhouse.com${pagePath}${search}`, origin: 'https://www.tarteelhouse.com', assign(url) { this.href = url; } };
  const languageRadios = {
    'session-language-english': { type: 'radio', name: 'session_language', value: 'english', checked: false },
    'session-language-arabic': { type: 'radio', name: 'session_language', value: 'arabic', checked: false },
    'session-language-turkish': { type: 'radio', name: 'session_language', value: 'turkish', checked: false },
    'session-language-persian': { type: 'radio', name: 'session_language', value: 'persian', checked: false },
  };
  const fields = {
    'submission-id': { value: '' },
    'response-token': { value: '' },
    'success-redirect': { value: redirectValue },
  };
  const responseFrame = { name: 'trial-booking-response', contentWindow: {} };
  const timers = new Map();
  let nextTimer = 0;
  let randomCalls = 0;
  const form = {
    ...formEvents,
    action: 'https://script.google.com/macros/s/example/exec',
    checkValidity() { return valid && !whatsapp.validationMessage && !selectedDays[0].validationMessage; },
    reportValidity() { reportValidityCalls += 1; },
    querySelector(selector) {
      assert.equal(selector, 'button[type="submit"]');
      return submitButton;
    },
    querySelectorAll(selector) {
      if (selector === '.form-group-section, .form-consent') return fieldGroups;
      if (selector === 'input[name="preferred_days"]') return selectedDays;
      if (selector === 'input[name="preferred_days"]:checked') {
        return selectedDays.filter(control => control.checked);
      }
      throw new Error('Unexpected selector: ' + selector);
    },
  };
  function FormDataMock() {
    formDataCalls += 1;
  }
  FormDataMock.prototype.delete = function() {};
  FormDataMock.prototype.append = function() {};

  const document = {
    readyState: 'complete',
    documentElement: { lang },
    referrer,
    getElementById(id) {
      return {
        'trial-form': form,
        'trial-form-status': status,
        'trial-form-help': formHelp,
        'trial-booking-response': enhanced ? responseFrame : null,
        'country': country,
        'whatsapp': whatsapp,
        'whatsapp-code-helper': whatsappCodeHelper,
        'whatsapp-error': whatsappError,
        'preferred-days-error': preferredDaysError,
        ...languageRadios,
        ...fields,
      }[id] || null;
    },
    querySelectorAll() { return []; },
  };
  const context = {
    document,
    fetch() {
      fetchCalls += 1;
      return {
        then(callback) {
          callback();
          return { catch() {} };
        },
      };
    },
    FormData: FormDataMock,
    URL,
    window: { ...windowEvents, location,
      TarteelHouseAnalytics: {
        recordSuccessfulBooking(destination) {
          recordedDestinations.push(destination);
          return true;
        },
      },
      crypto: enhanced ? { randomUUID() { randomCalls += 1; return `d5f44c60-bc21-48f6-8d66-${String(randomCalls).padStart(12, '0')}`; } } : null,
      setTimeout(callback) { nextTimer += 1; timers.set(nextTimer, callback); return nextTimer; },
      clearTimeout(timer) { timers.delete(timer); },
    },
  };
  vm.runInNewContext(source, context);

  return {
    dispatchSubmit() {
      const event = {
        prevented: false,
        preventDefault() { this.prevented = true; },
      };
      form.dispatch('submit', event);
      return event;
    },
    dispatchPageShow(event = {}) {
      windowEvents.dispatch('pageshow', event);
    },
    dispatchResponse(overrides = {}) {
      windowEvents.dispatch('message', {
        origin: 'https://abc-script.googleusercontent.com',
        source: { postMessage() {} },
        data: { type: 'tarteelhouse:booking-result', status: 'success',
          submission_id: fields['submission-id'].value, response_token: fields['response-token'].value },
        ...overrides,
      });
    },
    timeout() { const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); },
    fields,
    fieldGroups,
    form,
    formHelp,
    languageRadios,
    recordedDestinations,
    get fetchCalls() { return fetchCalls; },
    get formDataCalls() { return formDataCalls; },
    get reportValidityCalls() { return reportValidityCalls; },
    get whatsappFocused() { return whatsappFocused; },
    location,
    selectedDays,
    country,
    status,
    submitButton,
    whatsapp,
    whatsappCodeHelper,
    whatsappError,
    preferredDaysError,
    preferredDaysFieldset,
  };
}


test('a valid booking submit retains native repeated checkbox values and uses the top-level POST', () => {
  const view = bookingFixture({ valid: true });

  const event = view.dispatchSubmit();

  assert.equal(event.prevented, false, 'the browser must post the form normally');
  assert.equal(view.fetchCalls, 0, 'the form must not submit through fetch');
  assert.equal(view.formDataCalls, 0, 'the browser must retain its native repeated field values');
  assert.equal(view.location.href, 'https://www.tarteelhouse.com/book-trial/', 'the client must not claim success before Apps Script does');
  assert.equal(view.submitButton.disabled, true, 'the first valid submit locks out duplicate submits');
  assert.equal(view.status.hidden, true);

  assert.deepEqual(
    view.selectedDays.map(control => control.value),
    ['mon', 'wed'],
    'native preferred_days entries remain separate for the server to normalize'
  );
});

test('the enhanced form posts to its named frame and waits for a matching Google acknowledgment', () => {
  const view = bookingFixture({ enhanced: true });
  view.dispatchSubmit();
  assert.equal(view.form.target, 'trial-booking-response');
  assert.notEqual(view.fields['submission-id'].value, view.fields['response-token'].value);
  assert.equal(view.location.href, 'https://www.tarteelhouse.com/book-trial/');
  view.dispatchResponse();
  assert.equal(view.location.href, 'https://www.tarteelhouse.com/success/');
});

test('unknown origins, incorrect tokens, missing sources and unsolicited callbacks never confirm a booking', () => {
  const view = bookingFixture({ enhanced: true });
  view.dispatchResponse();
  view.dispatchSubmit();
  for (const origin of ['null', 'https://attacker.example', 'https://script.googleusercontent.com.attacker.example', 'http://script.googleusercontent.com']) {
    view.dispatchResponse({ origin });
  }
  view.dispatchResponse({ source: null });
  view.dispatchResponse({ data: { type: 'tarteelhouse:booking-result', status: 'success',
    submission_id: view.fields['submission-id'].value, response_token: 'wrong' } });
  assert.equal(view.location.href, 'https://www.tarteelhouse.com/book-trial/');
  assert.equal(view.submitButton.disabled, true);
});

test('an acknowledged failure preserves the form and can be retried with the same submission id and a new response token', () => {
  const view = bookingFixture({ enhanced: true });
  view.dispatchSubmit();
  const submissionId = view.fields['submission-id'].value;
  const responseToken = view.fields['response-token'].value;
  view.dispatchResponse({ data: { type: 'tarteelhouse:booking-result', status: 'error',
    submission_id: submissionId, response_token: responseToken, message: 'Missing preferred days.' } });
  assert.equal(view.location.href, 'https://www.tarteelhouse.com/book-trial/');
  assert.equal(view.submitButton.disabled, false);
  assert.match(view.status.textContent, /Missing preferred days/);
  view.dispatchSubmit();
  assert.equal(view.fields['submission-id'].value, submissionId);
  assert.notEqual(view.fields['response-token'].value, responseToken);
});

test('pending enhanced requests prevent edits and unlock after an error or timeout', () => {
  const view = bookingFixture({ enhanced: true });
  view.dispatchSubmit();
  assert.ok(view.fieldGroups.every(group => group.inert));
  assert.equal(view.status.hidden, false, 'receipt status stays available outside locked groups');
  view.dispatchResponse({ data: { type: 'tarteelhouse:booking-result', status: 'error',
    submission_id: view.fields['submission-id'].value, response_token: view.fields['response-token'].value,
    message: 'These changes were not saved.' } });
  assert.ok(view.fieldGroups.every(group => !group.inert));
  view.dispatchSubmit();
  assert.ok(view.fieldGroups.every(group => group.inert));
  view.timeout();
  assert.ok(view.fieldGroups.every(group => !group.inert));
});

test('invalid international phones block posting before request identifiers are created', () => {
  for (const number of ['not a phone number', '600000000', '+00 12345678', '+34 600000000 ext 2', '+34+600000000', '+1234567890123456', '+34\n600000000']) {
    const view = bookingFixture({ enhanced: true });
    view.whatsapp.value = number;
    view.whatsapp.dispatch('input');
    const event = view.dispatchSubmit();
    assert.equal(event.prevented, true, number);
    assert.equal(view.fields['submission-id'].value, '', number);
    assert.equal(view.submitButton.disabled, false, number);
    assert.match(view.whatsapp.validationMessage, /country code/i);
  }
});

test('formatted international phones permit posting and correcting input clears the error', () => {
  const view = bookingFixture({ enhanced: true });
  view.whatsapp.value = 'invalid';
  view.whatsapp.dispatch('input');
  assert.match(view.whatsapp.validationMessage, /country code/i);
  for (const number of ['+34 (600) 000-000', '0034 600 000 000', '+1234567', '+123456789012345']) {
    const fresh = bookingFixture({ enhanced: true });
    fresh.whatsapp.value = number;
    fresh.whatsapp.dispatch('input');
    assert.equal(fresh.whatsapp.validationMessage, '', number);
    assert.equal(fresh.dispatchSubmit().prevented, false, number);
  }
  view.whatsapp.value = '+34600000000';
  view.whatsapp.dispatch('change');
  assert.equal(view.whatsapp.validationMessage, '');
});

test('a timeout preserves input, enables retry, and a late callback from the old attempt cannot settle the retry', () => {
  const view = bookingFixture({ enhanced: true });
  view.dispatchSubmit();
  const stale = { type: 'tarteelhouse:booking-result', status: 'success',
    submission_id: view.fields['submission-id'].value, response_token: view.fields['response-token'].value };
  view.timeout();
  assert.equal(view.submitButton.disabled, false);
  assert.match(view.status.textContent, /confirm/i);
  view.dispatchSubmit();
  view.dispatchResponse({ data: stale });
  assert.equal(view.location.href, 'https://www.tarteelhouse.com/book-trial/');
  view.dispatchResponse();
  assert.equal(view.location.href, 'https://www.tarteelhouse.com/success/');
  view.location.href = 'https://www.tarteelhouse.com/book-trial/';
  view.dispatchResponse();
  assert.equal(view.location.href, 'https://www.tarteelhouse.com/book-trial/', 'response is consumed once');
});


test('a duplicate valid submit is prevented after the native submission has begun', () => {
  const view = bookingFixture({ valid: true });

  const first = view.dispatchSubmit();
  const duplicate = view.dispatchSubmit();

  assert.equal(first.prevented, false);
  assert.equal(duplicate.prevented, true);
  assert.equal(view.fetchCalls, 0);
  assert.equal(view.location.href, 'https://www.tarteelhouse.com/book-trial/');
});


test('a browser back-forward cache restore unlocks the form for a genuine retry', () => {
  const view = bookingFixture({ valid: true });

  view.dispatchSubmit();
  view.dispatchPageShow({ persisted: true });
  const retry = view.dispatchSubmit();

  assert.equal(retry.prevented, false);
  assert.equal(view.submitButton.disabled, true);
  assert.equal(view.submitButton.textContent, 'Sending...');
});


test('an invalid booking submit reports native validity and never creates a success path', () => {
  const view = bookingFixture({ valid: false });

  const event = view.dispatchSubmit();

  assert.equal(event.prevented, true);
  assert.equal(view.reportValidityCalls, 1);
  assert.equal(view.fetchCalls, 0);
  assert.equal(view.formDataCalls, 0);
  assert.equal(view.location.href, 'https://www.tarteelhouse.com/book-trial/');
  assert.equal(view.submitButton.disabled, false);
  assert.equal(view.status.hidden, true);
});

test('?lang= pre-selects the matching session_language radio without altering form submission', () => {
  const cases = [
    ['?lang=english', 'session-language-english'],
    ['?lang=en', 'session-language-english'],
    ['?lang=arabic', 'session-language-arabic'],
    ['?lang=ar', 'session-language-arabic'],
    ['?lang=turkish', 'session-language-turkish'],
    ['?lang=tr', 'session-language-turkish'],
    ['?lang=persian', 'session-language-persian'],
    ['?lang=fa', 'session-language-persian'],
    ['?lang=farsi', 'session-language-persian'],
    ['?lang=dari', 'session-language-persian'],
  ];
  for (const [search, expectedId] of cases) {
    const view = bookingFixture({ search });
    for (const [id, radio] of Object.entries(view.languageRadios)) {
      assert.equal(radio.checked, id === expectedId, `${search} -> ${id}`);
    }
  }
  const invalid = bookingFixture({ search: '?lang=klingon' });
  assert.ok(Object.values(invalid.languageRadios).every(radio => !radio.checked));
});

test('same-origin /fa/ and /tr/ referrers pre-select Persian or Turkish when ?lang= is absent', () => {
  const fromFa = bookingFixture({ referrer: 'https://www.tarteelhouse.com/fa/' });
  assert.equal(fromFa.languageRadios['session-language-persian'].checked, true);
  assert.equal(fromFa.languageRadios['session-language-english'].checked, false);

  const fromTr = bookingFixture({ referrer: 'https://www.tarteelhouse.com/tr/' });
  assert.equal(fromTr.languageRadios['session-language-turkish'].checked, true);

  const overridden = bookingFixture({ search: '?lang=arabic', referrer: 'https://www.tarteelhouse.com/fa/' });
  assert.equal(overridden.languageRadios['session-language-arabic'].checked, true);
  assert.equal(overridden.languageRadios['session-language-persian'].checked, false);

  const crossOrigin = bookingFixture({ referrer: 'https://other.example/fa/' });
  assert.ok(Object.values(crossOrigin.languageRadios).every(radio => !radio.checked));
});

test('Persian and Turkish forms route confirmed bookings to localized success pages while keeping /success/ for Apps Script', () => {
  const token = '11111111-2222-4333-8444-555555555555';
  for (const [lang, pagePath, expectedPath] of [
    ['fa', '/fa/book-trial/', '/fa/success/'],
    ['tr', '/tr/book-trial/', '/tr/success/'],
  ]) {
    const view = bookingFixture({ enhanced: true, lang, pagePath });
    assert.equal(view.fields['success-redirect'].value, 'https://www.tarteelhouse.com/success/');
    view.fields['success-redirect'].value = `https://www.tarteelhouse.com/success/?booking=${token}`;
    view.dispatchSubmit();
    view.dispatchResponse();
    assert.equal(view.location.href, `https://www.tarteelhouse.com${expectedPath}?booking=${token}`);
    assert.deepEqual(view.recordedDestinations, [`https://www.tarteelhouse.com${expectedPath}?booking=${token}`]);
  }
});

test('Persian and Turkish forms localize backend validation and rate-limit errors', () => {
  const faView = bookingFixture({ enhanced: true, lang: 'fa', pagePath: '/fa/book-trial/' });
  faView.dispatchSubmit();
  faView.dispatchResponse({
    data: {
      type: 'tarteelhouse:booking-result',
      status: 'error',
      submission_id: faView.fields['submission-id'].value,
      response_token: faView.fields['response-token'].value,
      message: 'Too many new requests were received. This request was not saved. Please wait and try again.',
    },
  });
  assert.match(faView.status.textContent, /تعداد درخواست/);
  assert.equal(faView.formHelp.hidden, false);

  const trView = bookingFixture({ enhanced: true, lang: 'tr', pagePath: '/tr/book-trial/' });
  trView.dispatchSubmit();
  trView.dispatchResponse({
    data: {
      type: 'tarteelhouse:booking-result',
      status: 'error',
      submission_id: trView.fields['submission-id'].value,
      response_token: trView.fields['response-token'].value,
      message: 'Your original request was already received, so these changes were not saved.',
    },
  });
  assert.match(trView.status.textContent, /İlk başvurunuz zaten alındı/);
  assert.equal(trView.formHelp.hidden, false);

  assert.equal(
    bookingFormModule.localizeServerError('en', 'Missing preferred days.'),
    'Missing preferred days.'
  );
  assert.match(
    bookingFormModule.localizeServerError('fa', 'Email address is not valid.'),
    /ایمیل/
  );
  assert.match(
    bookingFormModule.localizeServerError('tr', 'Privacy consent is required.'),
    /Gizlilik onayı/
  );
});

test('when enhanced response framing is unavailable, form target clears safely to native top-level POST', () => {
  const view = bookingFixture({ valid: true, enhanced: false });
  view.form.target = 'stale-frame';
  const event = view.dispatchSubmit();
  assert.equal(event.prevented, false);
  assert.equal(view.form.target, '');
});

test('country query parameter and regional referrers preselect country and adapt the WhatsApp placeholder', () => {
  const deView = bookingFixture({ search: '?country=Germany' });
  assert.equal(deView.country.value, 'Germany');
  assert.equal(deView.whatsapp.placeholder, '+49 170 000 0000');

  const usAliasView = bookingFixture({ search: '?country=us' });
  assert.equal(usAliasView.country.value, 'United States');
  assert.equal(usAliasView.whatsapp.placeholder, '+1 (555) 000-0000');

  const refView = bookingFixture({
    referrer: 'https://www.tarteelhouse.com/online-quran-classes-for-kids-in-the-us/',
  });
  assert.equal(refView.country.value, 'United States');
  assert.equal(refView.whatsapp.placeholder, '+1 (555) 000-0000');

  deView.country.value = 'Ireland';
  deView.country.dispatch('change');
  assert.equal(deView.whatsapp.placeholder, '+353 85 000 0000');

  deView.country.value = 'Other';
  deView.country.dispatch('change');
  assert.equal(deView.whatsapp.placeholder, '+34 600 000 000');
});

test('WhatsApp input normalizes Persian digits, bidi marks, fullwidth plus, dots, and typographic dashes before submit', () => {
  assert.equal(
    bookingFormModule.sanitizeWhatsappValue('\u200e＋۴۹\u00a0۱۷۰–۱۲۳.۴۵۶۷\u200f'),
    '+49 170-123-4567'
  );
  assert.equal(
    bookingFormModule.sanitizeWhatsappValue('+٤٩ ١٧٠ ١٢٣ ٤٥٦٧'),
    '+49 170 123 4567'
  );

  const view = bookingFixture({ enhanced: true, lang: 'fa', pagePath: '/fa/book-trial/' });
  view.whatsapp.value = '\u200e+۴۹ ۱۷۰ ۱۲۳ ۴۵۶۷\u200f';
  view.whatsapp.dispatch('input');
  assert.equal(view.whatsapp.validationMessage, '');

  const event = view.dispatchSubmit();
  assert.equal(event.prevented, false);
  assert.equal(view.whatsapp.value, '+49 170 123 4567');

  const blurView = bookingFixture({ enhanced: true });
  blurView.whatsapp.value = '+1.555.234.5678';
  blurView.whatsapp.dispatch('blur');
  assert.equal(blurView.whatsapp.value, '+1-555-234-5678');
  assert.equal(blurView.whatsapp.validationMessage, '');
});

test('WhatsApp country-code helper appears for selected countries, strips trunk zeros on click, and never auto-mutates on submit', () => {
  assert.equal(bookingFormModule.applyDialCode('', '+49'), '+49 ');
  assert.equal(bookingFormModule.applyDialCode('0170 123 4567', '+49'), '+49 170 123 4567');
  assert.equal(bookingFormModule.applyDialCode('۰۱۷۰ ۱۲۳ ۴۵۶۷', '+49'), '+49 170 123 4567');
  assert.equal(bookingFormModule.applyDialCode('06 1234 5678', '+39'), '+39 06 1234 5678');
  assert.equal(bookingFormModule.applyDialCode('+49 170 123 4567', '+49'), '+49 170 123 4567');

  const view = bookingFixture({ search: '?country=Germany', whatsappValue: '' });
  assert.equal(view.whatsappCodeHelper.hidden, false);
  assert.equal(view.whatsappCodeHelper.textContent, 'Use +49 prefix');

  // Typing a local number without + keeps the helper visible and fails submit cleanly (no silent mutation).
  view.whatsapp.value = '0170 123 4567';
  view.whatsapp.dispatch('input');
  assert.equal(view.whatsappCodeHelper.hidden, false);
  const blocked = view.dispatchSubmit();
  assert.equal(blocked.prevented, true);
  assert.equal(view.whatsapp.value, '0170 123 4567');
  assert.equal(view.whatsappError.hidden, false);
  assert.match(view.whatsappError.textContent, /country code/i);

  // Clicking the explicit helper prepends +49, drops the domestic trunk 0, clears the inline error, and hides the helper.
  view.whatsappCodeHelper.dispatch('click');
  assert.equal(view.whatsapp.value, '+49 170 123 4567');
  assert.equal(view.whatsapp.validationMessage, '');
  assert.equal(view.whatsappError.hidden, true);
  assert.equal(view.whatsappCodeHelper.hidden, true);
  assert.equal(view.whatsappFocused, true);

  // Localized helper labels in Persian (with LTR BiDi isolation) and formal Turkish.
  const faView = bookingFixture({ lang: 'fa', pagePath: '/fa/book-trial/', search: '?country=Germany', whatsappValue: '' });
  assert.equal(faView.whatsappCodeHelper.textContent, 'افزودن کد \u2066+49\u2069');
  const trView = bookingFixture({ lang: 'tr', pagePath: '/tr/book-trial/', search: '?country=Germany', whatsappValue: '' });
  assert.equal(trView.whatsappCodeHelper.textContent, '+49 ülke kodunu ekleyin');
});

test('inline preferred-days error displays on invalid submit and clears once a day is selected', () => {
  const view = bookingFixture({ valid: true });
  view.selectedDays.forEach(day => { day.checked = false; });
  const blocked = view.dispatchSubmit();
  assert.equal(blocked.prevented, true);
  assert.equal(view.preferredDaysError.hidden, false);
  assert.match(view.preferredDaysError.textContent, /preferred day/i);
  assert.equal(view.status.hidden, true);

  view.selectedDays[0].checked = true;
  view.selectedDays[0].dispatch('change');
  assert.equal(view.preferredDaysError.hidden, true);
});

test('same-origin Persian and Turkish language overview and subpage referrers pre-select matching lesson language', () => {
  const fromPersianOverview = bookingFixture({
    referrer: 'https://www.tarteelhouse.com/quran-classes-in-farsi-and-dari/',
  });
  assert.equal(fromPersianOverview.languageRadios['session-language-persian'].checked, true);

  const fromTurkishOverview = bookingFixture({
    referrer: 'https://www.tarteelhouse.com/quran-classes-in-turkish/',
  });
  assert.equal(fromTurkishOverview.languageRadios['session-language-turkish'].checked, true);

  const fromFaRamadan = bookingFixture({
    referrer: 'https://www.tarteelhouse.com/fa/ramadan/',
  });
  assert.equal(fromFaRamadan.languageRadios['session-language-persian'].checked, true);

  const fromTrRamazan = bookingFixture({
    referrer: 'https://www.tarteelhouse.com/tr/ramazan/',
  });
  assert.equal(fromTrRamazan.languageRadios['session-language-turkish'].checked, true);

  for (const faPath of ['/fa/tajweed-koodakan/', '/fa/hifz-quran-koodakan/', '/fa/alman-va-oroupa/']) {
    const view = bookingFixture({ referrer: `https://www.tarteelhouse.com${faPath}` });
    assert.equal(view.languageRadios['session-language-persian'].checked, true, faPath);
  }
  for (const trPath of ['/tr/cocuklar-icin-tecvid-ve-kuran-okuma/', '/tr/cocuklar-icin-kisa-sure-ezberi/', '/tr/almanya-online-kuran-dersi/']) {
    const view = bookingFixture({ referrer: `https://www.tarteelhouse.com${trPath}` });
    assert.equal(view.languageRadios['session-language-turkish'].checked, true, trPath);
  }
});

test('extended regional referrers preselect UK, Canada, Australia, and Germany and sync inline aria-invalid/describedby', () => {
  for (const [refPath, expectedCountry] of [
    ['/online-quran-classes-for-kids-in-the-uk/', 'United Kingdom'],
    ['/online-quran-classes-for-kids-in-the-netherlands/', 'Netherlands'],
    ['/online-quran-classes-for-kids-in-sweden/', 'Sweden'],
    ['/online-quran-classes-for-kids-in-canada/', 'Canada'],
    ['/online-quran-classes-for-kids-in-australia/', 'Australia'],
    ['/tr/almanya-online-kuran-dersi/', 'Germany'],
    ['/fa/alman-va-oroupa/', 'Germany'],
  ]) {
    const view = bookingFixture({ referrer: `https://www.tarteelhouse.com${refPath}` });
    assert.equal(view.country.value, expectedCountry, refPath);
  }

  const invalidView = bookingFixture({ valid: true, whatsappValue: '12345' });
  invalidView.selectedDays.forEach(day => { day.checked = false; });
  invalidView.dispatchSubmit();

  assert.equal(invalidView.whatsapp.getAttribute('aria-invalid'), 'true');
  assert.equal(invalidView.whatsapp.getAttribute('aria-describedby'), 'whatsapp-help whatsapp-error');
  assert.equal(invalidView.selectedDays[0].attrs.get('aria-invalid'), 'true');
  assert.equal(invalidView.preferredDaysFieldset.getAttribute('aria-describedby'), 'preferred-days-requirement preferred-days-error');

  invalidView.whatsapp.value = '+447700900123';
  invalidView.whatsapp.dispatch('input');
  invalidView.selectedDays[0].checked = true;
  invalidView.selectedDays[0].dispatch('change');

  assert.equal(invalidView.whatsapp.getAttribute('aria-invalid'), null);
  assert.equal(invalidView.whatsapp.getAttribute('aria-describedby'), 'whatsapp-help');
  assert.equal(invalidView.selectedDays[0].attrs.has('aria-invalid'), false);
  assert.equal(invalidView.preferredDaysFieldset.getAttribute('aria-describedby'), 'preferred-days-requirement');
});
