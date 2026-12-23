import { expect, Page } from '@playwright/test'

import { screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

/**
 * The data credit page keeps the hash in its descriptor, so the router sees it. The hash change also
 * adds a history entry that the crashed navigator must handle.
 */
async function crash(page: Page): Promise<void> {
    await page.evaluate(() => { location.hash = '#crashForTesting' })
}

// React rethrows what the error boundary caught
test.use({ allowedPageErrors: ['crash for testing'] })

urbanstatsFixture('error boundary', `${target}/data-credit.html`, { beforeEach: waitForLoading }, () => {
    test('displays the url and a symbolicated stack', async ({ page }, testInfo) => {
        const errorScreen = page.locator('[data-test-id=uncaughtError]')
        await crash(page)
        await expect(errorScreen).toContainText('data-credit.html#crashForTesting')
        // Fetching and parsing the source map takes a while
        await expect(errorScreen.locator('pre')).toContainText('src/navigation/routers.tsx:', { timeout: 30_000 })
        // The line numbers in the stack shift whenever the code above the throw does
        await page.evaluate(() => { document.querySelector('[data-test-id=uncaughtError] pre')!.textContent = '<STACK>' })
        await screencap(page, testInfo)
    })

    test('going back reloads instead of navigating the crashed page', async ({ page }) => {
        const errorScreen = page.locator('[data-test-id=uncaughtError]')
        await crash(page)
        await expect(errorScreen).toBeAttached()
        await page.goBack()
        await expect(errorScreen).not.toBeAttached({ timeout: 30_000 })
        expect(page.url()).toBe(`${target}/data-credit.html`)
    })
})
