import { expect } from '@playwright/test'

import { ogPort, runOgWorkerForTest } from './og_worker_test_utils'
import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const article = '/article.html?longname=San Marino city, California, USA'
const otherArticle = '/article.html?longname=Chicago city, Illinois, USA'
const workerOrigin = `http://localhost:${ogPort}`

function previewPage(path: string, port: number = ogPort): string {
    return `${target}/embed-preview.html?target=${encodeURIComponent(path)}&ogPort=${port}`
}

urbanstatsFixture('embed preview', previewPage(article), {
    beforeEach: async (page) => {
        await runOgWorkerForTest()
        // The panel gave up on the Worker when the page first loaded, before we had started it.
        await page.reload()
        await waitForLoading(page)
    },
}, () => {
    test('embed-preview-card', async ({ page }) => {
        const card = page.locator('[data-test-id=embed-card]')
        await expect(card).toContainText('San Marino city', { timeout: 30_000 })
        await expect(card).toContainText('Statistics for San Marino city, California, USA on Urban Stats.')
        const image = card.locator('img')
        await expect.poll(() => image.getAttribute('src')).toContain(`${workerOrigin}/og/article.html`)
        // Without the buster, the card sits behind its day of cache-control while its URL stays put.
        await expect.poll(() => image.getAttribute('src')).toContain('__preview=')
    })

    test('embed-preview-commit-target', async ({ page }) => {
        const card = page.locator('[data-test-id=embed-card]')
        await expect(card).toContainText('San Marino city', { timeout: 30_000 })
        const pathInput = page.locator('[data-test-id=embed-target]')
        await pathInput.fill(otherArticle)
        await pathInput.press('Enter')
        await expect(card).toContainText('Chicago city', { timeout: 30_000 })
    })

    test('embed-preview-follows-frame', async ({ page }) => {
        const card = page.locator('[data-test-id=embed-card]')
        const pathInput = page.locator('[data-test-id=embed-target]')
        await page.frameLocator('iframe').locator('a[data-test-id=statistic-link]', { hasText: /^Population$/ }).first().click()
        // The frame navigates with pushState, which fires no load event: the panel polls for this.
        await expect(pathInput).toHaveValue(/\/statistic\.html/, { timeout: 30_000 })
        await expect(card).toContainText('Population', { timeout: 30_000 })
        await expect.poll(() => card.locator('img').getAttribute('src')).toContain(`${workerOrigin}/og/statistic.html`)
        // The panel puts what it is showing in its own URL, so a reload does not go back to the start.
        await page.reload()
        await waitForLoading(page)
        await expect(pathInput).toHaveValue(/\/statistic\.html/, { timeout: 30_000 })
    })

    test('embed-preview-juxtastat', async ({ page }) => {
        await page.goto(previewPage('/quiz.html'))
        await waitForLoading(page)
        const card = page.locator('[data-test-id=embed-card]')
        await expect(card).toContainText('Juxtastat', { timeout: 30_000 })
        await expect(card).toContainText('New quiz every day')
        await expect.poll(() => card.locator('img').getAttribute('src')).toContain('juxtastat-link-preview.png')
    })
})

// Nothing is listening here, which is the state the panel is in until the Worker is started.
const deadPort = ogPort + 1000

urbanstatsFixture('embed preview without a worker', previewPage(article, deadPort), {}, () => {
    test('embed-preview-worker-down', async ({ page }) => {
        await expect(page.getByText(/The embed Worker is not answering/)).toBeVisible({ timeout: 30_000 })
        await expect(page.locator('code', { hasText: /npm run og-preview/ })).toBeVisible()
        await expect(page.locator('button', { hasText: /^Retry$/ })).toBeVisible()
    })
})
