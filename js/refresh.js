// refresh.js: asks for the screen on show to be drawn again, in place.
//
// Most screens redraw themselves after they change something. A panel over the
// screen (sheet.js) or a row that was swiped away cannot count on the screen
// they started from still being the one on the page: a sync may have replaced
// it in the meantime. So they ask here, and app.js, which knows what is on
// show, does the drawing.

let listener = null;

/** app.js registers the function that does it. */
export function onRefresh(draw) {
  listener = draw;
}

export async function refreshScreen() {
  if (listener) await listener();
}
