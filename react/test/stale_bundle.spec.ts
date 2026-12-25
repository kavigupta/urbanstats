import { expect, Request } from '@playwright/test'

import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

function isChunk(url: string): boolean {
    return url.includes('/scripts/') && url.endsWith('.js') && !url.endsWith('/scripts/index.js') && !url.endsWith('/scripts/loading.js')
}

// The search index HEADs the entry and the page for its cache key, so only loads count
function loadOf(path: string): (request: Request) => boolean {
    return request => request.method() === 'GET' && request.url().endsWith(path)
}

const loadOfEntry = loadOf('/scripts/index.js')
const loadOfPage = loadOf('/data-credit.html')

// `page.route` also turns off the HTTP cache, so cached chunks still reach the handler
urbanstatsFixture('stale bundle', `${target}/`, { beforeEach: waitForLoading }, () => {
    test('a chunk that a deploy replaced reloads the page and recovers', async ({ page }) => {
        let replacedChunk: string | undefined
        let entryLoads = 0
        await page.route('**/*', async (route) => {
            const request = route.request()
            if (loadOfEntry(request)) {
                entryLoads++
            }
            if (replacedChunk === undefined && isChunk(request.url())) {
                replacedChunk = request.url()
                await route.abort('blockedbyclient')
                return
            }
            await route.continue()
        })
        await page.goto(`${target}/data-credit.html`)
        await expect(page.locator('#pageState_current_descriptor_kind')).toHaveValue('dataCredit', { timeout: 30000 })
        await page.unrouteAll({ behavior: 'wait' })
        expect(replacedChunk).toEqual(expect.any(String))
        // The navigation, the refetch that evicts a stale entry from the cache, and the reload
        expect(entryLoads).toBe(3)
    })

    test('a chunk that stays broken shows the error instead of reloading forever', async ({ page }) => {
        let brokenChunk: string | undefined
        let pageLoads = 0
        await page.route('**/*', async (route) => {
            const request = route.request()
            if (loadOfPage(request)) {
                pageLoads++
            }
            if (isChunk(request.url()) && (brokenChunk === undefined || request.url() === brokenChunk)) {
                brokenChunk = request.url()
                await route.abort('blockedbyclient')
                return
            }
            await route.continue()
        })
        await page.goto(`${target}/data-credit.html`)
        await expect(page.locator('h1', { hasText: /^Error Loading Page$/ })).toBeVisible({ timeout: 30000 })
        await expect(page.locator('code', { hasText: /ChunkLoadError/ }).first()).toBeVisible()
        await page.unrouteAll({ behavior: 'wait' })
        expect(pageLoads).toBe(2)
    })
})
