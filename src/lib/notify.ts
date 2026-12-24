/**
 * Shows a notification if the user has allowed them.
 *
 * Android browsers throw on `new Notification()` and only allow notifications
 * through the service worker, so that path is tried first.
 */
export async function notify(title: string, body: string, tag = 'grind'): Promise<void> {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const options = { body, tag, icon: '/icons/icon-192.png' };
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) await registration.showNotification(title, options);
    else new Notification(title, options);
  } catch {
    /* a reminder is a nicety, never a requirement */
  }
}
