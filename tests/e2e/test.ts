import { test as base, type BrowserContext, type Page } from '@playwright/test'

interface Fixtures {
  /** Abre outro aparelho: mesmo tipo de tela, com armazenamento próprio. */
  newDevice: () => Promise<Page>
}

function logErrors(page: Page): Page {
  page.on('console', (message) => {
    if (message.type() === 'error') console.log(`[console] ${message.text()}`)
  })
  return page
}

export const test = base.extend<Fixtures>({
  newDevice: async (
    { browser, browserName, playwright, baseURL, viewport, userAgent, hasTouch, isMobile, deviceScaleFactor, locale, serviceWorkers },
    use,
  ) => {
    const options = { baseURL, viewport, userAgent, hasTouch, isMobile, deviceScaleFactor, locale, serviceWorkers }
    const devices: BrowserContext[] = []
    await use(async () => {
      // O Playwright abre o WebKit em sessão privada, na qual o Safari não guarda
      // arquivos no IndexedDB. Aqui ele roda numa sessão normal, como no uso real.
      const context =
        browserName === 'webkit'
          ? await playwright.webkit.launchPersistentContext('', options)
          : await browser.newContext(options)
      devices.push(context)
      return logErrors(await context.newPage())
    })
    await Promise.all(devices.map((context) => context.close()))
  },
  context: async ({ browserName, context, newDevice }, use) => {
    await use(browserName === 'webkit' ? (await newDevice()).context() : context)
  },
  page: async ({ context }, use) => {
    await use(logErrors(await context.newPage()))
  },
})

export { expect, type Page } from '@playwright/test'
