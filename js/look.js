// look.js: light or dark, and which colour the app is.
//
// It puts two labels on the page, which styles.css goes by:
//   <html data-theme="dark" data-colour="teal">
//
// This file is different from the others in two ways, both for the same
// reason: it has to be finished before the first thing is drawn, or the app
// would flash the wrong colours each time it opened.
//   - It is an ordinary script, not a module, because modules wait their turn
//     until the page is there. So it cannot "export" anything, and hands its
//     functions over as `window.look` instead.
//   - It keeps the two choices in localStorage, a small notebook the browser
//     can read at once, and not in the database (db.js), which takes a moment
//     to open. So they belong to this device: never synced, never in a backup.

(() => {
  const THEMES = [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']];
  // Each of these has a block of shades in styles.css. The last two things in
  // a line are what the page itself is tinted, light and dark (--page-light
  // and --page-dark there), for the bars a browser draws around the page.
  // tests/look.test.js checks that they match.
  const COLOURS = [
    ['blue', 'Blue', '#f1f4fb', '#151920'],
    ['teal', 'Teal', '#f0f5f8', '#141a1d'],
    ['green', 'Green', '#f0f5f5', '#151a1a'],
    ['purple', 'Purple', '#f4f3fb', '#181820'],
    ['berry', 'Berry', '#f7f1f7', '#1c171c'],
    ['graphite', 'Graphite', '#f3f4f8', '#17191d'],
  ];

  // Other pages on the same web address share the notebook, hence the prefix.
  const keyOf = (name) => `volvo-logbook:${name}`;

  // The saved choice, or the first one if there is none (or it is no longer
  // on the list, or this browser will not say).
  function read(name, options) {
    let saved = null;
    try { saved = localStorage.getItem(keyOf(name)); } catch { /* blocked */ }
    return options.some(([key]) => key === saved) ? saved : options[0][0];
  }
  function write(name, value) {
    try { localStorage.setItem(keyOf(name), value); } catch { /* lasts until the app closes */ }
  }

  let theme = read('theme', THEMES);
  let colour = read('colour', COLOURS);
  const phone = window.matchMedia('(prefers-color-scheme: dark)');

  function apply() {
    const shown = theme === 'auto' ? (phone.matches ? 'dark' : 'light') : theme;
    const page = document.documentElement;
    page.dataset.theme = shown;
    page.dataset.colour = colour;
    const [, , light, dark] = COLOURS.find(([key]) => key === colour);
    document.querySelector('meta[name="theme-color"]').setAttribute('content', shown === 'dark' ? dark : light);
  }

  // A change made in Settings fades across: for a moment the page has a class
  // that makes every background take its time (section 6 of styles.css).
  // (Browsers have a built-in way to cross-fade a whole page, but it covers
  // the page while it runs, and a quick second tap is lost.)
  let fading = null;
  function applySoftly() {
    const page = document.documentElement;
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      page.classList.add('recolouring');
      clearTimeout(fading);
      fading = setTimeout(() => page.classList.remove('recolouring'), 400);
    }
    apply();
  }

  window.look = {
    themes: THEMES,
    colours: COLOURS,
    theme: () => theme,
    colour: () => colour,
    setTheme(key) { theme = key; write('theme', key); applySoftly(); },
    setColour(key) { colour = key; write('colour', key); applySoftly(); },
  };

  phone.addEventListener('change', apply); // the phone went dark for the evening
  apply();
})();
