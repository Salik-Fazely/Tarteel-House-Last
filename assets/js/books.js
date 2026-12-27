/* The static catalogue already has every destination and a readable sample.
   Enhance store selection and reading without cookies or an Amazon embed. */
(() => {
  'use strict';

  const selector = document.getElementById('book-store');
  const editions = Array.from(document.querySelectorAll('article.edition'));
  const actions = editions.map(edition => {
    const destinations = new Map(Array.from(edition.querySelectorAll('a[data-store]'),
      link => [link.dataset.store, link.href]));
    return { edition, destinations, buy: edition.querySelector('.edition__buy') };
  });

  // Keep a title's other links accessible if its marketplace coverage differs.
  if (selector && actions.length && actions.every(({ destinations, buy }) =>
    buy && Array.from(selector.options).every(option => destinations.has(option.value)))) {
    function selectMarketplace() {
      for (const { destinations, buy } of actions) {
        buy.href = destinations.get(selector.value);
        buy.dataset.store = selector.value;
        buy.querySelector('[data-region]').textContent = selector.value;
      }
    }

    selectMarketplace();
    selector.addEventListener('change', selectMarketplace);
    window.addEventListener('pageshow', selectMarketplace);
    selector.closest('label').hidden = false;
    editions.forEach(edition => { edition.querySelector('.edition__stores').hidden = true; });
  }

  const reader = document.querySelector('.story-reader');
  if (!reader || typeof reader.showModal !== 'function') return;

  const pages = reader.querySelector('.story-reader__pages');
  const tools = reader.querySelector('.story-reader__tools');
  const [previous, next] = tools.querySelectorAll('button');
  let index = 0;
  let trigger;

  function show(page) {
    const leaves = pages.children;
    if (page < 0 || page >= leaves.length) return;
    index = page;
    Array.from(leaves).forEach((leaf, i) => { leaf.hidden = i !== page; });
    previous.disabled = page === 0;
    next.disabled = page === leaves.length - 1;
    if (document.activeElement === previous && previous.disabled) next.focus();
    if (document.activeElement === next && next.disabled) previous.focus();
    tools.querySelector('[role=status]').textContent = (page + 1) + ' of ' + leaves.length;
    pages.scrollTop = 0;
  }

  for (const { edition, buy } of actions) {
    const summary = edition.querySelector('.edition__sample > summary');
    if (!summary) continue;
    summary.setAttribute('aria-haspopup', 'dialog');
    summary.addEventListener('click', event => {
      event.preventDefault();
      trigger = summary;
      reader.querySelector('h2').textContent = edition.querySelector('h2').textContent;
      const scenes = edition.querySelectorAll('.story-leaf');
      pages.replaceChildren(...Array.from(scenes, scene => scene.cloneNode(true)));
      edition.append(reader);
      if (buy) tools.append(buy.cloneNode(true));
      reader.showModal();
      show(0);
    });
  }

  reader.querySelector('.story-reader__top button').addEventListener('click', () => reader.close());
  reader.addEventListener('close', () => {
    pages.replaceChildren();
    tools.querySelector('a')?.remove();
    trigger?.focus({ preventScroll: true });
  });
  reader.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') show(index - 1);
    if (event.key === 'ArrowRight') show(index + 1);
  });
  previous.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
})();
