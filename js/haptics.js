// haptics.js: a small tick you can feel when something is pressed.
//
// A web page is not allowed to buzz an iPhone directly. But since iOS 18 the
// phone gives a tiny tick whenever an on/off "switch" control is flipped, and
// that holds for a switch on a web page too. So tick() makes an invisible
// switch, flips it, and throws it away.
//
// Android phones have a proper way to ask (navigator.vibrate), which is used
// when it is there. Anywhere else, a computer included, tick() does nothing.
//
// This could not be tried where the code was written: only a real phone can
// say whether the tick is there. If it is not, nothing else is affected.

export function tick() {
  try {
    if (navigator.vibrate) {
      navigator.vibrate(8); // thousandths of a second: a tap, not a buzz
      return;
    }
    const label = document.createElement('label');
    label.setAttribute('aria-hidden', 'true');
    label.style.display = 'none';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.setAttribute('switch', ''); // what makes it a switch rather than a tick box
    label.append(input);
    // In the page's <head>, where nothing is ever shown. Clicking the label
    // flips the switch inside it.
    document.head.append(label);
    label.click();
    label.remove();
  } catch {
    // A tick is a nicety. If the browser objects, go without.
  }
}
