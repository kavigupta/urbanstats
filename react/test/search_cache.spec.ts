import { expect, Page } from '@playwright/test'

import type { TestWindow } from '../src/utils/TestUtils'

import { target, test, urbanstatsFixture, waitForLoading, waitForSelectedSearchResult } from './playwright_utils'

// Queues the worker's conflicting transactions on the search cache until releaseSearchCache
async function holdSearchCache(page: Page, mode: IDBTransactionMode): Promise<void> {
    await page.evaluate(transactionMode => new Promise<void>((resolve) => {
        const open = indexedDB.open('SearchCache', 1)
        open.onupgradeneeded = () => { open.result.createObjectStore('indexes') }
        open.onsuccess = () => {
            const store = open.result.transaction('indexes', transactionMode).objectStore('indexes')
            const keepAlive = (): void => {
                if (!(window as unknown as { releaseSearchCache?: true }).releaseSearchCache) {
                    store.count().onsuccess = keepAlive
                }
            }
            keepAlive()
            resolve()
        }
    }), mode)
}

async function releaseSearchCache(page: Page): Promise<void> {
    await page.evaluate(() => { (window as unknown as { releaseSearchCache?: true }).releaseSearchCache = true })
}

async function debugLog(page: Page): Promise<{ tab: string, text: string }[]> {
    return await page.evaluate(() => (window as unknown as TestWindow).testUtils.debugLog())
}

async function searchPasadena(page: Page): Promise<void> {
    const searchField = page.getByPlaceholder('Search Urban Stats')
    await searchField.click()
    await searchField.fill('Pasadena')
}

async function blurSearchField(page: Page): Promise<void> {
    await page.evaluate(() => { (document.activeElement as HTMLElement).blur() })
    await page.waitForTimeout(500) // onBlur is delayed
}

urbanstatsFixture('search cache', `${target}/`, { beforeEach: waitForLoading }, () => {
    test('search index cache write survives the worker being dropped', async ({ page }) => {
        // Lets the worker read the cache but not write it
        await holdSearchCache(page, 'readonly')

        await searchPasadena(page)
        await waitForSelectedSearchResult(page)

        await blurSearchField(page)
        const cdp = await page.context().newCDPSession(page)
        await cdp.send('HeapProfiler.collectGarbage')
        await page.waitForTimeout(1000) // FinalizationRegistry callbacks run after GC
        await releaseSearchCache(page)

        const cacheResults = async (): Promise<{ tab: string, text: string }[]> => (await debugLog(page))
            .filter(({ text }) => text === 'Cache hit' || text === 'Cache miss' || text.includes('write index to cache'))
        let results = await cacheResults()
        for (let attempt = 0; attempt < 100 && !results.some(({ text }) => text.includes('write index to cache')); attempt++) {
            await page.waitForTimeout(100)
            results = await cacheResults()
        }
        expect(results[0].text).toBe('Cache miss')
        expect(results.some(({ text }) => /^Took .*ms to write index to cache$/.test(text))).toBe(true)

        await page.reload()
        await waitForLoading(page)
        await searchPasadena(page)
        await waitForSelectedSearchResult(page)

        const tabsBeforeReload = new Set(results.map(({ tab }) => tab))
        let afterReload: { tab: string, text: string } | undefined
        for (let attempt = 0; attempt < 100 && afterReload === undefined; attempt++) {
            await page.waitForTimeout(100)
            afterReload = (await cacheResults()).find(({ tab }) => !tabsBeforeReload.has(tab))
        }
        expect(afterReload?.text).toBe('Cache hit')
    })

    test('refocusing reuses a search worker that is still building', async ({ page }) => {
        // Stops the worker from reading the cache, so it can't finish building
        await holdSearchCache(page, 'readwrite')

        await searchPasadena(page)
        await blurSearchField(page)
        await page.getByPlaceholder('Search Urban Stats').click()
        await releaseSearchCache(page)
        await waitForSelectedSearchResult(page)

        const workerRequests = (await debugLog(page)).filter(({ text }) => text.startsWith('Requested new search worker'))
        expect(workerRequests.filter(({ tab }) => tab === workerRequests.at(-1)!.tab)).toHaveLength(1)
    })
})
