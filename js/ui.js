// ui.js: one small helper for building page elements from JavaScript.
//
//   el('p', { class: 'muted' }, 'Hello')
//
// makes <p class="muted">Hello</p>. Text passed this way is always treated as
// plain text, never as HTML, so nothing typed into a notes field can break
// the page.

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (value === true) node.setAttribute(name, '');
    else node.setAttribute(name, value);
  }
  node.append(...children.flat().filter((c) => c != null && c !== false));
  return node;
}
