import { browser } from 'wxt/browser';

const origins = ['http://*/*', 'https://*/*'];

/** À appeler directement depuis le clic pour conserver le geste utilisateur Firefox. */
export function requestPageAccess(): Promise<boolean> {
  return browser.permissions.request({ origins }).catch(() => false);
}
