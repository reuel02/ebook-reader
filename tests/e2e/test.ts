import { test as base } from '@playwright/test'

/**
 * O Playwright abre o WebKit em sessão privada, na qual o Safari não guarda
 * arquivos no IndexedDB. Aqui ele roda numa sessão normal, como no uso real.
 */
export const test = base.extend({
  context: async (
    { browserName, playwright, context, baseURL, viewport, userAgent, hasTouch, isMobile, deviceScaleFactor, locale },
    use,
  ) => {
    if (browserName !== 'webkit') return use(context)
    const session = await playwright.webkit.launchPersistentContext('', {
      baseURL,
      viewport,
      userAgent,
      hasTouch,
      isMobile,
      deviceScaleFactor,
      locale,
    })
    await use(session)
    await session.close()
  },
  page: async ({ context }, use) => {
    const page = await context.newPage()
    page.on('console', (message) => {
      if (message.type() === 'error') console.log(`[console] ${message.text()}`)
    })
    await use(page)
  },
})

export { expect, type Page } from '@playwright/test'
