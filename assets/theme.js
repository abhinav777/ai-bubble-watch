// The light/dark control in the page header.
// Loaded in <head>, before the page is drawn, so a saved choice applies without a flash of the other scheme.
// "auto" follows the device setting (assets/style.css switches on prefers-color-scheme); "light" and "dark" pin the page
// by setting data-theme on <html>, which the same stylesheet reads. The choice is kept in this browser only.
(function (root) {
  'use strict';
  var KEY = 'abw-theme';
  var doc = root.document;

  function saved() {
    try {
      var v = root.localStorage.getItem(KEY);
      return v === 'light' || v === 'dark' ? v : 'auto';
    } catch (e) { return 'auto'; }   // storage blocked: follow the device
  }

  function apply(choice) {
    var html = doc.documentElement;
    if (choice === 'light' || choice === 'dark') html.setAttribute('data-theme', choice);
    else html.removeAttribute('data-theme');
    var buttons = doc.querySelectorAll('[data-theme-set]');
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute('aria-pressed', buttons[i].getAttribute('data-theme-set') === choice ? 'true' : 'false');
    }
  }

  function choose(choice) {
    if (choice !== 'light' && choice !== 'dark') choice = 'auto';
    try {
      if (choice === 'auto') root.localStorage.removeItem(KEY);
      else root.localStorage.setItem(KEY, choice);
    } catch (e) { /* storage blocked: the choice lasts until the page is left */ }
    apply(choice);
  }

  function ready() {
    // the control ships hidden, so it only appears where this script ran and it can work
    var groups = doc.querySelectorAll('.switch.theme');
    for (var i = 0; i < groups.length; i++) groups[i].hidden = false;
    apply(doc.documentElement.getAttribute('data-theme') || saved());
  }

  apply(saved());   // the buttons do not exist yet; this sets the scheme before the first paint
  doc.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-theme-set]') : null;
    if (b) choose(b.getAttribute('data-theme-set'));
  });
  root.addEventListener('storage', function (e) {   // the choice was changed in another tab
    if (e.key === KEY || e.key === null) apply(saved());
  });
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', ready);
  else ready();
})(window);
