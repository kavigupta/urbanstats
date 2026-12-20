import { expect, Locator, Page, Worker } from '@playwright/test'

import type { TestWindow } from '../src/utils/TestUtils'

import { comparisonPage, createComparison, expectLocationWithoutSettings, screencap, target, test, urbanstatsFixture, waitForLoading, waitForSelectedSearchResult } from './playwright_utils'

const loaded = { beforeEach: waitForLoading }

const sanMarinoPage = `${target}/article.html?longname=San+Marino+city%2C+California%2C+USA`

function searchField(page: Page): Locator {
    return page.getByPlaceholder('Search Urban Stats')
}

function selectedResult(page: Page): Locator {
    return page.locator('[data-test-id=selected-search-result]')
}

/** Only looks in the dropdown, since related regions are links that can have the same text. */
function resultLink(page: Page, text: RegExp): Locator {
    return page.locator('.searchbox-dropdown-item a', { hasText: text }).first()
}

async function search(page: Page, searchTerm: string): Promise<void> {
    await searchField(page).fill(searchTerm)
    await waitForSelectedSearchResult(page)
}

urbanstatsFixture('shorter article test', sanMarinoPage, loaded, () => {
    test('search-test', async ({ page }, testInfo) => {
        await search(page, 'Pasadena')
        await screencap(page, testInfo)
        await page.keyboard.press('Enter')
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Pasadena+city%2C+Texas%2C+USA`)
    })

    test('search-test-with-extra-char', async ({ page }, testInfo) => {
        await search(page, 'Pasadena c')
        await expect(resultLink(page, /Pasadena city, Texas/)).toBeVisible()
        await screencap(page, testInfo)
    })

    test('search-test-with-special-chars', async ({ page }, testInfo) => {
        await search(page, 'Utt')
        await expect(resultLink(page, /Uttar/)).toBeVisible()
        await screencap(page, testInfo)
    })

    test('search-test-different-first-char', async ({ page }, testInfo) => {
        await search(page, 'hina')
        await expect(resultLink(page, /China/)).toBeVisible()
        await screencap(page, testInfo)
    })

    test('search-test-arrows', async ({ page }, testInfo) => {
        await search(page, 'Pasadena')
        await page.keyboard.press('ArrowDown')
        await page.keyboard.press('ArrowDown')
        await screencap(page, testInfo)
        await page.keyboard.press('Enter')
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Pasadena+CDP%2C+Maryland%2C+USA`)
    })

    // Regession test for a crash
    test('tab tab type', async ({ page }) => {
        const isFocused = (): Promise<boolean> => searchField(page).evaluate(element => element === document.activeElement)
        for (let tries = 0; tries < 10 && !await isFocused(); tries++) {
            await page.keyboard.press('Tab')
        }
        await expect(searchField(page)).toBeFocused()
        await page.keyboard.press('a')
        // Gives a crash time to happen before the test ends
        await waitForSelectedSearchResult(page)
    })

    test('search results hidden on blur and shown on refocus', async ({ page }) => {
        await search(page, 'Pasadena')
        // Click outside the search field to blur it
        await page.mouse.click(10, 10)
        await expect(selectedResult(page)).toHaveCount(0)
        // Time for the blur to wrongly request another worker
        await page.waitForTimeout(1000)
        const debugLog = await page.evaluate(() => (window as unknown as TestWindow).testUtils.debugLog())
        expect(debugLog.filter(({ text }) => text.startsWith('Requested new search worker'))).toHaveLength(1)
        // Refocus the search field
        await searchField(page).click()
        await expect(selectedResult(page)).toBeVisible()
    })

    test('control click search result to open in new tab', async ({ page, context }) => {
        await search(page, 'Pasadena')
        const newTab = context.waitForEvent('page')
        await resultLink(page, /Pasadena/).click({ modifiers: ['ControlOrMeta'] })
        await newTab
        await expect(page).toHaveURL(/article\.html\?longname=San\+Marino\+city%2C\+California%2C\+USA/)
    })

    test('can visit Umm Siado', async ({ page }) => {
        await search(page, 'Umm Siado')
        await resultLink(page, /Umm Siado/).click()
        await expect(page).toHaveURL(/article\.html\?longname=Umm\+Siado%3F%3F\+Urban\+Center%2C\+Sudan/)
        await waitForLoading(page)
        await expect(page.locator('#pageState_current_descriptor_kind')).toHaveValue('article')
    })

    test('on mobile, closes the sidebar when you search', async ({ page }) => {
        await page.setViewportSize({ width: 400, height: 800 })
        await page.goto(`${target}/article.html?longname=San+Jose+Urban+Center%2C+USA`) // Need to navigate to an article first, otherwise the page change closes the sidebar
        await waitForLoading(page)
        await page.locator('.hamburgermenu').click()
        await expect(page.locator('.sidebar_mobile')).toBeVisible()
        await search(page, 'Santa Rosa, CA')
        await resultLink(page, /^Santa Rosa city, California, USA$/).click()
        await expect(page.locator('.sidebar_mobile')).toHaveCount(0)
    })

    test('when adding another article for comparison, should prioritize regions of the same type', async ({ page }) => {
        await createComparison(page, 'san jose', 'San Jose city, California, USA')
        await expectLocationWithoutSettings(page, comparisonPage(['San Marino city, California, USA', 'San Jose city, California, USA']))
    })

    test('compare to a search result from an article', async ({ page }, testInfo) => {
        await search(page, 'Pasadena')
        await screencap(page, testInfo)
        await page.locator('[data-test-id=search-result-compare]').first().click()
        await expectLocationWithoutSettings(page, comparisonPage(['San Marino city, California, USA', 'Pasadena city, Texas, USA']))
    })

    test('no compare button for the article being viewed', async ({ page }) => {
        await search(page, 'San Marino city, California')
        await expect(selectedResult(page)).toHaveText('San Marino city, California, USA')
        const compareButton = page.locator('[data-test-id=search-result-compare]')
        await expect(compareButton.first()).toBeVisible()
        await expect(page.locator('.searchbox-dropdown-item', { has: selectedResult(page) }).locator(compareButton)).toHaveCount(0)
    })
})

urbanstatsFixture('comparison', comparisonPage(['San Marino city, California, USA', 'Pasadena city, Texas, USA']), loaded, () => {
    test('compare to a search result from a comparison', async ({ page }) => {
        await search(page, 'San Francisco city, California')
        await page.locator('[data-test-id=search-result-compare]').first().click()
        await expectLocationWithoutSettings(page, comparisonPage(['San Marino city, California, USA', 'Pasadena city, Texas, USA', 'San Francisco city, California, USA']))
    })
})

urbanstatsFixture('shorter article test again', sanMarinoPage, loaded, () => {
    test('search for a MPC', async ({ page }, testInfo) => {
        const aleppo10MPC = /article\.html\?longname=Aleppo\+10MPC%2C\+Turkey-Syria/
        const includePersonCircles = page.getByRole('checkbox', { name: 'Include Person Circles', exact: true })

        await search(page, 'Aleppo 10MPC')
        await page.keyboard.press('Enter')
        await expect(page).toHaveURL(aleppo10MPC)
        await waitForLoading(page)
        await includePersonCircles.uncheck()
        await search(page, 'Aleppo 10MPC')
        await page.keyboard.press('Enter')
        await expect(page).not.toHaveURL(aleppo10MPC)
        await screencap(page, testInfo)
        await includePersonCircles.check()
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('homepage', target, loaded, () => {
    test('default universe world', async ({ page }) => {
        await search(page, 'pollution by metropolitan cluster')
        await page.keyboard.press('Enter')
        await expect(page).toHaveURL(`${target}/statistic.html?statname=PW+Mean+PM2.5+Pollution&article_type=Metropolitan+Cluster&start=1&amount=20`)
    })

    test('default universe world - click on link', async ({ page }) => {
        await search(page, 'pollution by metropolitan cluster')
        await resultLink(page, /Pollution by Metropolitan Cluster/).click()
        await expect(page).toHaveURL(`${target}/statistic.html?statname=PW+Mean+PM2.5+Pollution&article_type=Metropolitan+Cluster&start=1&amount=20`)
    })

    test('default universe usa', async ({ page }) => {
        await search(page, 'area by city')
        await page.keyboard.press('Enter')
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Area&article_type=City&start=1&amount=20&universe=USA`)
    })

    test('default universe canada', async ({ page }) => {
        await search(page, 'agriculture by riding')
        await page.keyboard.press('Enter')
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Natural+resources+and+agriculture+occupations+__PCT__&article_type=CA+Riding&start=1&amount=20&universe=Canada`)
    })

    test('default universe australia', async ({ page }) => {
        await search(page, 'population by lga')
        await page.keyboard.press('Enter')
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Population&article_type=AU+LGA&start=1&amount=20&universe=Australia`)
    })

    test('search result icon for an australian urban centre', async ({ page }) => {
        await search(page, 'Sydney UCL')
        await expect(page.locator('img[src="/icons/search_icons/AU UCL.png"]').first()).toBeVisible()
    })

    test('rendering of options', async ({ page }, testInfo) => {
        await search(page, 'white city')
        await screencap(page, testInfo)
    })
})

async function findSearchWorker(page: Page): Promise<Worker> {
    for (const worker of page.workers()) {
        // components/search.tsx names the search worker this way, and the other workers are the map's
        if ((await worker.evaluate(() => self.name)).endsWith('/search')) {
            return worker
        }
    }
    throw new Error('No search worker')
}

urbanstatsFixture('california universe page', `${sanMarinoPage}&universe=California%2C+USA`, loaded, () => {
    test('search within california universe', async ({ page }) => {
        await search(page, 'parkland by city')
        await page.keyboard.press('Enter')
        await expect(page).toHaveURL(`${target}/statistic.html?statname=PW+Mean+__PCT__+of+parkland+within+1km&article_type=City&start=1&amount=20&universe=California%2C+USA`)
    })

    test('initial loading indicator', async ({ page }, testInfo) => {
        await page.route(url => url.pathname.includes('pages_all'), async (route) => {
            // Without this request's etag, the worker skips the cache. The search index itself never arrives.
            if (route.request().method() === 'HEAD') {
                await route.abort()
            }
        })
        // The page makes the HEAD request as it loads
        await page.reload()
        await page.evaluate(() => {
            let counter = 0
            let last = ''
            setInterval(() => {
                const state = JSON.stringify({ href: location.href, maps: document.querySelectorAll('.maplibregl-map').length, loaders: Array.from(document.querySelectorAll('[data-test-id=longLoad]')).map((loader) => { const tagged = loader as unknown as { dbgId?: number }; tagged.dbgId ??= counter++; return [tagged.dbgId, getComputedStyle(loader).opacity, loader.childElementCount] }) })
                if (state !== last) {
                    last = state
                    console.warn(`DEBUGSTATE ${Math.round(performance.now())} ${state}`)
                }
            }, 20)
        })
        await waitForLoading(page)
        await searchField(page).fill('parkland by city')
        await expect(page.locator('[data-test-id=search-load-dropdown]')).toHaveText('Building index: No cache key: Loading search index from network...')
        // No spinner exists until the map mounts, which would pass the check below vacuously
        await expect(page.locator('.maplibregl-canvas-container')).toBeAttached()
        // The article map's spinner comes and goes with the shape request, and the reference has none
        await expect.poll(() => page.locator('[data-test-id=longLoad]').evaluateAll(spinners => spinners.every(spinner => getComputedStyle(spinner).opacity === '0'))).toBe(true)
        await screencap(page, testInfo, { wait: false })
    })

    test('subsequent loading indicator', async ({ page }, testInfo) => {
        // Do initial load of the worker
        await search(page, 'parkland by city')

        // Block search completion messages
        const searchWorker = await findSearchWorker(page)
        await searchWorker.evaluate(() => {
            const originalPostMessage = postMessage
            globalThis.postMessage = (message: { type: string, status: { status: string } }) => {
                if (message.type === 'status' && message.status.status !== 'ready') {
                    originalPostMessage(message)
                }
            }
        })

        await searchField(page).fill('abcd')
        await expect(page.locator('[data-test-id=search-load-field]')).toBeVisible()
        await screencap(page, testInfo, { wait: false })
    })
})
