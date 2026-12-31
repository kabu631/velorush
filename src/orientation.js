/**
 * Phones and tablets always play in landscape. Held upright, the whole game is turned on
 * its side (`turned` in main.css), so it also works where the page may not rotate the
 * screen: iPhones, and any phone with its rotation locked.
 *
 * Create this before anything that measures the screen on resize.
 */
export function keepLandscape(app) {
  const coarse = window.matchMedia('(pointer: coarse)');
  const fit = () => app.classList.toggle('turned', coarse.matches && window.innerHeight > window.innerWidth);
  fit();
  window.addEventListener('resize', fit);
}

/** Full screen, really rotated, where the browser allows it. Needs a tap; harmless if refused. */
export async function goLandscape() {
  if (!window.matchMedia('(pointer: coarse)').matches || !window.screen.orientation?.lock) return;
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await window.screen.orientation.lock('landscape');
  } catch { /* the turned layout covers it */ }
}
