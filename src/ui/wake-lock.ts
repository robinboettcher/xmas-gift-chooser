/**
 * Keeps the screen on while the page is visible, so neither the TV picture
 * nor a remote goes dark in the middle of the evening.
 *
 * Browsers only offer this on https and on localhost. The TV page is opened
 * with localhost, so it works there. A phone reaches the app by its address
 * in the home network, where the browser refuses; the README explains the
 * manual way for that case.
 */
export function keepAwake(): void {
  const wakeLock = (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock;
  if (!wakeLock) return;
  let sentinel: WakeLockSentinel | null = null;
  let asking = false;
  const request = (): void => {
    if (sentinel !== null || asking || document.visibilityState !== 'visible') return;
    asking = true;
    wakeLock
      .request('screen')
      .then((lock) => {
        sentinel = lock;
        // the browser takes the lock away when the page is hidden
        lock.addEventListener('release', () => (sentinel = null));
      })
      .catch(() => undefined) // refused, e.g. while the battery is low
      .finally(() => (asking = false));
  };
  request();
  document.addEventListener('pointerdown', request);
  document.addEventListener('keydown', request);
  document.addEventListener('visibilitychange', request);
}
