// The light/dark control (assets/theme.js) against a stub page.
// Run: node tests/theme.test.js  (no dependencies; exits 1 if any case fails)
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'assets', 'theme.js'), 'utf8');
const PAGES = ['index.html', 'retro.html', 'classic.html', 'classic-retro.html'];

// A page with the three buttons. `store` is what the browser remembers ({} for nothing); 'blocked' is a browser that
// refuses storage. The buttons appear only once the page is parsed, as in a browser, where the script runs in <head>.
function page(store, { parsed = false } = {}) {
  const attrs = (init) => ({ attrs: Object.assign({}, init), setAttribute(k, v) { this.attrs[k] = String(v); }, removeAttribute(k) { delete this.attrs[k]; }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; } });
  const html = attrs({});
  const buttons = ['auto', 'light', 'dark'].map((v) => attrs({ 'data-theme-set': v }));
  const group = { hidden: true };
  const handlers = { doc: {}, win: {} };
  const p = { html, buttons, group, handlers, parsed, store };
  const blocked = () => { throw new Error('storage is blocked'); };
  const localStorage = store === 'blocked' ? { getItem: blocked, setItem: blocked, removeItem: blocked }
    : { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
  const document = {
    documentElement: html,
    get readyState() { return p.parsed ? 'interactive' : 'loading'; },
    querySelectorAll: (sel) => (!p.parsed ? [] : sel === '.switch.theme' ? [group] : sel === '[data-theme-set]' ? buttons : []),
    addEventListener: (type, fn) => { handlers.doc[type] = fn; },
  };
  const window = { document, localStorage, addEventListener: (type, fn) => { handlers.win[type] = fn; } };
  vm.runInNewContext(SRC, { window }, { filename: 'assets/theme.js' });
  p.parse = () => { p.parsed = true; if (handlers.doc.DOMContentLoaded) handlers.doc.DOMContentLoaded(); };
  p.click = (target) => handlers.doc.click({ target });
  p.press = (v) => p.click({ closest: (sel) => (sel === '[data-theme-set]' ? buttons.find((b) => b.attrs['data-theme-set'] === v) : null) });
  p.theme = () => html.getAttribute('data-theme');
  p.pressed = () => buttons.filter((b) => b.attrs['aria-pressed'] === 'true').map((b) => b.attrs['data-theme-set']).join(',');
  return p;
}

let failed = 0;
const eq = (got, want, what) => { if (got !== want) throw new Error(`${what}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`); };
const test = (name, fn) => {
  try { fn(); console.log('PASS ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + ': ' + String(e && e.message || e).split('\n')[0]); }
};

test('1 with nothing saved the page follows the device, and the control appears once the page is parsed', () => {
  const p = page({});
  eq(p.theme(), null, 'data-theme before the page is parsed');
  eq(p.group.hidden, true, 'control hidden until the script has the buttons');
  p.parse();
  eq(p.group.hidden, false, 'control shown');
  eq(p.theme(), null, 'data-theme');
  eq(p.pressed(), 'auto', 'pressed button');
});

test('2 a saved choice is applied before the page is drawn', () => {
  const p = page({ 'abw-theme': 'dark' });
  eq(p.theme(), 'dark', 'data-theme before the page is parsed');
  p.parse();
  eq(p.pressed(), 'dark', 'pressed button');
  const late = page({ 'abw-theme': 'light' }, { parsed: true });   // the script loaded after the page was parsed
  eq(late.theme(), 'light', 'data-theme when loaded late');
  eq(late.group.hidden, false, 'control shown when loaded late');
  eq(late.pressed(), 'light', 'pressed button when loaded late');
});

test('3 each button pins or releases the scheme and the choice is remembered', () => {
  const store = {};
  const p = page(store); p.parse();
  p.press('dark');
  eq(p.theme(), 'dark', 'data-theme after Dark');
  eq(store['abw-theme'], 'dark', 'saved after Dark');
  eq(p.pressed(), 'dark', 'pressed after Dark');
  p.press('light');
  eq(p.theme(), 'light', 'data-theme after Light');
  eq(store['abw-theme'], 'light', 'saved after Light');
  eq(p.pressed(), 'light', 'pressed after Light');
  p.press('auto');
  eq(p.theme(), null, 'data-theme after Auto');
  eq('abw-theme' in store, false, 'nothing saved after Auto');
  eq(p.pressed(), 'auto', 'pressed after Auto');
  const next = page(Object.assign(store, { 'abw-theme': 'dark' })); next.parse();   // the next page load
  eq(next.theme(), 'dark', 'data-theme on the next page');
});

test('4 a click elsewhere, or a value that is not a scheme, changes nothing harmful', () => {
  const store = { 'abw-theme': 'dark' };
  const p = page(store); p.parse();
  p.click({ closest: () => null });
  p.click({});
  eq(p.theme(), 'dark', 'data-theme after clicks elsewhere');
  const odd = page({ 'abw-theme': '"><script>x</script>' }); odd.parse();
  eq(odd.theme(), null, 'data-theme for a saved value that is not a scheme');
  eq(odd.pressed(), 'auto', 'pressed for a saved value that is not a scheme');
  odd.buttons[1].attrs['data-theme-set'] = 'purple';
  odd.click({ closest: () => odd.buttons[1] });
  eq(odd.theme(), null, 'data-theme after a button with an unknown value');
});

test('5 a browser that blocks storage still switches, for as long as the page is open', () => {
  const p = page('blocked');
  eq(p.theme(), null, 'data-theme at load');
  p.parse();
  eq(p.pressed(), 'auto', 'pressed at load');
  p.press('dark');
  eq(p.theme(), 'dark', 'data-theme after Dark');
  eq(p.pressed(), 'dark', 'pressed after Dark');
});

test('6 a choice made in another tab is picked up', () => {
  const store = {};
  const p = page(store); p.parse();
  store['abw-theme'] = 'dark';
  p.handlers.win.storage({ key: 'some-other-key' });
  eq(p.theme(), null, 'data-theme after an unrelated storage event');
  p.handlers.win.storage({ key: 'abw-theme' });
  eq(p.theme(), 'dark', 'data-theme after the other tab chose Dark');
  eq(p.pressed(), 'dark', 'pressed after the other tab chose Dark');
});

test('7 every page loads the script in its head and carries the control, hidden until the script runs', () => {
  for (const f of PAGES) {
    const html = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const head = html.slice(0, html.indexOf('</head>'));
    eq(head.includes('<script src="assets/theme.js"></script>'), true, f + ' loads theme.js in <head>');
    const m = /<div class="switch theme"[^>]*>[\s\S]*?<\/div>/.exec(html);
    eq(!!m, true, f + ' has the control');
    eq(/\shidden[\s>]/.test(m[0].slice(0, m[0].indexOf('>') + 1)), true, f + ' ships the control hidden');
    eq([...m[0].matchAll(/<button type="button" data-theme-set="(auto|light|dark)">/g)].map((x) => x[1]).join(','), 'auto,light,dark', f + ' buttons');
  }
  const css = fs.readFileSync(path.join(ROOT, 'assets', 'style.css'), 'utf8');
  eq(css.includes(':root[data-theme="dark"]') && css.includes(':root:not([data-theme="light"])'), true, 'style.css reads data-theme both ways');
  eq(css.includes('.switch[hidden]{display:none}'), true, 'style.css lets the control stay hidden');
});

console.log(failed ? `${failed} case(s) failed` : 'all cases passed');
process.exit(failed ? 1 : 0);
