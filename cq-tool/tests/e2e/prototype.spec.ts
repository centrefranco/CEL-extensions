import { test as base, expect, chromium, type BrowserContext, type Page, type Worker, type LaunchOptions } from '@playwright/test';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { REFERENCE_CHECK_IDS } from '../helpers/checks';

const BASE_URL = 'http://127.0.0.1:4173';
const BUILD = resolve('.output/chrome-mv3');

interface ExtensionManifest {
  manifest_version: number;
  permissions?: string[];
  host_permissions?: string[];
  content_scripts?: unknown[];
  background?: { service_worker?: string };
}

interface ChromeTestAPI {
  tabs: {
    query: (query: { url: string }) => Promise<Array<{ id?: number }>>;
    create: (options: { url: string; active: boolean }) => Promise<{ id?: number }>;
  };
  runtime: { sendMessage: (message: { type: string; tabId: number }) => Promise<unknown> };
  action: {
    getBadgeText: (options: { tabId: number }) => Promise<string>;
    getTitle: (options: { tabId: number }) => Promise<string>;
    getPopup: (options: { tabId: number }) => Promise<string>;
  };
}

interface ExtensionFixture {
  context: BrowserContext;
  worker: Worker;
  inject: (page: Page) => Promise<void>;
  retry: (tabId: number) => Promise<unknown>;
  restart: () => Promise<void>;
}

/** Utiliser la version de Playwright, ou un binaire explicitement choisi. */
function browserExecutable(): string {
  const configured = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  if (configured) {
    if (!existsSync(configured)) throw new Error(`Chromium introuvable : ${configured}`);
    return configured;
  }
  const expected = chromium.executablePath();
  if (existsSync(expected)) return expected;
  throw new Error('Chromium absent. Exécuter npx playwright install chromium ou définir PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.');
}

const test = base.extend<{ extension: ExtensionFixture }>({
  extension: async ({}, use, testInfo) => {
    if (!existsSync(join(BUILD, 'manifest.json'))) {
      throw new Error('Le paquet Chrome manque. Exécuter npm run build avant npm run test:e2e.');
    }
    const temporary = await mkdtemp(join(tmpdir(), 'web-audit-e2e-'));
    let context: BrowserContext | undefined;
    try {
      const testExtension = join(temporary, 'extension');
      await cp(BUILD, testExtension, { recursive: true });
      const executablePath = browserExecutable();
      const launchOptions = {
        channel: 'chromium',
        executablePath,
        headless: true,
        baseURL: BASE_URL,
        viewport: { width: 1280, height: 800 },
        args: [`--disable-extensions-except=${testExtension}`, `--load-extension=${testExtension}`],
      } satisfies LaunchOptions & { baseURL: string; viewport: { width: number; height: number } };
      const launch = () => chromium.launchPersistentContext(join(temporary, 'profile'), launchOptions);
      context = await launch();
      await testInfo.attach('browser.json', {
        body: JSON.stringify({ executablePath, version: context.browser()?.version(), productionBuild: BUILD }),
        contentType: 'application/json',
      });
      let worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
      let commandPage = await context.newPage();
      await commandPage.goto(`chrome-extension://${new URL(worker.url()).host}/activation-error.html`);
      const retry = async (tabId: number): Promise<unknown> => commandPage.evaluate(async id => {
        const api = (globalThis as unknown as { chrome: ChromeTestAPI }).chrome;
        return api.runtime.sendMessage({ type: 'retry-activation', tabId: id });
      }, tabId);
      await use({
        get context() { return context!; },
        get worker() { return worker; },
        restart: async () => {
          await context!.close();
          context = await launch();
          worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
          commandPage = await context.newPage();
          await commandPage.goto(`chrome-extension://${new URL(worker.url()).host}/activation-error.html`);
        },
        retry,
        inject: async page => {
          const tabId = await worker.evaluate(async pageURL => {
            const api = (globalThis as unknown as { chrome: ChromeTestAPI }).chrome;
            const tabs = await api.tabs.query({ url: pageURL });
            const tabId = tabs[0]?.id;
            if (tabId === undefined) throw new Error(`Onglet de test introuvable : ${pageURL}`);
            return tabId;
          }, page.url());
          if (await retry(tabId) !== true) throw new Error(`L’activation de ${page.url()} a échoué`);
          await page.bringToFront();
        },
      });
    } finally {
      await context?.close();
      await rm(temporary, { recursive: true, force: true });
    }
  },
  page: async ({ extension }, use) => {
    const page = await extension.context.newPage();
    await use(page);
  },
});

// Ces parcours historiques isolent leurs huit règles; les tests front-end vérifient tous les résultats.
const referenceResults = (page: Page) => page.locator(REFERENCE_CHECK_IDS.map(id => `[data-audit-result][data-audit-check="${id}"]`).join(','));
const allResults = (page: Page) => page.locator('[data-audit-result]');
const status = (page: Page) => page.locator('[data-audit-status]');
const marks = (page: Page) => page.locator('[data-audit-mark]');
const findings = (page: Page, check: string) => page.locator(`[data-audit-result][data-audit-check="${check}"]`);

test('les conventions CQ couvrent la page et les iframes sans modifier les contenus', async ({ page, extension }, testInfo) => {
  await start(page, extension, '/cq.html');
  for (const [check, count] of Object.entries({
    CQ_INLINE_STYLE: 4, CQ_P_BR_START: 2, CQ_P_BR_END: 2, CQ_LI_BR_START: 2, CQ_LI_BR_END: 2,
    IMG_ALT_LONG: 2, IMG_ALT_DECORATIVE: 2, HEADING_H1_MULTIPLE: 4, TEXT_TOO_SMALL: 2,
    FULLSCREEN_TARGET: 6, CPLUS_NBSP_WRAPPER: 2, LINK_BLANK_NOOPENER: 2,
    FR_APOSTROPHE_STRAIGHT: 2, FR_NBSP_DOLLAR: 2, FR_NBSP_DASH: 2, STRUCT_CONSECUTIVE_OL: 2,
  })) await expect(findings(page, check)).toHaveCount(count);
  await expect(findings(page, 'STRUCT_CONSECUTIVE_UL')).toHaveCount(2);
  await expect(page.locator('#decorative')).toHaveAttribute('alt', 'Décoratif');
  await expect(page.locator('#apostrophe')).toHaveText("L'élève");
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await page.locator('[data-audit-family="images"] > summary').click();
  await page.locator('[data-audit-rule="IMG_ALT_DECORATIVE"]').uncheck();
  await expect(findings(page, 'IMG_ALT_DECORATIVE')).toHaveCount(0);
  await expect(page.locator('[data-audit-count="IMG_ALT_DECORATIVE"]')).toHaveText('2');
  await page.locator('[data-audit-rule="IMG_ALT_DECORATIVE"]').check();
  await page.getByRole('tab', { name: 'Résultats' }).click();
  await findings(page, 'CPLUS_NBSP_WRAPPER').filter({ hasNotText: 'Iframe' }).click();
  await expect(status(page)).not.toContainText('introuvable');
  if (!await page.locator('[data-audit-panel]').isVisible()) await page.locator('[data-audit-launcher]').click();
  await testInfo.attach('cq-controls.png', { body: await page.screenshot(), contentType: 'image/png' });
  await page.locator('#apostrophe').evaluate(element => { element.textContent = 'L’élève'; });
  await expect(findings(page, 'FR_APOSTROPHE_STRAIGHT')).toHaveCount(1);
  await page.locator('#fullscreen').evaluate(element => element.setAttribute('data-target', '#fullimage-a'));
  await expect(findings(page, 'FULLSCREEN_TARGET')).toHaveCount(5);
  await page.locator('#blank').evaluate(element => element.setAttribute('rel', 'noopener'));
  await expect(findings(page, 'LINK_BLANK_NOOPENER')).toHaveCount(1);
  await page.locator('#ol-one').evaluate(element => element.after(document.createElement('p')));
  await expect(findings(page, 'STRUCT_CONSECUTIVE_OL')).toHaveCount(1);
});

test('les nouveaux séparateurs se corrigent et s’annulent dans la page et une iframe en mode manuel', async ({ page, extension }) => {
  await start(page, extension, '/cq.html');
  await expect(findings(page, 'FR_NBSP_DOLLAR')).toHaveCount(2);
  await expect(findings(page, 'FR_NBSP_DASH')).toHaveCount(2);
  await page.getByRole('checkbox', { name: 'Suivi automatique' }).uncheck();
  const cross = page.frameLocator('#cq-cross');
  const dollar = findings(page, 'FR_NBSP_DOLLAR').filter({ hasNotText: 'Iframe' });
  await dollar.locator('..').getByRole('button', { name: /Insérer l’espace insécable/u }).click();
  await expect.poll(() => page.locator('#dollar').textContent()).toBe('25\u00a0$');
  await expect(findings(page, 'FR_NBSP_DOLLAR')).toHaveCount(1);
  const dash = findings(page, 'FR_NBSP_DASH').filter({ hasText: 'Iframe' });
  await dash.locator('..').getByRole('button', { name: /Insérer l’espace insécable/u }).click();
  await expect.poll(() => cross.locator('#dash').textContent()).toBe('Chapitre\u00a0– introduction');
  await expect(findings(page, 'FR_NBSP_DASH')).toHaveCount(1);
  await page.getByRole('button', { name: 'Annuler la dernière correction' }).click();
  await expect.poll(() => cross.locator('#dash').textContent()).toBe('Chapitre – introduction');
  await page.getByRole('button', { name: 'Annuler la dernière correction' }).click();
  await expect.poll(() => page.locator('#dollar').textContent()).toBe('25 $');
});

async function hideAdditionalFamilies(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Filtres' }).click();
  for (const family of ['links', 'references', 'headings', 'forms', 'responsive', 'content', 'publication', 'accessibility']) {
    await page.locator(`[data-audit-filter="${family}"]`).uncheck();
  }
}

async function startFrontend(page: Page, extension: ExtensionFixture): Promise<void> {
  await page.goto('/frontend.html'); await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await expect(page.locator('[data-audit-front-end]')).toHaveCount(0);
  await expect(page.locator('[data-audit-export]')).toHaveCount(0);
  await page.locator('[data-audit-analyze]').click();
  await expect(allResults(page)).toHaveCount(36);
  await expect(status(page)).not.toContainText('Actualisation en cours');
}

test('le panneau étroit permet de parcourir les vues au clavier et de rétablir les filtres', async ({ page, extension }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/dynamic.html');
  await extension.inject(page);
  const launcher = page.locator('[data-audit-launcher]');
  await launcher.click();
  await expect(page.getByRole('button', { name: 'Analyser', exact: true })).toBeFocused();
  const results = page.getByRole('tab', { name: 'Résultats' });
  await results.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Filtres', selected: true })).toBeFocused();
  const images = page.getByRole('checkbox', { name: 'Images', exact: true });
  await images.uncheck();
  await page.getByRole('button', { name: 'Afficher toutes les règles' }).click();
  await expect(images).toBeChecked();
  await page.getByRole('tab', { name: 'Filtres' }).focus();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Repères', selected: true })).toBeFocused();
  const panel = page.getByRole('tabpanel', { name: 'Repères' });
  expect(await panel.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(launcher).toBeFocused();
  await expect(launcher).toHaveAttribute('aria-expanded', 'false');
});

test('le survol explique le lien signalé, dans la page et dans son iframe', async ({ page, extension }, testInfo) => {
  await page.setViewportSize({ width: 760, height: 740 });
  await startFrontend(page, extension);
  const tip = page.getByRole('tooltip');
  const link = page.locator('#bad-anchor');
  await link.hover();
  await expect(tip).toContainText('Erreur détectée');
  await expect(tip).toContainText('fragment du href');
  const panelLeft = await page.locator('[data-audit-panel]').evaluate(element => element.getBoundingClientRect().left);
  expect(await tip.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(panelLeft);
  await testInfo.attach('explication-survol.png', { body: await page.screenshot({ caret: 'initial' }), contentType: 'image/png' });
  await tip.hover();
  await expect(tip).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
  await link.click();
  await expect(page).toHaveURL(/#missing-target$/u);
  await page.keyboard.press('Tab');
  await expect(tip).toContainText('Renseignez href');
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
  const frame = page.frameLocator('#frontend-frame');
  await frame.locator('#bad-anchor').hover();
  await expect(frame.getByRole('tooltip')).toContainText('fragment du href');
});

test('l’infobulle reste opaque devant une image signalée et ses repères', async ({ page, extension }, testInfo) => {
  await page.goto('/fallback.html');
  await page.evaluate(() => {
    document.documentElement.lang = 'en';
    document.body.innerHTML = '<h1>Tooltip layers</h1>'
      + '<a id="tooltip-link" href="#missing-target" style="position:fixed;left:60px;top:100px">Missing destination</a>'
      + '<img width="460" height="320" style="position:fixed;left:40px;top:130px;z-index:2147483647"'
      + ' src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22460%22 height=%22320%22%3E%3Crect width=%22460%22 height=%22320%22 fill=%22%23172e30%22/%3E%3C/svg%3E">';
  });
  await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Repères' }).click();
  await page.locator('[data-audit-image-alts]').check();
  await page.locator('[data-audit-analyze]').click();
  await expect(status(page)).toContainText('Suivi en direct');
  await page.locator('#tooltip-link').hover();
  const tip = page.getByRole('tooltip');
  await expect(tip).toContainText('fragment du href');
  await expect(tip).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  expect(await tip.evaluate(element => {
    const root = element.getRootNode() as ShadowRoot;
    const bounds = element.querySelector('p')!.getBoundingClientRect();
    const x = bounds.left + 8, y = bounds.top + 8;
    return element.matches(':popover-open')
      && document.elementFromPoint(x, y) === root.host
      && element.contains(root.elementFromPoint(x, y));
  })).toBe(true);
  await testInfo.attach('tooltip-above-image.png', { body: await page.screenshot(), contentType: 'image/png' });
  await tip.hover();
  await expect(tip).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tip).toBeHidden();
  expect(await page.locator('[role="tooltip"]').evaluate(element => element.matches(':popover-open'))).toBe(false);
});

test('une infobulle regroupe les signalements du lien et de son conteneur', async ({ page, extension }, testInfo) => {
  await page.goto('/fallback.html');
  await page.evaluate(() => {
    document.documentElement.lang = 'en';
    document.body.innerHTML = '<h1>Grouped findings</h1><div aria-controls="missing-panel">See '
      + '<a id="grouped-link" href="#missing-section" style="display:inline-block;min-height:28px"><span>Language (disambiguation)</span></a>.</div>'
      + '<button aria-controls="other-missing-panel">Unrelated control</button>';
  });
  await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.locator('[data-audit-analyze]').click();
  await expect(status(page)).toContainText('Suivi en direct');
  const link = page.locator('#grouped-link');
  const tip = page.getByRole('tooltip');
  await link.locator('span').hover();
  await expect(tip.locator('section')).toHaveCount(2);
  await expect(tip).toContainText('fragment du href');
  await expect(tip).toContainText('missing-panel');
  await expect(tip).not.toContainText('other-missing-panel');
  await testInfo.attach('grouped-tooltip.png', { body: await page.screenshot(), contentType: 'image/png' });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Tab');
  await link.focus();
  await expect(tip.locator('section')).toHaveCount(2);
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await page.locator('[data-audit-filter="references"]').uncheck();
  await link.hover();
  await expect(tip.locator('section')).toHaveCount(1);
  await expect(tip).toContainText('fragment du href');
});

test('un lien inline encadre son image sans bande vide ni faux signalement de taille', async ({ page, extension }, testInfo) => {
  await page.goto('/fallback.html');
  await page.evaluate(() => {
    document.documentElement.lang = 'en';
    document.body.innerHTML = '<h1>Image link</h1><a id="image-link" href="#destination">'
      + '<img id="linked-image" width="200" height="160" style="vertical-align:middle"'
      + ' src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%22200%22 height=%22160%22%3E%3Crect width=%22200%22 height=%22160%22 fill=%22%23a8ccd8%22/%3E%3C/svg%3E">'
      + '</a><p id="destination">Destination</p>';
  });
  await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.locator('[data-audit-analyze]').click();
  await expect(status(page)).toContainText('Suivi en direct');
  await expect(findings(page, 'LINK_NAME_MISSING')).toHaveCount(1);
  await expect(findings(page, 'IMG_ALT_ABSENT')).toHaveCount(1);
  await expect(findings(page, 'TARGET_SIZE')).toHaveCount(0);
  await expect(marks(page)).toHaveCount(1);
  const image = await page.locator('#linked-image').boundingBox();
  const mark = await marks(page).first().boundingBox();
  expect(mark).toEqual(image);
  await page.locator('#linked-image').hover();
  await expect(page.getByRole('tooltip')).toContainText('Attribut alt absent');
  await expect(page.getByRole('tooltip')).toContainText('Lien sans nom accessible');
  await expect(page.getByRole('tooltip').locator('section')).toHaveCount(2);
  await testInfo.attach('inline-image.png', { body: await page.screenshot(), contentType: 'image/png' });
  await page.locator('#image-link').click();
  await expect(page).toHaveURL(/#destination$/u);
});

test('le survol du texte suit la plage soulignée et le filtre actif', async ({ page, extension }) => {
  await start(page, extension, '/lists-and-fixes.html');
  const finding = findings(page, 'FR_NBSP_COLON').filter({ hasNotText: 'Iframe' });
  await expect(finding).toContainText('sur la même ligne');
  const colon = page.locator('#colon');
  await colon.scrollIntoViewIfNeeded();
  const point = await colon.evaluate(element => {
    const text = element.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, text.length - 1);
    range.setEnd(text, text.length);
    const rect = range.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  });
  const tip = page.getByRole('tooltip');
  const visibleAtNextPaint = await page.locator('[role="tooltip"]').evaluate(async (tooltip, point) => {
    const paragraph = document.querySelector('#colon')!;
    for (const x of [point.x - 30, point.x]) {
      paragraph.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: x, clientY: point.y }));
    }
    await new Promise(requestAnimationFrame);
    return tooltip.getClientRects().length > 0 && tooltip.textContent?.includes('sur la même ligne');
  }, point);
  expect(visibleAtNextPaint).toBe(true);
  await page.mouse.move(point.x, point.y);
  await expect(tip).toContainText('sur la même ligne');
  await page.mouse.move(point.x - 30, point.y);
  await expect(tip).toBeHidden();
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await page.getByRole('checkbox', { name: 'Typographie française' }).uncheck();
  await page.locator('#list-one li').first().hover();
  await expect(tip).toContainText('Deux listes');
  await page.mouse.move(point.x, point.y);
  await expect(tip).toBeHidden();
});

test('les nouveaux contrôles couvrent clavier, contraste, cibles, cadres, tableaux et zoom dans les deux origines', async ({ page, extension }, testInfo) => {
  await page.goto('/accessibility.html'); await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.locator('[data-audit-analyze]').click();
  for (const [id, count] of Object.entries({ KEYBOARD_TABINDEX_POSITIVE: 2, KEYBOARD_CONTROL_UNREACHABLE: 2, ARIA_HIDDEN_FOCUS: 2,
    TEXT_CONTRAST: 2, TEXT_CONTRAST_REVIEW: 2, TARGET_SIZE: 4, IFRAME_NAME_MISSING: 2, TABLE_HEADERS: 2, PAGE_ZOOM_RESTRICTED: 2 })) {
    await expect(findings(page, id)).toHaveCount(count);
  }
  await page.locator('#small-two').evaluate(element => { (element as HTMLElement).style.marginLeft = '100px'; });
  await expect(findings(page, 'TARGET_SIZE')).toHaveCount(4);
  await page.locator('#small-one').evaluate(element => { (element as HTMLElement).style.width = '24px'; (element as HTMLElement).style.height = '24px'; });
  await expect(findings(page, 'TARGET_SIZE')).toHaveCount(3);
  await expect(findings(page, 'TEXT_CONTRAST').first()).toContainText('seuil est de 4,5:1');
  await expect(findings(page, 'TEXT_CONTRAST_REVIEW').first()).toContainText('Aucun ratio fiable');
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await page.getByRole('checkbox', { name: 'Accessibilité et clavier', exact: true }).uncheck();
  await expect(findings(page, 'TEXT_CONTRAST')).toHaveCount(0);
  await expect(findings(page, 'PAGE_ZOOM_RESTRICTED')).toHaveCount(2);
  await page.getByRole('checkbox', { name: 'Accessibilité et clavier', exact: true }).check();
  await page.getByRole('tab', { name: 'Résultats' }).click();
  await page.locator('#low').evaluate(element => { (element as HTMLElement).style.color = '#172b38'; });
  await expect(findings(page, 'TEXT_CONTRAST')).toHaveCount(1);
  await page.locator('#custom').evaluate(element => { element.setAttribute('tabindex', '0'); });
  await expect(findings(page, 'KEYBOARD_CONTROL_UNREACHABLE')).toHaveCount(1);
  await page.locator('#unnamed').evaluate(element => { element.setAttribute('title', 'Embedded content'); });
  await expect(findings(page, 'IFRAME_NAME_MISSING')).toHaveCount(1);
  await testInfo.attach('accessibility-panel.png', { body: await page.screenshot(), contentType: 'image/png' });
});

test('l’ordre de tabulation suit le clavier réel, les mutations et les cadres, sans lancer l’analyse', async ({ page, extension }, testInfo) => {
  await page.goto('/accessibility.html'); await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Repères' }).click();
  const tool = page.getByRole('checkbox', { name: 'Ordre de tabulation', exact: true });
  await tool.check();
  await expect(page.locator('[data-audit-tab-order="1"]')).toHaveCount(1);
  await expect(allResults(page)).toHaveCount(0);
  await page.locator('#positive').focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#natural')).toBeFocused();
  await expect(page.locator('[data-audit-tab-order="2"]')).toHaveCSS('outline-width', '3px');
  await page.keyboard.press('Tab');
  await expect(page.locator('#hidden-focus')).toBeFocused();
  await page.locator('#positive').evaluate(element => { element.setAttribute('tabindex', '-1'); });
  const naturalLeft = Math.round((await page.locator('#natural').boundingBox())!.x);
  await expect.poll(() => page.locator('[data-audit-tab-order="1"]').evaluate(mark => Math.round(mark.getBoundingClientRect().left))).toBe(naturalLeft);
  const cross = page.frameLocator('#cross');
  await page.locator('#cross').scrollIntoViewIfNeeded();
  await cross.locator('#positive').scrollIntoViewIfNeeded();
  await expect(cross.locator('[data-audit-tab-order="1"]')).toContainText('Cadre · 1');
  await cross.locator('#positive').focus(); await page.keyboard.press('Tab');
  await expect(cross.locator('#natural')).toBeFocused();
  await expect(allResults(page)).toHaveCount(0);
  await page.reload();
  await expect(cross.locator('[data-audit-tab-overlay]')).toHaveCount(1);
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Repères' }).click();
  await expect(tool).toBeChecked();
  await page.locator('[data-audit-help="tab-order"]').click();
  await expect(page.locator('#audit-help-tab-order')).toBeVisible();
  await testInfo.attach('tab-order.png', { body: await page.screenshot(), contentType: 'image/png' });
  await page.locator('[data-audit-stop]').click();
  await expect(page.locator('[data-audit-tab-overlay]')).toHaveCount(0);
  await expect(cross.locator('[data-audit-tab-overlay]')).toHaveCount(0);
  await tool.check(); await page.reload();
  await expect(cross.locator('[data-audit-tab-overlay]')).toHaveCount(1);
  await expect(allResults(page)).toHaveCount(0);
});

test('les huit familles front-end produisent des diagnostics contextualisés dans la page et les iframes', async ({ page, extension }, testInfo) => {
  await startFrontend(page, extension);
  for (const [check, count] of Object.entries({ LINK_ANCHOR_MISSING: 2, LINK_PLACEHOLDER: 2, LINK_NAME_MISSING: 2, BUTTON_NAME_MISSING: 2,
    REFERENCE_MISSING: 4, LABEL_INVALID: 2, HEADING_EMPTY: 2, HEADING_LEVEL_SKIP: 2,
    FIELD_NAME_MISSING: 2, FIELD_PLACEHOLDER_ONLY: 2, FIELD_ERROR_UNASSOCIATED: 2, RESPONSIVE_OVERFLOW: 2,
    IMG_BROKEN: 2, IMG_OVERSIZED: 2, CONTENT_PLACEHOLDER: 2, LINK_DEVELOPMENT: 2, PAGE_NOINDEX: 2 })) {
    await expect(findings(page, check)).toHaveCount(count);
  }
  await expect(findings(page, 'PAGE_NOINDEX').first()).toContainText('À vérifier');
  await expect(findings(page, 'BUTTON_NAME_MISSING').first()).toContainText('Erreur détectée');
  await findings(page, 'PAGE_NOINDEX').filter({ hasNotText: 'Iframe' }).click();
  await expect(page.locator('[data-audit-panel]')).toBeVisible();
  await expect(status(page)).toContainText('préproduction');
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await page.getByRole('checkbox', { name: 'Liens et boutons', exact: true }).uncheck();
  await expect(allResults(page)).toHaveCount(28);
  await expect(page.locator('[data-audit-count="BUTTON_NAME_MISSING"]')).toHaveText('2');
  await page.getByRole('checkbox', { name: 'Liens et boutons', exact: true }).check();
  await expect(allResults(page)).toHaveCount(36);
  await page.locator('#unnamed-button').evaluate(button => button.setAttribute('aria-label', 'Open'));
  await expect(findings(page, 'BUTTON_NAME_MISSING')).toHaveCount(1);
  await expect(allResults(page)).toHaveCount(35);
  await page.getByRole('tab', { name: 'Résultats' }).click();
  await expect(page.locator('[data-audit-heading-map]')).toHaveCount(0);
  await expect(page.locator('[data-audit-panel]')).not.toContainText('Plan des titres');
  await expect(status(page)).not.toContainText('Actualisation en cours');
  await testInfo.attach('frontend-panel.png', { body: await page.screenshot(), contentType: 'image/png' });
});

test('tous les contrôles restent actifs après rechargement et malgré une ancienne préférence désactivée', async ({ page, extension }) => {
  await extension.worker.evaluate(async () => {
    const api = (globalThis as unknown as { chrome: { storage: { local: { set: (value: unknown) => Promise<void> } } } }).chrome;
    await api.storage.local.set({ 'audit-preferences': { version: 1, filters: { typography: true, images: true }, autoScan: true, showImageAlts: false, frontEnd: false } });
  });
  await startFrontend(page, extension);
  await page.reload();
  await expect(allResults(page)).toHaveCount(36);
  await page.locator('[data-audit-launcher]').click();
  await expect(page.locator('[data-audit-front-end]')).toHaveCount(0);
  await expect(page.locator('[data-audit-export]')).toHaveCount(0);
  const other = await extension.context.newPage(); await other.goto('/fallback.html');
  await expect(other.locator('[data-audit-launcher]')).toHaveCount(0);
  await extension.inject(other); await other.locator('[data-audit-launcher]').click();
  await other.locator('[data-audit-analyze]').click();
  await expect(findings(other, 'PAGE_LANG_MISSING')).toHaveCount(1);
});

test('les contrôles d’images et de responsive suivent les changements et les événements de chargement', async ({ page, extension }) => {
  await startFrontend(page, extension);
  await page.locator('#wide').evaluate(element => { (element as HTMLElement).style.width = '600px'; });
  await expect(findings(page, 'RESPONSIVE_OVERFLOW')).toHaveCount(1);
  await page.setViewportSize({ width: 600, height: 800 });
  await expect(findings(page, 'RESPONSIVE_OVERFLOW')).toHaveCount(2);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(findings(page, 'RESPONSIVE_OVERFLOW')).toHaveCount(1);
  let failImage!: () => void;
  const pendingImage = new Promise<void>(resolve => { failImage = resolve; });
  await page.route('**/late-image.svg', async route => { await pendingImage; await route.fulfill({ status: 404, body: '' }); });
  await page.locator('main').evaluate(main => {
    const image = document.createElement('img'); image.src = '/late-image.svg'; image.alt = 'Late image'; image.width = 120; image.height = 80;
    const button = document.createElement('button'); button.id = 'late-button';
    main.append(image, button);
  });
  await expect(findings(page, 'BUTTON_NAME_MISSING')).toHaveCount(3);
  await expect(findings(page, 'IMG_BROKEN')).toHaveCount(2);
  failImage();
  await expect(findings(page, 'IMG_BROKEN')).toHaveCount(3);
  await expect(findings(page, 'IMG_OVERSIZED')).toHaveCount(2);
});

test('les listes consécutives marquent les deux listes, permettent leur navigation et suivent la séparation', async ({ page, extension }, testInfo) => {
  await start(page, extension, '/lists-and-fixes.html');
  await expect(referenceResults(page)).toHaveCount(8);
  await expect(page.locator('[data-audit-count="STRUCT_CONSECUTIVE_UL"]')).toHaveText('2');
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await page.getByRole('checkbox', { name: 'Typographie française' }).uncheck();
  await page.getByRole('checkbox', { name: 'Images' }).uncheck();
  await expect(referenceResults(page)).toHaveCount(2);
  await page.getByRole('tab', { name: 'Résultats' }).click();
  const main = referenceResults(page).filter({ hasNotText: 'Iframe' });
  await main.click();
  await expect(page.locator('[data-audit-mark][data-audit-list-part]')).toHaveCount(2);
  await main.locator('..').getByRole('button', { name: 'Voir la deuxième liste' }).click();
  await expect.poll(() => page.locator('#list-two').evaluate(element => {
    const rect = element.getBoundingClientRect(); return rect.top >= 0 && rect.bottom <= innerHeight;
  })).toBe(true);
  await testInfo.attach('consecutive-lists.png', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await page.getByRole('checkbox', { name: 'Structure du contenu' }).uncheck();
  await expect(referenceResults(page)).toHaveCount(0);
  await expect(marks(page)).toHaveCount(0);
  await expect(page.locator('[data-audit-count="STRUCT_CONSECUTIVE_UL"]')).toHaveText('2');
  await page.getByRole('checkbox', { name: 'Structure du contenu' }).check();
  await page.locator('#list-one').evaluate(element => element.after(document.createElement('p')));
  await expect(referenceResults(page)).toHaveCount(1);
  await expect(referenceResults(page).first()).toContainText('Iframe');
  await expect(page.locator('[data-audit-count="STRUCT_CONSECUTIVE_UL"]')).toHaveText('1');
});

test('les corrections individuelles préservent les balises, réanalysent en mode manuel et s’annulent sans écraser le site', async ({ page, extension }, testInfo) => {
  await start(page, extension, '/lists-and-fixes.html');
  await expect(referenceResults(page)).toHaveCount(8);
  await page.getByRole('checkbox', { name: 'Suivi automatique' }).uncheck();
  const original = await page.locator('#percent').innerHTML();
  const percent = () => referenceResults(page).filter({ hasText: 'Espace insécable avant %', hasNotText: 'Iframe' });
  const undo = page.locator('[data-audit-undo]');
  await percent().locator('..').locator('[data-audit-fix]').click();
  await expect.poll(() => page.locator('#percent').textContent()).toBe('25\u00a0%');
  await expect(page.locator('#percent span')).toHaveCount(1);
  await expect(page.locator('#percent em')).toHaveCount(1);
  await expect(referenceResults(page)).toHaveCount(7);
  await expect(undo).toBeEnabled();
  await referenceResults(page).filter({ hasText: 'Espace insécable après à', hasNotText: 'Iframe' }).locator('..').locator('[data-audit-fix]').click();
  await expect.poll(() => page.locator('#inline').textContent()).toBe('Aller à\u00a0Montréal');
  await expect(referenceResults(page)).toHaveCount(6);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(page.locator('#inline strong')).toHaveText('à');
  await expect(page.locator('#inline')).toHaveText('Aller à Montréal');
  await expect(referenceResults(page)).toHaveCount(7);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect.poll(() => page.locator('#percent').innerHTML()).toBe(original);
  await expect(referenceResults(page)).toHaveCount(8);
  await expect(undo).toBeDisabled();
  await percent().locator('..').locator('[data-audit-fix]').click();
  await expect(referenceResults(page)).toHaveCount(7);
  await expect(undo).toBeEnabled();
  await page.locator('#percent').evaluate(element => { element.textContent = '35\u00a0%'; });
  await undo.click();
  await expect(status(page)).toContainText('Annulation impossible');
  await expect.poll(() => page.locator('#percent').textContent()).toBe('35\u00a0%');
  await testInfo.attach('individual-correction.png', { body: await page.screenshot(), contentType: 'image/png' });
});

test('corrige et annule dans une iframe d’autre origine et refuse une annulation après navigation du cadre', async ({ page, extension }) => {
  await start(page, extension, '/lists-and-fixes.html');
  await expect(referenceResults(page)).toHaveCount(8);
  const cross = page.frameLocator('#fix-frame');
  const percent = () => referenceResults(page).filter({ hasText: 'Espace insécable avant %' }).filter({ hasText: 'Iframe' });
  const undo = page.locator('[data-audit-undo]');
  await percent().locator('..').locator('[data-audit-fix]').click();
  await expect.poll(() => cross.locator('#percent').textContent()).toBe('25\u00a0%');
  await expect(referenceResults(page)).toHaveCount(7);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(cross.locator('#percent')).toHaveText('25  %');
  await expect(referenceResults(page)).toHaveCount(8);
  await expect(undo).toBeDisabled();
  await percent().locator('..').locator('[data-audit-fix]').click();
  await expect(referenceResults(page)).toHaveCount(7);
  await page.locator('#fix-frame').evaluate(element => { (element as HTMLIFrameElement).src = 'http://localhost:4173/frames-child.html?clean'; });
  await expect(referenceResults(page)).toHaveCount(4);
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(status(page)).toContainText('Annulation impossible');
  await expect.poll(() => cross.locator('#problem').textContent()).toBe('25\u00a0%');
  await expect(undo).toBeDisabled();
});

test('affiche les alt sur les images avec quatre repères, suit les changements et préserve les liens', async ({ page, extension }, testInfo) => {
  await page.goto('/image-alts.html');
  await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Repères' }).click();
  const toggle = page.getByRole('checkbox', { name: 'Textes alternatifs des images' });
  await toggle.check();
  await expect(page.locator('[data-audit-alt-state="missing"]')).toHaveCount(1);
  await expect(page.locator('[data-audit-alt-state="empty"]')).toHaveCount(1);
  await expect(page.locator('[data-audit-alt-state="short"]')).toHaveText('alt court · 3 mots — Montagnes au soleil');
  await expect(page.locator('[data-audit-alt-state="text"]').first()).toContainText('Une rivière traverse la vallée');
  await expect(referenceResults(page)).toHaveCount(0);
  await expect(status(page)).toHaveText('Prêt à analyser cette page.');
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await page.getByRole('checkbox', { name: 'Images' }).uncheck();
  await page.getByRole('checkbox', { name: 'Suivi automatique' }).uncheck();
  await page.locator('[data-audit-launcher]').click();
  await testInfo.attach('image-alts.png', { body: await page.screenshot(), contentType: 'image/png' });
  const clipped = page.locator('[data-audit-alt-state="text"]').filter({ hasText: 'Une image dans un conteneur défilant' });
  const clipBounds = await page.locator('#clip').boundingBox();
  await expect.poll(async () => {
    const mark = await clipped.boundingBox();
    return mark && clipBounds && Math.abs(mark.width - clipBounds.width) < 2 && Math.abs(mark.height - clipBounds.height) < 2;
  }).toBe(true);
  await page.locator('#clip').evaluate(element => { element.scrollTop = 50; element.scrollLeft = 35; });
  await expect.poll(async () => Math.round((await clipped.boundingBox())?.width ?? 0)).toBe(280);
  await page.locator('#image-link').click();
  await expect(page).toHaveURL(/#clicked$/);
  await page.locator('#short').evaluate(image => image.setAttribute('alt', ''));
  await expect(page.locator('[data-audit-alt-state="empty"]')).toHaveCount(2);
  await page.locator('#missing').evaluate(image => image.setAttribute('alt', 'Un paysage de montagnes au soleil'));
  await expect(page.locator('[data-audit-alt-state="missing"]')).toHaveCount(0);
  await page.locator('#empty').evaluate(image => { (image as HTMLElement).hidden = true; });
  await expect(page.locator('[data-audit-alt-state="empty"]')).toHaveCount(1);
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Repères' }).click();
  await toggle.uncheck();
  await expect(page.locator('[data-audit-alt-overlay]')).toHaveCount(0);
});

test('les badges de titres affichent H1 à H6 et suivent les mutations et le défilement sans modifier le site', async ({ page, extension }, testInfo) => {
  await page.goto('/heading-levels.html'); await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Repères' }).click();
  const option = page.getByRole('checkbox', { name: 'Niveaux de titres (H1–H6)', exact: true });
  await option.check();
  const badges = page.locator('[data-audit-heading-level]');
  await expect(badges).toHaveCount(6);
  await expect(badges).toHaveText(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
  await expect(allResults(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Heading one', level: 1 })).toHaveCount(1);
  await page.locator('[data-audit-help="heading-levels"]').click();
  await expect(page.locator('#audit-help-heading-levels')).toBeVisible();
  await testInfo.attach('heading-levels.png', { body: await page.screenshot(), contentType: 'image/png' });
  await page.locator('#second').evaluate(heading => { heading.outerHTML = '<h4 id="second">Heading two</h4>'; });
  await expect(page.locator('[data-audit-heading-level="2"]')).toHaveCount(0);
  await expect(page.locator('[data-audit-heading-level="4"]')).toHaveCount(2);
  await page.locator('h5').evaluate(heading => { heading.setAttribute('hidden', ''); });
  await expect(badges).toHaveCount(5);
  await page.getByRole('link', { name: 'Heading one', exact: true }).click();
  await expect(page).toHaveURL(/#second$/u);
  await page.locator('#scroll').scrollIntoViewIfNeeded();
  await page.locator('#scroll').evaluate(element => { element.scrollTop = 180; });
  await expect(page.locator('[data-audit-heading-level="2"]')).toHaveCount(1);
  const clipped = await page.locator('[data-audit-heading-level="2"]').boundingBox();
  const container = await page.locator('#scroll').boundingBox();
  expect(clipped!.y).toBeGreaterThanOrEqual(container!.y);
  expect(clipped!.y + clipped!.height).toBeLessThanOrEqual(container!.y + container!.height);
  await option.uncheck();
  await expect(page.locator('[data-audit-heading-overlay]')).toHaveCount(0);
});

test('les niveaux de titres fonctionnent dans les iframes et reprennent après rechargement sans analyse', async ({ page, extension }) => {
  await page.goto('/frames.html'); await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Repères' }).click();
  const option = page.getByRole('checkbox', { name: 'Niveaux de titres (H1–H6)', exact: true });
  await option.check();
  const cross = page.frameLocator('#cross');
  await expect(cross.locator('[data-audit-heading-overlay]')).toHaveCount(1);
  await page.locator('#cross').scrollIntoViewIfNeeded();
  await cross.locator('h1').scrollIntoViewIfNeeded();
  await expect(cross.locator('[data-audit-heading-level="1"]')).toHaveCount(1);
  await cross.locator('h1').evaluate(heading => { heading.outerHTML = '<h3>Updated frame heading</h3>'; });
  await expect(cross.locator('[data-audit-heading-level="3"]')).toHaveCount(1);
  await expect(allResults(page)).toHaveCount(0);
  await page.reload();
  await expect(cross.locator('[data-audit-heading-overlay]')).toHaveCount(1);
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Repères' }).click();
  await expect(option).toBeChecked();
  await page.getByRole('checkbox', { name: 'Suivi automatique', exact: true }).uncheck();
  await page.getByRole('checkbox', { name: 'Textes alternatifs des images', exact: true }).check();
  await expect(cross.locator('[data-audit-alt-overlay]')).toHaveCount(1);
  await expect(cross.locator('[data-audit-heading-overlay]')).toHaveCount(1);
  await page.locator('[data-audit-launcher]').click();
  await expect(page.locator('[data-audit-heading-overlay]')).toHaveCount(1);
  await page.locator('[data-audit-launcher]').click();
  await page.locator('[data-audit-stop]').click();
  await expect(page.locator('[data-audit-heading-overlay]')).toHaveCount(0);
  await expect(cross.locator('[data-audit-heading-overlay]')).toHaveCount(0);
  await expect(cross.locator('[data-audit-alt-overlay]')).toHaveCount(0);
  await expect(option).not.toBeChecked();
  await option.check();
  await page.reload();
  await expect(cross.locator('[data-audit-heading-overlay]')).toHaveCount(1);
  await expect(allResults(page)).toHaveCount(0);
});

test('l’outil alt fonctionne dans les iframes avant analyse, reprend après rechargement et se nettoie à l’arrêt', async ({ page, extension }) => {
  await page.goto('/frames.html');
  await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Repères' }).click();
  await page.getByRole('checkbox', { name: 'Textes alternatifs des images' }).check();
  const cross = page.frameLocator('#cross');
  await expect(cross.locator('[data-audit-alt-overlay]')).toHaveCount(1);
  await page.locator('#cross').scrollIntoViewIfNeeded();
  await cross.locator('img').scrollIntoViewIfNeeded();
  await expect(cross.locator('[data-audit-alt-state="missing"]')).toHaveCount(1);
  await cross.locator('img').evaluate(image => image.setAttribute('alt', 'Un petit bateau'));
  await expect(cross.locator('[data-audit-alt-state="short"]')).toContainText('3 mots — Un petit bateau');
  await expect(referenceResults(page)).toHaveCount(0);
  await page.reload();
  await expect(cross.locator('[data-audit-alt-overlay]')).toHaveCount(1);
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Repères' }).click();
  await expect(page.getByRole('checkbox', { name: 'Textes alternatifs des images' })).toBeChecked();
  await page.locator('[data-audit-stop]').click();
  await expect(page.locator('[data-audit-alt-overlay]')).toHaveCount(0);
  await expect(cross.locator('[data-audit-alt-overlay]')).toHaveCount(0);
  await expect(page.getByRole('checkbox', { name: 'Textes alternatifs des images' })).not.toBeChecked();
  await page.getByRole('checkbox', { name: 'Textes alternatifs des images' }).check();
  await expect(cross.locator('[data-audit-alt-overlay]')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('[data-audit-alt-overlay]')).toHaveCount(1);
  await expect(cross.locator('[data-audit-alt-overlay]')).toHaveCount(1);
  await expect(referenceResults(page)).toHaveCount(0);
});

async function operation(page: Page, name: string): Promise<void> {
  await page.evaluate(action => {
    const fixture = (window as unknown as { fixture: { run: (name: string) => void } }).fixture;
    fixture.run(action);
  }, name);
}

async function start(page: Page, extension: ExtensionFixture, path = '/dynamic.html'): Promise<void> {
  await page.goto(path);
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(0);
  await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.locator('[data-audit-analyze]').click();
  await expect(status(page)).not.toHaveText('Analyse en cours…');
}

async function siteHighlightPreserved(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => {
    return (window as unknown as { fixture: { hasSiteHighlight: () => boolean } }).fixture.hasSiteHighlight();
  })).toBe(true);
}

async function extensionHighlightCount(page: Page): Promise<number> {
  return page.evaluate(() => Array.from(CSS.highlights.entries())
    .filter(([name]) => name.startsWith('web-audit-') && !name.endsWith('-selected'))
    .reduce((total, [, highlight]) => total + highlight.size, 0));
}

test('les sept règles affichent les comptes attendus et leurs filtres restent cohérents', async ({ page, extension }, testInfo) => {
  await start(page, extension, '/cases.html');
  await hideAdditionalFamilies(page);
  const expectations = JSON.parse(await readFile(resolve('tests/fixtures/expectations.json'), 'utf8')) as {
    totals: { all: number; byCheck: Record<string, number> };
  };
  await expect(referenceResults(page)).toHaveCount(expectations.totals.all);
  for (const [id, count] of Object.entries(expectations.totals.byCheck)) {
    await expect(page.locator(`[data-audit-count="${id}"]`)).toHaveText(String(count));
  }
  await page.getByRole('checkbox', { name: 'Typographie française' }).uncheck();
  await page.getByRole('checkbox', { name: 'Images' }).uncheck();
  await page.getByRole('checkbox', { name: 'Structure du contenu' }).uncheck();
  for (const [id, count] of Object.entries(expectations.totals.byCheck)) {
    const input = page.locator(`[data-audit-rule="${id}"]`);
    const group = input.locator('xpath=ancestor::details[1]');
    if (await group.count() && await group.getAttribute('open') === null) await group.locator('summary').click();
    await input.check();
    await expect(referenceResults(page)).toHaveCount(count);
    await input.uncheck();
    await expect(referenceResults(page)).toHaveCount(0);
    await expect(page.locator(`[data-audit-count="${id}"]`)).toHaveText(String(count));
  }
  await expect(status(page)).toHaveText('Toutes les règles sont masquées. Ouvrez les filtres pour afficher des résultats.');
  await page.getByRole('checkbox', { name: 'Typographie française' }).check();
  await page.getByRole('checkbox', { name: 'Images' }).check();
  await expect(referenceResults(page)).toHaveCount(expectations.totals.all);
  await testInfo.attach('seven-rules-panel.png', { body: await page.screenshot(), contentType: 'image/png' });
});

test('les filtres par règle mettent aussi à jour les marques et compteurs des iframes', async ({ page, extension }) => {
  await start(page, extension, '/frames.html');
  await expect(referenceResults(page)).toHaveCount(9);
  const cross = page.frameLocator('#cross');
  await cross.locator('body').evaluate(body => {
    const p = document.createElement('p');
    p.id = 'extra-rule';
    p.textContent = 'Attention: Il y retourne';
    body.append(p);
  });
  await expect(referenceResults(page)).toHaveCount(11);
  await expect(page.locator('[data-audit-count="FR_NBSP_COLON"]')).toHaveText('1');
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await page.locator('[data-audit-family="typography"] summary').click();
  await page.locator('[data-audit-rule="FR_NBSP_PERCENT"]').uncheck();
  await expect(referenceResults(page)).toHaveCount(6);
  await expect(page.locator('[data-audit-count="FR_NBSP_PERCENT"]')).toHaveText('5');
  await expect.poll(() => cross.locator('body').evaluate(() => {
    const highlights = (CSS as unknown as { highlights: Map<string, { size: number }> }).highlights;
    return [...highlights].filter(([key]) => key.startsWith('web-audit-') && !key.endsWith('-selected'))
      .reduce((sum, [, highlight]) => sum + highlight.size, 0);
  })).toBe(2);
  await cross.locator('#extra-rule').evaluate(element => { element.textContent = 'Attention : Suite : Il y retourne'; });
  await expect(referenceResults(page)).toHaveCount(7);
  await expect(page.locator('[data-audit-count="FR_NBSP_COLON"]')).toHaveText('2');
  await page.locator('[data-audit-rule="FR_NBSP_COLON"]').uncheck();
  await expect(referenceResults(page)).toHaveCount(5);
  await expect(page.locator('[data-audit-count="FR_NBSP_COLON"]')).toHaveText('2');
});

test('les préférences survivent à la fermeture du navigateur sans activer les nouveaux onglets', async ({ page, extension }) => {
  await start(page, extension);
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await page.locator('[data-audit-family="typography"] summary').click();
  await page.locator('[data-audit-rule="FR_NBSP_Y"]').uncheck();
  await page.locator('[data-audit-rule="FR_NBSP_COLON"]').uncheck();
  await page.getByRole('checkbox', { name: 'Suivi automatique' }).uncheck();
  await expect.poll(() => extension.worker.evaluate(async () => {
    const api = (globalThis as unknown as { chrome: { storage: { local: { get: (key: string) => Promise<Record<string, unknown>> } } } }).chrome;
    return (await api.storage.local.get('audit-preferences'))['audit-preferences'];
  })).toEqual({ version: 1, filters: { typography: true, images: true, rules: { FR_NBSP_COLON: false, FR_NBSP_Y: false } }, autoScan: false, showImageAlts: false, showHeadingLevels: false, showTabOrder: false, excludeMediaFrames: false });
  await extension.restart();
  const next = await extension.context.newPage();
  await next.goto(`${BASE_URL}/performance.html?size=small`);
  await expect(next.locator('[data-audit-launcher]')).toHaveCount(0);
  await extension.inject(next);
  await next.locator('[data-audit-launcher]').click();
  await expect(next.locator('[data-audit-rule="FR_NBSP_Y"]')).not.toBeChecked();
  await expect(next.locator('[data-audit-rule="FR_NBSP_COLON"]')).not.toBeChecked();
  await expect(next.locator('[data-audit-rule="FR_NBSP_PERCENT"]')).toBeChecked();
  await expect(next.getByRole('checkbox', { name: 'Suivi automatique' })).not.toBeChecked();
  await expect(status(next)).toHaveText('Prêt à analyser cette page.');
  await next.locator('[data-audit-analyze]').click();
  await expect(referenceResults(next)).toHaveCount(50);
  await expect(status(next)).toContainText('50 signalements affichés sur 70');
});

test('le manifeste distribué reste MV3 et utilise seulement les permissions prévues', async () => {
  const manifest = JSON.parse(await readFile(join(BUILD, 'manifest.json'), 'utf8')) as ExtensionManifest;
  expect(manifest.manifest_version).toBe(3);
  expect([...(manifest.permissions ?? [])].sort()).toEqual(['activeTab', 'scripting', 'storage', 'webNavigation'].sort());
  expect(manifest.host_permissions).toEqual(['http://*/*', 'https://*/*', 'file:///*']);
  expect(manifest.content_scripts ?? []).toEqual([]);
  expect(manifest.background?.service_worker).toBeTruthy();
});

test('une page protégée produit un indicateur et une explication accessibles hors de la page', async ({ page, extension }) => {
  const tabId = await extension.worker.evaluate(async () => {
    const api = (globalThis as unknown as { chrome: ChromeTestAPI }).chrome;
    const tab = await api.tabs.create({ url: 'chrome://extensions/', active: false });
    if (tab.id === undefined) throw new Error('Onglet protégé introuvable');
    return tab.id;
  });
  expect(await extension.retry(tabId)).toBe(false);
  const error = await extension.worker.evaluate(async id => {
    const api = (globalThis as unknown as { chrome: ChromeTestAPI }).chrome;
    return {
      badge: await api.action.getBadgeText({ tabId: id }),
      title: await api.action.getTitle({ tabId: id }),
      popup: await api.action.getPopup({ tabId: id }),
    };
  }, tabId);
  expect(error.badge).toBe('!');
  expect(error.title).toContain('Impossible de vérifier cette page');
  expect(error.popup).toContain('activation-error.html');
  await page.goto(error.popup);
  await expect(page.getByRole('heading', { name: 'Impossible de vérifier cette page' })).toBeVisible();
  await expect(page.locator('#explanation')).toContainText('Le navigateur protège certaines pages');
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.locator('#status')).toContainText('Cette page reste inaccessible');
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(0);
});

test('l’injection est à la demande et répétable sans installer une deuxième interface', async ({ page, extension }) => {
  await page.goto('/dynamic.html');
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(0);
  await extension.inject(page);
  await extension.inject(page);
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(1);
  await expect(page.locator('[data-audit-panel]')).toHaveCount(1);
  await expect(page.locator('[data-audit-panel]')).toBeVisible();
  await page.locator('[data-audit-analyze]').click();
  await expect(status(page)).toHaveText('Analyse terminée · Suivi en direct');
  await siteHighlightPreserved(page);
  await page.reload();
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(1);
  await expect(status(page)).toHaveText('Analyse terminée · Suivi en direct');
  await operation(page, 'add-image');
  await expect(referenceResults(page)).toHaveCount(1);
});

test('l’activation suit le même onglet avant analyse et l’arrêt désactive la reprise', async ({ page, extension }) => {
  await page.goto('/dynamic.html');
  await extension.inject(page);
  await page.goto('/fallback.html');
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(1);
  await expect(status(page)).toHaveText('Prêt à analyser cette page.');
  await expect(referenceResults(page)).toHaveCount(0);
  await page.locator('[data-audit-launcher]').click();
  await page.locator('[data-audit-stop]').click();
  await extension.inject(page);
  await expect(page.locator('[data-audit-stop]')).toBeEnabled();
  await page.locator('[data-audit-stop]').click();
  await page.goto('/dynamic.html');
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(0);
});

test('le suivi traverse les sites dans le même onglet sans activer les autres onglets', async ({ page, extension }) => {
  await start(page, extension);
  await operation(page, 'add-image');
  await expect(referenceResults(page)).toHaveCount(1);
  await page.goto('http://localhost:4173/fallback.html');
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(1);
  await expect(referenceResults(page)).toHaveCount(1);
  await expect(referenceResults(page).first()).toContainText('Espace insécable avant %');

  const other = await extension.context.newPage();
  await other.goto('/dynamic.html');
  await expect(other.locator('[data-audit-launcher]')).toHaveCount(0);
  await other.reload();
  await expect(other.locator('[data-audit-launcher]')).toHaveCount(0);

  await page.locator('[data-audit-launcher]').click();
  await page.locator('[data-audit-stop]').click();
  await page.goto('/dynamic.html');
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(0);
});

test('le suivi reprend après retour et avance dans l’historique', async ({ page, extension }) => {
  await start(page, extension, '/fallback.html');
  await expect(referenceResults(page)).toHaveCount(1);
  await page.goto('/dynamic.html');
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(1);
  await expect(status(page)).toHaveText('Analyse terminée · Suivi en direct');
  await page.goBack();
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(1);
  await expect(referenceResults(page)).toHaveCount(1);
  await expect(status(page)).toContainText('Suivi en direct');
  await page.goForward();
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(1);
  await expect(status(page)).toHaveText('Analyse terminée · Suivi en direct');
  await operation(page, 'add-image');
  await expect(referenceResults(page)).toHaveCount(1);
});

test('les filtres proposent espaces, alt, les deux ou aucun dans la liste et sur la page', async ({ page, extension }, testInfo) => {
  await start(page, extension);
  await hideAdditionalFamilies(page);
  await page.getByRole('checkbox', { name: 'Structure du contenu' }).uncheck();
  await operation(page, 'replace');
  await expect(referenceResults(page)).toHaveCount(3);
  const typography = page.getByRole('checkbox', { name: 'Typographie française' });
  const images = page.getByRole('checkbox', { name: 'Images' });
  await expect(typography).toBeChecked();
  await expect(images).toBeChecked();
  await expect.poll(() => extensionHighlightCount(page)).toBe(2);
  await testInfo.attach('filtres.png', { body: await page.screenshot(), contentType: 'image/png' });

  await images.uncheck();
  await expect(referenceResults(page)).toHaveCount(2);
  await expect(referenceResults(page).filter({ hasText: 'Attribut alt absent' })).toHaveCount(0);
  await expect(marks(page)).toHaveCount(0);
  await expect.poll(() => extensionHighlightCount(page)).toBe(2);
  await images.check();
  await typography.uncheck();
  await expect(referenceResults(page)).toHaveCount(1);
  await expect(referenceResults(page).first()).toContainText('Attribut alt absent');
  await expect(marks(page)).toHaveCount(1);
  await expect.poll(() => extensionHighlightCount(page)).toBe(0);
  await images.uncheck();
  await expect(referenceResults(page)).toHaveCount(0);
  await expect(marks(page)).toHaveCount(0);
  await expect.poll(() => extensionHighlightCount(page)).toBe(0);
  await expect(status(page)).toHaveText('Toutes les règles sont masquées. Ouvrez les filtres pour afficher des résultats.');
  await siteHighlightPreserved(page);
  await operation(page, 'add-percent');
  await expect(status(page)).toHaveText('Toutes les règles sont masquées. Ouvrez les filtres pour afficher des résultats.');
  await expect(referenceResults(page)).toHaveCount(0);
  await typography.check();
  await images.check();
  await expect(referenceResults(page)).toHaveCount(4);
});

test('les filtres restent propres à l’onglet après navigation, rechargement, arrêt et réactivation', async ({ page, extension }) => {
  await start(page, extension);
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await page.getByRole('checkbox', { name: 'Typographie française' }).uncheck();
  await page.goto('/fallback.html');
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(1);
  await expect(status(page)).toContainText('1 signalement affiché sur 2');
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await expect(page.getByRole('checkbox', { name: 'Typographie française' })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Images' })).toBeChecked();
  await page.reload();
  await expect(status(page)).toContainText('masqué par les filtres');
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await expect(page.getByRole('checkbox', { name: 'Typographie française' })).not.toBeChecked();
  await page.getByRole('checkbox', { name: 'Images' }).uncheck();
  await page.getByRole('checkbox', { name: 'Structure du contenu' }).uncheck();
  await hideAdditionalFamilies(page);
  await page.goBack();
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(1);
  await expect(status(page)).toHaveText('Toutes les règles sont masquées. Ouvrez les filtres pour afficher des résultats.');
  const panel = page.locator('[data-audit-panel]');
  if (!await panel.isVisible()) await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await expect(page.getByRole('checkbox', { name: 'Typographie française' })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Images' })).not.toBeChecked();
  await page.locator('[data-audit-stop]').click();
  await page.goto('/fallback.html');
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(0);
  await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await expect(page.getByRole('checkbox', { name: 'Typographie française' })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Images' })).not.toBeChecked();

  const other = await extension.context.newPage();
  await other.goto('/dynamic.html?other-tab');
  await extension.inject(other);
  await other.locator('[data-audit-launcher]').click();
  await other.getByRole('tab', { name: 'Filtres' }).click();
  await expect(other.getByRole('checkbox', { name: 'Typographie française' })).not.toBeChecked();
  await expect(other.getByRole('checkbox', { name: 'Images' })).not.toBeChecked();
});

test('le rescan peut être désactivé tout en gardant l’analyse manuelle et la fermeture par le bouton', async ({ page, extension }, testInfo) => {
  await start(page, extension);
  await expect(page.getByRole('button', { name: 'Fermer', exact: true })).toHaveCount(0);
  await expect(page.getByText('Espaces vérifiées : avant % et après à (règle personnalisée).', { exact: true })).toHaveCount(0);
  const autoScan = page.getByRole('checkbox', { name: 'Suivi automatique' });
  await expect(autoScan).toBeChecked();
  await autoScan.uncheck();
  await operation(page, 'add-image');
  await expect(status(page)).toContainText('La page a changé');
  await expect(referenceResults(page)).toHaveCount(0);
  await expect(page.locator('[data-audit-analyze]')).toBeEnabled();
  await page.locator('[data-audit-analyze]').click();
  await expect(referenceResults(page)).toHaveCount(1);
  await expect(status(page)).toContainText('Suivi manuel');
  await testInfo.attach('rescan-manuel.png', { body: await page.screenshot(), contentType: 'image/png' });
  await page.locator('[data-audit-launcher]').click();
  await expect(page.locator('[data-audit-panel]')).toBeHidden();
  await page.locator('[data-audit-launcher]').click();
  await expect(page.locator('[data-audit-panel]')).toBeVisible();
  await operation(page, 'add-percent');
  await expect(status(page)).toContainText('La page a changé');
  await expect(referenceResults(page)).toHaveCount(1);
  await autoScan.check();
  await expect(referenceResults(page)).toHaveCount(2);
  await expect(status(page)).toContainText('Suivi en direct');
});

test('le panneau occupe la hauteur disponible et le dernier scan reste visible en mode manuel', async ({ page, extension }) => {
  await start(page, extension, '/fallback.html');
  const panel = page.locator('[data-audit-panel]');
  const launcher = page.locator('[data-audit-launcher]');
  await expect(launcher).toHaveAttribute('aria-label', 'Replier l’inspecteur');
  await expect(launcher).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).not.toContainText('Page et iframes accessibles');
  const bounds = await panel.boundingBox();
  expect(bounds).not.toBeNull();
  expect(bounds!.y).toBe(0);
  expect(bounds!.height).toBe(page.viewportSize()!.height);
  await page.getByRole('checkbox', { name: 'Suivi automatique' }).uncheck();
  await expect(referenceResults(page)).toHaveCount(1);
  await page.locator('[data-case="no-language-percent"]').evaluate(element => { element.textContent = '50 %'; });
  await expect(status(page)).toContainText('Réanalysez pour actualiser les résultats');
  await expect(referenceResults(page)).toHaveCount(1);
  await expect(referenceResults(page).first()).toContainText('25 %');
  await referenceResults(page).first().click();
  await expect(status(page)).toContainText('Cette cible a changé');
  await expect(referenceResults(page)).toHaveCount(1);
  await page.locator('[data-audit-analyze]').click();
  await expect(referenceResults(page)).toHaveCount(1);
  await expect(referenceResults(page).first()).toContainText('50 %');
});

test('le mode manuel reste actif après rechargement et navigation dans le même onglet', async ({ page, extension }) => {
  await start(page, extension);
  await page.getByRole('checkbox', { name: 'Suivi automatique' }).uncheck();
  await page.reload();
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(1);
  await expect(status(page)).toHaveText('Prêt à analyser cette page.');
  await page.locator('[data-audit-launcher]').click();
  await expect(page.getByRole('checkbox', { name: 'Suivi automatique' })).not.toBeChecked();
  await page.goto('/fallback.html');
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(1);
  await expect(status(page)).toHaveText('Prêt à analyser cette page.');
  await expect(referenceResults(page)).toHaveCount(0);
  await page.locator('[data-audit-launcher]').click();
  await expect(page.getByRole('checkbox', { name: 'Suivi automatique' })).not.toBeChecked();
  await page.locator('[data-audit-analyze]').click();
  await expect(referenceResults(page)).toHaveCount(1);
  await expect(status(page)).toContainText('Suivi manuel');
});

for (const mode of ['srcdoc', 'redirection']) {
  test(`exclut H5P dans editorFrame après ${mode}`, async ({ page, extension }) => {
    const h5pURL = 'https://lecentrefranco1.h5p.com/content/1292967715484710508/embed';
    const h5pBody = `<html lang='fr'><head><title>H5P</title></head><body><h1>H5P</h1><p>25%</p><iframe title='Enfant' src='https://nested.example.test/'></iframe></body></html>`;
    await page.route('https://**/*', route => {
      const url = route.request().url();
      if (url === h5pURL) return route.fulfill({ contentType: 'text/html', body: '<script>location.replace("https://cdn.example.test/content")</script>' });
      const body = url === 'https://private.example.test/'
        ? `<html lang="fr"><head><title>Leçon</title></head><body><h1>Leçon</h1><p>99%</p><iframe id="editorFrame" title="Éditeur" src="https://editor.example.test/"></iframe></body></html>`
        : url === 'https://editor.example.test/'
          ? `<html lang="fr"><head><title>Éditeur</title></head><body><h1>Éditeur</h1><p>50%</p><iframe id="h5p" title="H5P" src="${h5pURL}" ${mode === 'srcdoc' ? `srcdoc="${h5pBody}"` : ''}></iframe></body></html>`
          : url === 'https://cdn.example.test/content' ? h5pBody
            : '<html lang="fr"><head><title>Enfant</title></head><body><h1>Enfant</h1><p>75%</p></body></html>';
      return route.fulfill({ contentType: 'text/html', body });
    });
    await page.goto('https://private.example.test/');
    await expect(page.frameLocator('#editorFrame').frameLocator('#h5p').locator('p')).toHaveText('25%');
    await extension.inject(page);
    await page.locator('[data-audit-launcher]').click();
    await page.locator('[data-audit-analyze]').click();
    await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(4);
    await page.getByRole('tab', { name: 'Filtres' }).click();
    await page.locator('[data-audit-exclude-media-frames]').check();
    await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(2);
    const h5p = page.frameLocator('#editorFrame').frameLocator('#h5p');
    await expect(h5p.locator('[data-audit-mark]')).toHaveCount(0);
    await expect(h5p.frameLocator('iframe').locator('[data-audit-mark]')).toHaveCount(0);
    if (mode === 'srcdoc') {
      await page.frameLocator('#editorFrame').locator('#h5p').evaluate(element => { (element as HTMLIFrameElement).src = 'https://allowed.example.test/'; });
      await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(4);
      await page.frameLocator('#editorFrame').locator('#h5p').evaluate((element, src) => { (element as HTMLIFrameElement).src = src; }, h5pURL);
      await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(2);
    }
  });
}

test('exclut aussi les iframes dont le src H5P charge un document srcdoc', async ({ page, extension }) => {
  await page.route('https://lesson.example.test/**', route => route.fulfill({ contentType: 'text/html', body:
    `<!doctype html><html lang="fr"><head><title>Leçon</title></head><body><h1>Leçon</h1><p>99%</p>
      <iframe id="h5p" title="H5P" src="https://lecentrefranco1.h5p.com/content/1"
        srcdoc="<!doctype html><html lang='fr'><head><title>H5P</title></head><body><h1>H5P</h1><p>25%</p></body></html>"></iframe>
      </body></html>`,
  }));
  await page.goto('https://lesson.example.test/');
  await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await page.locator('[data-audit-exclude-media-frames]').check();
  await page.locator('[data-audit-analyze]').click();
  await expect(status(page)).toContainText('Suivi en direct');
  await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(1);
  await expect(findings(page, 'FR_NBSP_PERCENT')).toContainText('99%');
  await expect(page.frameLocator('#h5p').locator('[data-audit-mark]')).toHaveCount(0);
});

test('exclut les iframes H5P et médias, leurs descendants et mémorise le choix', async ({ page, extension }) => {
  const mainURL = 'https://lesson.example.test/';
  await page.route('https://**/*', route => {
    const url = route.request().url();
    return route.fulfill({ contentType: 'text/html', body: url === mainURL
      ? `<!doctype html><html lang="fr"><head><title>Leçon</title></head><body><h1>Leçon</h1><p>99%</p>
          <iframe id="h5p" title="H5P" src="https://lecentrefranco1.h5p.com/content/1"></iframe>
          <iframe id="media" title="Média" src="https://media.centrefran.co/embed/1"></iframe>
          <iframe id="normal" title="Autre" src="https://other.example.test/"></iframe></body></html>`
      : `<!doctype html><html lang="fr"><head><title>Contenu</title></head><body><h1>Contenu</h1><p>25%</p>
          ${url.startsWith('https://lecentrefranco1.h5p.com/') ? '<iframe title="Imbriqué" src="https://nested.example.test/"></iframe>' : ''}
          </body></html>`,
    });
  });
  await page.goto(mainURL);
  await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.locator('[data-audit-analyze]').click();
  await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(5);
  await page.getByRole('tab', { name: 'Repères' }).click();
  await page.locator('[data-audit-heading-levels]').check();
  await expect(page.frameLocator('#h5p').locator('[data-audit-heading-level]')).toHaveCount(1);
  await page.getByRole('tab', { name: 'Filtres' }).click();
  const exclusion = page.getByRole('checkbox', { name: 'Exclure les iframes H5P et médias', exact: true });
  await expect(exclusion).not.toBeChecked();
  await exclusion.check();
  await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(2);
  await expect(page.frameLocator('#h5p').locator('[data-audit-heading-level]')).toHaveCount(0);
  await expect(page.frameLocator('#media').locator('[data-audit-heading-level]')).toHaveCount(0);
  await expect(page.frameLocator('#h5p').frameLocator('iframe').locator('[data-audit-heading-level]')).toHaveCount(0);
  await expect(page.frameLocator('#normal').locator('[data-audit-heading-level]')).toHaveCount(1);
  await expect(status(page)).not.toContainText('Analyse partielle');
  await page.reload();
  await page.locator('[data-audit-launcher]').click();
  await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(2);
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await expect(exclusion).toBeChecked();
  await page.locator('[data-audit-stop]').click();
  await expect(exclusion).toBeChecked();
  await page.locator('[data-audit-analyze]').click();
  await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(2);
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await exclusion.uncheck();
  await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(5);
  await page.locator('[data-audit-auto-scan]').uncheck();
  await exclusion.check();
  await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(2);
  await exclusion.uncheck();
  await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(2);
  await page.locator('[data-audit-analyze]').click();
  await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(5);
});

for (const childOrigin of ['https://coursebuilder.centrefran.co', 'https://editor.example.test']) {
  test(`CourseBuilder analyse seulement editorFrame (${childOrigin})`, async ({ page, extension }) => {
    const childURL = `${childOrigin}/child.html`;
    await page.route('https://**/*', route => route.fulfill({ contentType: 'text/html', body:
      route.request().url() === 'https://coursebuilder.centrefran.co/'
        ? `<!doctype html><html lang="fr"><head><title>CourseBuilder</title></head><body>
          <h1>Interface</h1><p>99%</p><iframe id="other" title="Autre" src="${childURL}"></iframe>
          <iframe id="editorFrame" title="Éditeur" src="${childURL}" style="width:600px;height:300px"></iframe>
          </body></html>`
        : `<!doctype html><html lang="fr"><head><title>Contenu</title></head><body>
          <h1>Leçon</h1><p>25%</p><iframe title="Imbriqué" srcdoc="<html lang='fr'><head><title>Imbriqué</title></head><body><p>75%</p></body></html>"></iframe>
          </body></html>`,
    }));
    await page.goto('https://coursebuilder.centrefran.co/');
    await extension.inject(page);
    await page.locator('[data-audit-launcher]').click();
    await page.locator('[data-audit-analyze]').click();
    await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(1);
    await expect(findings(page, 'FR_NBSP_PERCENT')).toContainText('25%');
    await expect(status(page)).not.toContainText('Actualisation en cours');
    await expect(page.locator('[data-audit-mark]')).toHaveCount(0);
    await expect(page.frameLocator('#other').locator('[data-audit-mark]')).toHaveCount(0);
    await page.getByRole('tab', { name: 'Repères' }).click();
    await page.locator('[data-audit-heading-levels]').check();
    await expect(page.frameLocator('#editorFrame').locator('[data-audit-heading-level]')).toHaveCount(1);
    await expect(page.locator('[data-audit-heading-level]')).toHaveCount(0);
    await expect(page.frameLocator('#other').locator('[data-audit-heading-level]')).toHaveCount(0);
    await page.locator('#editorFrame').evaluate(element => { element.id = 'former-editor'; });
    await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(0);
    await expect(page.frameLocator('#former-editor').locator('[data-audit-heading-level]')).toHaveCount(0);
    await page.locator('#other').evaluate(element => { element.id = 'editorFrame'; });
    await expect(findings(page, 'FR_NBSP_PERCENT')).toHaveCount(1);
    await expect(page.frameLocator('#editorFrame').locator('[data-audit-heading-level]')).toHaveCount(1);
  });
}

test('les iframes du même site, d’un autre site, srcdoc et imbriquées partagent un seul panneau', async ({ page, extension }, testInfo) => {
  await start(page, extension, '/frames.html');
  await expect(referenceResults(page)).toHaveCount(9);
  await expect(referenceResults(page).filter({ hasText: 'Iframe ·' })).toHaveCount(8);
  const same = page.frameLocator('#same');
  const cross = page.frameLocator('#cross');
  await expect(same.locator('[data-audit-launcher]')).toHaveCount(0);
  await expect(cross.locator('[data-audit-launcher]')).toHaveCount(0);
  await expect(page.frameLocator('#inline').locator('[data-audit-launcher]')).toHaveCount(0);
  await referenceResults(page).filter({ hasText: 'Iframe · Cross' }).filter({ hasText: 'Espace insécable avant %' }).click();
  await expect(page.locator('[data-audit-panel]')).toBeHidden();
  await expect(page.locator('#cross')).toBeInViewport();
  await expect(cross.locator('#problem')).toBeInViewport();
  await testInfo.attach('iframe-cross-origin.png', { body: await page.screenshot(), contentType: 'image/png' });
  await page.locator('[data-audit-launcher]').click();
  await page.getByRole('tab', { name: 'Filtres' }).click();
  await page.getByRole('checkbox', { name: 'Typographie française' }).uncheck();
  await expect(referenceResults(page)).toHaveCount(4);
  await expect(referenceResults(page).filter({ hasText: 'Attribut alt absent' })).toHaveCount(4);
  await page.getByRole('checkbox', { name: 'Images' }).uncheck();
  await expect(referenceResults(page)).toHaveCount(0);
  await expect(cross.locator('[data-audit-mark]')).toHaveCount(0);
  await page.locator('[data-audit-stop]').click();
  await expect(referenceResults(page)).toHaveCount(0);
  await expect(same.locator('[data-audit-mark]')).toHaveCount(0);
});

test('les mutations, ajouts, retraits et navigations des iframes actualisent leurs résultats sans doublons', async ({ page, extension }) => {
  await start(page, extension, '/frames.html');
  await expect(referenceResults(page)).toHaveCount(9);
  await page.frameLocator('#same').locator('#problem').evaluate(element => { element.textContent = '25\u00a0%'; });
  await expect(referenceResults(page)).toHaveCount(8);
  await page.frameLocator('#same').locator('#image').evaluate(element => { element.setAttribute('alt', ''); });
  await expect(referenceResults(page)).toHaveCount(7);
  await page.locator('#same').evaluate(element => { (element as HTMLIFrameElement).src = 'frames-child.html?name=SameNew'; });
  await expect(referenceResults(page)).toHaveCount(9);
  await expect(referenceResults(page).filter({ hasText: 'Iframe · SameNew' })).toHaveCount(2);
  await page.locator('#cross').evaluate(element => element.remove());
  await expect(referenceResults(page)).toHaveCount(7);
  await page.evaluate(() => {
    const frame = document.createElement('iframe');
    frame.id = 'late'; frame.src = 'frames-child.html?name=Late';
    document.querySelector('.frames')!.append(frame);
  });
  await expect(referenceResults(page)).toHaveCount(9);
  await page.locator('#outer').evaluate(element => element.remove());
  await expect(referenceResults(page)).toHaveCount(7);
  await page.locator('#late').evaluate(element => { (element as HTMLIFrameElement).src = 'frames-child.html?name=Clean&clean'; });
  await expect(referenceResults(page)).toHaveCount(5);
  await expect(referenceResults(page).filter({ hasText: 'Iframe · Late' })).toHaveCount(0);
});

test('les iframes masquées sont exclues et les cadres inaccessibles sont annoncés sans perdre les autres résultats', async ({ page, extension }) => {
  await start(page, extension, '/frames.html');
  await expect(referenceResults(page)).toHaveCount(9);
  await page.locator('#cross').evaluate(element => { (element as HTMLElement).hidden = true; });
  await expect(referenceResults(page)).toHaveCount(7);
  await page.locator('#cross').evaluate(element => { (element as HTMLElement).hidden = false; });
  await expect(referenceResults(page)).toHaveCount(9);
  await page.locator('#outer').evaluate(element => { (element as HTMLElement).hidden = true; });
  await expect(referenceResults(page)).toHaveCount(7);
  await page.locator('#outer').evaluate(element => { (element as HTMLElement).hidden = false; });
  await expect(referenceResults(page)).toHaveCount(9);
  await page.evaluate(() => { const iframe = document.createElement('iframe'); iframe.src = 'frames-non-html.txt'; document.body.append(iframe); });
  await expect(status(page)).toContainText('Analyse partielle');
  await expect(page.locator('[data-audit-panel]')).toContainText('inaccessible ou non HTML');
  await expect(referenceResults(page)).toHaveCount(9);
});

test('les iframes respectent le rescan manuel et la réanalyse demandée depuis le panneau principal', async ({ page, extension }) => {
  await start(page, extension, '/frames.html');
  await expect(referenceResults(page)).toHaveCount(9);
  await page.getByRole('checkbox', { name: 'Suivi automatique' }).uncheck();
  await page.frameLocator('#same').locator('body').evaluate(element => { const p = element.ownerDocument.createElement('p'); p.id = 'extra'; p.textContent = '50%'; element.append(p); });
  await expect(status(page)).toContainText('La page a changé');
  await expect(referenceResults(page)).toHaveCount(9);
  await page.locator('[data-audit-analyze]').click();
  await expect(referenceResults(page)).toHaveCount(10);
  await expect(referenceResults(page).filter({ hasText: 'Iframe · Same' }).filter({ hasText: '50%' })).toHaveCount(1);
  await page.getByRole('checkbox', { name: 'Suivi automatique' }).check();
  await page.frameLocator('#same').locator('#extra').evaluate(element => { element.textContent = '70%'; });
  await expect(referenceResults(page).filter({ hasText: 'Iframe · Same' }).filter({ hasText: '70%' })).toHaveCount(1);
});

test('le suivi découvre les ajouts après zéro et réévalue texte, alt et langue héritée', async ({ page, extension }) => {
  await start(page, extension);
  await expect(referenceResults(page)).toHaveCount(0);
  await expect(status(page)).toHaveText('Analyse terminée · Suivi en direct');

  await operation(page, 'add-image');
  await expect(referenceResults(page)).toHaveCount(1);
  await expect(referenceResults(page).first()).toContainText('Attribut alt absent');
  await operation(page, 'edit-text');
  await expect(referenceResults(page)).toHaveCount(2);
  await expect(referenceResults(page).filter({ hasText: 'Espace insécable après à' })).toContainText('Aller à Montréal');
  await operation(page, 'add-percent');
  await expect(referenceResults(page)).toHaveCount(3);
  await operation(page, 'remove-alt');
  await expect(referenceResults(page)).toHaveCount(4);
  await operation(page, 'english');
  await expect(referenceResults(page)).toHaveCount(2);
  await expect(referenceResults(page).filter({ hasText: 'Attribut alt absent' })).toHaveCount(2);
  await operation(page, 'french');
  await expect(referenceResults(page)).toHaveCount(4);
  await operation(page, 'remove-image');
  await expect(referenceResults(page)).toHaveCount(3);
  await operation(page, 'restore-alt');
  await expect(referenceResults(page)).toHaveCount(2);
  await operation(page, 'remove-text');
  await expect(referenceResults(page)).toHaveCount(1);
  await operation(page, 'reset');
  await expect(referenceResults(page)).toHaveCount(0);
  await expect(status(page)).toHaveText('Analyse terminée · Suivi en direct');
  await siteHighlightPreserved(page);
});

test('les trois contrôles retrouvent le contenu réparti entre balises sans toucher aux marques du site', async ({ page, extension }) => {
  await start(page, extension);
  await operation(page, 'replace');
  await expect(referenceResults(page)).toHaveCount(3);
  await expect(referenceResults(page).nth(0)).toContainText('Espace insécable après à');
  await expect(referenceResults(page).nth(0)).toContainText('Règle personnalisée');
  await expect(referenceResults(page).nth(1)).toContainText('Espace insécable avant %');
  await expect(referenceResults(page).nth(2)).toContainText('Attribut alt absent');
  await expect.poll(() => extensionHighlightCount(page)).toBe(2);
  await siteHighlightPreserved(page);
  await page.locator('[data-audit-analyze]').click();
  await expect(referenceResults(page)).toHaveCount(3);
  await expect.poll(() => extensionHighlightCount(page)).toBe(2);
  await page.locator('[data-audit-stop]').click();
  await expect(referenceResults(page)).toHaveCount(0);
  await expect.poll(() => extensionHighlightCount(page)).toBe(0);
  await siteHighlightPreserved(page);
});

test('fermer conserve le suivi et arrêter nettoie sans empêcher un redémarrage unique', async ({ page, extension }) => {
  await start(page, extension);
  await page.locator('[data-audit-launcher]').click();
  await expect(page.locator('[data-audit-panel]')).toBeHidden();
  await operation(page, 'add-image');
  await expect(referenceResults(page)).toHaveCount(1);
  await page.locator('[data-audit-launcher]').click();
  await expect(referenceResults(page).first()).toBeVisible();
  await page.locator('[data-audit-stop]').click();
  await expect(referenceResults(page)).toHaveCount(0);
  await expect(marks(page)).toHaveCount(0);
  await operation(page, 'add-percent');
  await expect(status(page)).toContainText('Analyse arrêtée');
  await page.locator('[data-audit-analyze]').click();
  await expect(referenceResults(page)).toHaveCount(2);
  await extension.inject(page);
  await expect(page.locator('[data-audit-launcher]')).toHaveCount(1);
  await expect(referenceResults(page)).toHaveCount(2);
  await page.locator('[data-audit-stop]').click();
  await expect(referenceResults(page)).toHaveCount(0);
  await expect(marks(page)).toHaveCount(0);
  await siteHighlightPreserved(page);
});

test('la navigation fait défiler un conteneur et garde le contour aligné au redimensionnement', async ({ page, extension }, testInfo) => {
  await start(page, extension);
  await operation(page, 'scroll-problem');
  await expect(referenceResults(page)).toHaveCount(1);
  await expect.poll(() => page.locator('#scroll-region').evaluate(element => element.scrollTop)).toBe(0);
  await referenceResults(page).first().click();
  await expect.poll(() => page.locator('#scroll-region').evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await expect(page.locator('#scroll-target')).toBeInViewport();
  await expect(marks(page)).toHaveCount(1);
  await expect(marks(page).first()).toHaveClass(/selected/u);

  const geometryDifference = async () => {
    const [image, mark] = await Promise.all([page.locator('#scroll-target').boundingBox(), marks(page).first().boundingBox()]);
    if (!image || !mark) return Number.POSITIVE_INFINITY;
    return Math.max(Math.abs(image.x - mark.x), Math.abs(image.y - mark.y), Math.abs(image.width - mark.width), Math.abs(image.height - mark.height));
  };
  await expect.poll(geometryDifference).toBeLessThanOrEqual(2);
  const selectedAt = performance.now();
  await expect(marks(page).first()).not.toHaveClass(/selected/u, { timeout: 4000 });
  expect(performance.now() - selectedAt).toBeGreaterThanOrEqual(2000);
  await page.setViewportSize({ width: 1000, height: 720 });
  await expect.poll(geometryDifference).toBeLessThanOrEqual(2);
  await expect(marks(page).first()).toBeVisible();
  await siteHighlightPreserved(page);
  await testInfo.attach('navigation.png', { body: await page.screenshot(), contentType: 'image/png' });
  await page.locator('#interaction-link').click();
  await expect(page).toHaveURL(/#interaction-result$/u);
});

test('une cible sous le panneau devient visible après sa sélection', async ({ page, extension }) => {
  await start(page, extension);
  await operation(page, 'corner-problem');
  await expect(referenceResults(page)).toHaveCount(1);
  await expect(page.locator('[data-audit-panel]')).toBeVisible();
  await referenceResults(page).first().click();
  await expect(page.locator('[data-audit-panel]')).toBeHidden();
  await expect(page.locator('#corner-target')).toBeInViewport();
  await expect.poll(() => extensionHighlightCount(page)).toBe(1);
  await siteHighlightPreserved(page);
});

test('les rafales ne bloquent pas les résultats stables et l’arrêt interdit les republications tardives', async ({ page, extension }) => {
  await start(page, extension);
  await operation(page, 'burst');
  await operation(page, 'add-image');
  await expect(referenceResults(page).filter({ hasText: 'Attribut alt absent' })).toHaveCount(1, { timeout: 1500 });
  await expect(page.locator('#action-status')).not.toContainText('Burst finished');
  await page.locator('[data-audit-stop]').click();
  await expect(referenceResults(page)).toHaveCount(0);
  await expect(page.locator('#action-status')).toContainText('Burst finished');
  await expect(referenceResults(page)).toHaveCount(0);
  await expect(marks(page)).toHaveCount(0);
  await expect.poll(() => extensionHighlightCount(page)).toBe(0);
  await page.locator('[data-audit-analyze]').click();
  await expect(referenceResults(page)).toHaveCount(2);
  await expect(referenceResults(page).filter({ hasText: 'Espace insécable après à' })).toHaveCount(1);
  await expect(referenceResults(page).filter({ hasText: 'Attribut alt absent' })).toHaveCount(1);
});

test('une image sans dimensions reste signalée et explique sa localisation indisponible', async ({ page, extension }) => {
  await start(page, extension);
  await page.evaluate(() => {
    const image = document.createElement('img');
    image.style.cssText = 'width:0;height:0';
    image.id = 'zero-image';
    document.querySelector('#dynamic-area')!.append(image);
  });
  await expect(referenceResults(page)).toHaveCount(1);
  await referenceResults(page).first().click();
  await expect(status(page)).toContainText('La cible n’est pas encore localisable à l’écran');
  await expect(referenceResults(page)).toHaveCount(1);
});

test('la langue absente affiche le repli français et un seul résultat de pourcentage', async ({ page, extension }) => {
  await start(page, extension, '/fallback.html');
  await expect(referenceResults(page)).toHaveCount(1);
  await expect(referenceResults(page).first()).toContainText('Espace insécable avant %');
  await expect(page.locator('[data-audit-fallback]')).toHaveText('Français appliqué par défaut aux passages sans langue déclarée');
  await expect(page.locator('[data-audit-fallback]')).toBeVisible();
  await expect(referenceResults(page).filter({ hasText: 'Langue absente' })).toHaveCount(0);
});

for (const size of ['small', 'large'] as const) test(`mesure initiale et actualisation de la page ${size}`, async ({ page, extension }, testInfo) => {
  await page.goto(`/performance.html?size=${size}`);
  await expect(page.locator('html')).toHaveAttribute('data-fixture-ready', 'true');
  await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  const expected = size === 'small' ? 70 : 3500;
  // Le délai d’attente fonctionnel n’est pas un budget de performance.
  // La page de 5 000 blocs exécute le catalogue complet; les durées sont jointes au rapport.
  const resultTimeout = size === 'large' ? 25_000 : 10_000;
  await page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { auditMeasuredTasks: number[] }).auditMeasuredTasks = tasks;
    new PerformanceObserver(list => list.getEntries().forEach(entry => tasks.push(entry.duration)))
      .observe({ type: 'longtask', buffered: false });
  });
  const started = performance.now();
  await page.locator('[data-audit-analyze]').click();
  await expect(referenceResults(page)).toHaveCount(expected, { timeout: resultTimeout });
  await expect(status(page)).toContainText('Suivi en direct');
  const initialMs = performance.now() - started;
  const mutated = performance.now();
  await page.locator('#block-1 p').first().evaluate(element => { element.textContent = 'Aller à Montréal'; });
  await expect(referenceResults(page)).toHaveCount(expected + 1, { timeout: resultTimeout });
  await expect(status(page)).toContainText('Suivi en direct');
  const updateMs = performance.now() - mutated;
  const longTasks = await page.evaluate(() => (window as unknown as { auditMeasuredTasks: number[] }).auditMeasuredTasks);
  await testInfo.attach('performance.json', {
    body: JSON.stringify({ fixture: size, blocks: size === 'small' ? 100 : 5000, prototypeResults: expected,
      initialMs, updateMs, longestTaskMs: Math.max(0, ...longTasks), longTaskCount: longTasks.length }),
    contentType: 'application/json',
  });
});

test('garde le bilan au départ et au retour en haut avec les classes de défilement de Wikipédia', async ({ page, extension }) => {
  await page.goto('/fallback.html');
  await page.evaluate(() => {
    document.documentElement.lang = 'fr';
    document.body.className = 'skin-vector';
    document.body.innerHTML = '<style>p { margin-block: 100px; }</style><h1>Article</h1>'
      + '<label id="vector-page-titlebar-toc-label" class="cdx-button--weight-quiet">Sommaire</label>'
      + Array.from({ length: 24 }, (_, index) => `<p>Passage ${index} de 25%</p>`).join('');
    window.addEventListener('scroll', () => {
      const below = window.scrollY > 200;
      document.body.classList.toggle('vector-below-page-title', below);
      document.getElementById('vector-page-titlebar-toc-label')!.classList.toggle('cdx-button--weight-quiet', !below);
    });
  });
  await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.locator('[data-audit-analyze]').click();
  await expect(status(page)).toContainText('Suivi en direct');
  await expect(referenceResults(page)).toHaveCount(24);
  const initialResults = await allResults(page).allTextContents();
  await status(page).evaluate(element => {
    element.setAttribute('data-busy-count', '0');
    new MutationObserver(records => {
      const becameBusy = records.some(record => record.oldValue === 'updating' || record.oldValue === 'analyzing')
        || ['updating', 'analyzing'].includes(element.getAttribute('data-state') ?? '');
      if (becameBusy) element.setAttribute('data-busy-count', String(Number(element.getAttribute('data-busy-count')) + 1));
    }).observe(element, { attributes: true, attributeFilter: ['data-state'], attributeOldValue: true });
  });
  for (const top of [650, 0, 650, 0]) {
    await page.evaluate(y => window.scrollTo(0, y), top);
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(top);
    await page.waitForTimeout(150);
    await expect(status(page)).toHaveAttribute('data-busy-count', '0');
    expect(await allResults(page).allTextContents()).toEqual(initialResults);
  }
  await page.locator('#audit-view-results').evaluate(element => { element.scrollTop = element.scrollHeight; });
  await page.waitForTimeout(150);
  await expect(status(page)).toHaveAttribute('data-busy-count', '0');
  await page.locator('[data-audit-filter="images"]').dispatchEvent('change', { bubbles: true, composed: true });
  await page.waitForTimeout(150);
  await expect(status(page)).toHaveAttribute('data-busy-count', '0');
  await page.locator('body > p').first().evaluate(element => { element.textContent = 'Passage corrigé de 25 %'; });
  await expect(referenceResults(page)).toHaveCount(23);
  await expect(status(page)).toContainText('Suivi en direct');
});

test('suit la visibilité pilotée par les attributs data et id', async ({ page, extension }) => {
  await page.goto('/fallback.html');
  await page.evaluate(() => {
    document.body.innerHTML = '<style>[data-visible="false"], #masque { display: none; }</style><h1>Visibilité</h1><p data-visible="false">25%</p>';
    document.documentElement.lang = 'fr';
  });
  await extension.inject(page);
  await page.locator('[data-audit-launcher]').click();
  await page.locator('[data-audit-analyze]').click();
  await expect(status(page)).toContainText('Analyse terminée');
  const paragraph = page.locator('body > p');
  await paragraph.evaluate(element => element.setAttribute('data-visible', 'true'));
  await expect(referenceResults(page)).toHaveCount(1);
  await paragraph.evaluate(element => { element.id = 'masque'; });
  await expect(referenceResults(page)).toHaveCount(0);
  await paragraph.evaluate(element => element.removeAttribute('id'));
  await expect(referenceResults(page)).toHaveCount(1);
});
