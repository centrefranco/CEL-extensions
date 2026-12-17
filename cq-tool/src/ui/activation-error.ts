import { browser } from 'wxt/browser';
import { requestPageAccess } from '../app/page-access';

const parameters = new URLSearchParams(location.search);
const explanation = document.querySelector('#explanation');
const retry = document.querySelector<HTMLButtonElement>('#retry');
const status = document.querySelector('#status');
const message = parameters.get('message');
const tabId = Number(parameters.get('tabId'));

if (explanation && message) explanation.textContent = message;
if (retry) {
  retry.disabled = !parameters.has('tabId') || !Number.isSafeInteger(tabId) || tabId < 0;
  retry.addEventListener('click', async () => {
    const access = requestPageAccess();
    retry.disabled = true;
    if (status) status.textContent = 'Activation en cours…';
    try {
      await access;
      const success: unknown = await browser.runtime.sendMessage({ type: 'retry-activation', tabId });
      if (success === true) {
        window.close();
      } else if (status) {
        status.textContent = 'Cette page reste inaccessible. Vous pouvez essayer sur une autre page.';
      }
    } catch {
      if (status) status.textContent = 'L’activation n’a pas abouti. Fermez ce message, puis réessayez depuis l’icône de l’extension.';
    } finally {
      retry.disabled = false;
    }
  });
}
