import { expect, Locator, Page } from '@playwright/test'

import { sanitize } from '../src/utils/paths'
import { shardBytesFullNum } from '../src/utils/shardHash'

import { checkAllCategoryBoxes, checkSidebarTextboxes, checkTextboxes, clickMapFeature, downloadCSV, saveSnapshot, screencap, target, test, urbanstatsFixture, waitForLoading, waitForMapsToRender } from './playwright_utils'

const loaded = { beforeEach: waitForLoading }

function articleUrl(longname: string): string {
    return `/article.html?longname=${encodeURIComponent(longname).replace(/%20/g, '+')}`
}

function withExactText(page: Page, tag: 'span' | 'h1', text: string): Locator {
    return page.locator(tag, { hasText: new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).first()
}

urbanstatsFixture('weather F', `${target}/article.html?longname=California%2C+USA&s=jV3GG2h8Vfb`, loaded, () => {
    test('is F', async ({ page }) => {
        await expect(withExactText(page, 'span', '61.5')).toBeAttached()
    })

    test('change to C and back to F', async ({ page }) => {
        const temperatureSelect = page.locator('[data-test-id=temperature_select]')
        await temperatureSelect.selectOption('celsius')
        await expect(withExactText(page, 'span', '26.9')).toBeAttached()
        await temperatureSelect.selectOption('fahrenheit')
        await expect(withExactText(page, 'span', '61.5')).toBeAttached()
    })

    test('paste C link', async ({ page }, testInfo) => {
        await checkSidebarTextboxes(page, ['Simple Ordinals']) // to save settings
        await page.goto(`${target}/article.html?longname=California%2C+USA&s=jV3GG2h8Vfs`)
        await waitForLoading(page)
        await expect(page.locator('[data-test-id=staging_controls]')).toBeAttached()
        await expect(withExactText(page, 'span', '26.9')).toBeAttached()
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('no-domestic-stats', `${target}/article.html?longname=US+Virgin+Islands%2C+USA`, loaded, () => {
    test('virgin-islands', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('some-stats-missing', `${target}/article.html?longname=Pueblo East CDP%2C+Texas%2C+USA`, loaded, () => {
    test('pueblo-east-cdp', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Transportation'])
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('4 digit election swing', `${target}/article.html?longname=Corpus+Christi+city%2C+Texas%2C+USA&s=GczH23rwqX34ctu`, loaded, () => {
    test('overflows correctly on mobile', async ({ page }, testInfo) => {
        await page.setViewportSize({ width: 400, height: 800 })
        await page.reload() // Since the map loading is racing with the window size
        await waitForLoading(page)
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('article with many /', `${target}/article.html?longname=Victory+Manor%2FEast+Hill%2FDonwood+Neighborhood%2C+Savannah+City%2C+Georgia%2C+USA`, loaded, () => {
    test('loads successfully', async ({ page }) => {
        await expect(withExactText(page, 'h1', 'Victory Manor/East Hill/Donwood, Savannah')).toBeAttached()
    })

    test('has the correct URL after loading', ({ page }) => {
        expect(page.url()).toMatch(/article\.html\?longname=Victory\+Manor%2FEast\+Hill%2FDonwood\+Neighborhood%2C\+Savannah\+City%2C\+Georgia%2C\+USA/)
    })
})

urbanstatsFixture('article with neighbor whose title is two lines', `${target}/article.html?longname=Charlotte+NC+Media+Market%2C+USA`, loaded, () => {
    test('when navigating to next media market that is two lines, maintains relative position of pointer', async ({ page }) => {
        const scrollPosition = (): Promise<number> => page.evaluate(() => window.scrollY)
        const pointerPosition = (): Promise<number> => page.evaluate(() => document.querySelector('button[data-test-id="1"]')!.getBoundingClientRect().top)

        const before = {
            pointerPosition: await pointerPosition(),
            scrollPosition: await scrollPosition(),
        }

        await page.locator('button[data-test-id="1"]').first().click()
        await expect(withExactText(page, 'h1', 'Raleigh-Durham (Fayetteville) NC Media Market')).toBeAttached()

        // Page has scrolled to maintain pointer position
        await expect.poll(scrollPosition).not.toBe(before.scrollPosition)
        await expect.poll(pointerPosition).toBe(before.pointerPosition)
    })

    test('when navigating to next media market that is two lines via map click, maintains relative position of map', async ({ page }) => {
        const scrollPosition = (): Promise<number> => page.evaluate(() => window.scrollY)
        const mapPosition = (): Promise<number> => page.evaluate(() => document.querySelector('.maplibregl-canvas-container')!.getBoundingClientRect().top)
        // scroll down to bottom of the map
        await page.locator('a', { hasText: /^North America$/ }).first().scrollIntoViewIfNeeded()
        await waitForMapsToRender(page)

        const before = {
            mapPosition: await mapPosition(),
            scrollPosition: await scrollPosition(),
        }

        await clickMapFeature(page, /Raleigh-Durham \(Fayetteville\) NC Media Market/)
        await expect(withExactText(page, 'h1', 'Raleigh-Durham (Fayetteville) NC Media Market')).toBeAttached()

        // Page has scrolled to maintain pointer position
        await expect.poll(scrollPosition).not.toBe(before.scrollPosition)
        await expect.poll(mapPosition).toBe(before.mapPosition)
    })

    test('can navigate back to original navigated shape in map', async ({ page }) => {
        await waitForMapsToRender(page)
        await clickMapFeature(page, /Raleigh-Durham \(Fayetteville\) NC Media Market/)
        await expect(withExactText(page, 'h1', 'Raleigh-Durham (Fayetteville) NC Media Market')).toBeAttached()
        await waitForMapsToRender(page)
        await expect(() => clickMapFeature(page, /Charlotte NC Media Market, USA/)).toPass({ timeout: 30_000 })
        await expect(withExactText(page, 'h1', 'Charlotte NC Media Market')).toBeAttached()
    })
})

urbanstatsFixture('historical congressional', `${target}/article.html?longname=Historical+Congressional+District+CA-46%2C+108th-112th+Congress%2C+USA`, loaded, () => {
    test('historical congressional', async ({ page }, testInfo) => {
        await checkSidebarTextboxes(page, ['Include Historical Districts'])
        await screencap(page, testInfo)
    })
})

function screenshotOfPage(name: string, url: string): void {
    urbanstatsFixture(name, `${target}${url}`, loaded, () => {
        test(name, async ({ page }, testInfo) => {
            await screencap(page, testInfo)
        })
    })
}

screenshotOfPage('congressional district', '/article.html?longname=CA-46%2C+USA')
screenshotOfPage('congressional district at large', '/article.html?longname=VT-00%2C+USA')
screenshotOfPage('legislative district complicated name', '/article.html?longname=VT-HDB-1%2C+USA')
screenshotOfPage('legislative district short name', '/article.html?longname=CA-SD023%2C+USA')
screenshotOfPage('county cross district', '/article.html?longname=WY-00+in+Natrona+County%2C+USA')

urbanstatsFixture('washington no relateds', `${target}/article.html?longname=China&s=PnVFWSmVr78Jm`, loaded, () => {
    test('region on map is not clickable', async ({ page }) => {
        const historyLength = (): Promise<number> => page.evaluate(() => history.length)
        const initialHistoryLength = await historyLength()
        // So the click lands on the region's fill layer
        await waitForMapsToRender(page)
        await page.locator('.maplibregl-map').first().click() // Click China
        await expect.poll(historyLength).toBe(initialHistoryLength)
    })
})

urbanstatsFixture('csv-export', `${target}/article.html?longname=Rafael+Pena+CDP%2C+Texas%2C+USA&s=4YGF3xUkfbjxoj`, loaded, () => {
    test('download-article-csv-settings-ignored', async ({ page }, testInfo) => {
        saveSnapshot(testInfo, 'csv-export-california-article.csv', await downloadCSV(page))
    })

    test('loading indicator', async ({ page }, testInfo) => {
        // Loading indicator appears when shape load fails or is delayed
        await page.route(url => url.href.includes('shape'), route => route.abort())
        // Unlike TestCafe, Playwright fails the test on the unhandled rejections from the aborted fetches
        await page.evaluate(() => {
            addEventListener('unhandledrejection', (event) => {
                if (event.reason instanceof TypeError && event.reason.message === 'Failed to fetch') {
                    event.preventDefault()
                }
            })
        })
        await page.locator('button[data-test-id="1"]').first().click()
        await expect(withExactText(page, 'h1', 'Roscoe CDP')).toBeAttached()
        // Loaders are always rendered, hidden until they are loading
        await expect.poll(() => page.locator('[data-test-id=longLoad]').evaluateAll(loaders => loaders.some(loader => getComputedStyle(loader).opacity === '1'))).toBe(true)

        await screencap(page, testInfo, { wait: false })
    })
})

urbanstatsFixture('uncheck all years', `${target}/article.html?longname=California%2C+USA`, loaded, () => {
    test('uncheck all years exits staged mode', async ({ page }) => {
        await checkTextboxes(page, ['Geographic Identifiers'])
        await waitForLoading(page)
        await checkTextboxes(page, ['2020'])
        await waitForLoading(page)
        await checkTextboxes(page, ['2020'])
    })
})

const edgeCaseHashes: { longname: string, expectedHash: number, expectedCompactness: string }[] = [
    // hash collisions
    { longname: 'NC-02 (1899), USA', expectedHash: 0xf4fbd73f, expectedCompactness: '0.151' },
    { longname: 'East Earl township [CCD], Lancaster County, Pennsylvania, USA', expectedHash: 0xf4fbd73f, expectedCompactness: '0.460' },
    { longname: 'Hilltop Neighborhood, Denver City, Colorado, USA', expectedHash: 0xb0c41bff, expectedCompactness: '0.408' },
    { longname: 'Walland CDP, Tennessee, USA', expectedHash: 0xb0c41bff, expectedCompactness: '0.455' },
    // early hashes
    { longname: 'MO-03 (1973), USA', expectedHash: 0x0000a4ba, expectedCompactness: '0.395' },
    { longname: 'Hpakant Metropolitan Cluster, Myanmar', expectedHash: 0x0000a758, expectedCompactness: '0.0309' },
    // late hashes
    { longname: 'Tilhar Metropolitan Cluster, India', expectedHash: 0xffffce8b, expectedCompactness: '0.0281' },
    { longname: 'Patchogue-Medford Union Free School District, New York, USA', expectedHash: 0xfffff4b0, expectedCompactness: '0.428' },
]

urbanstatsFixture('edge case hashes', `${target}${articleUrl(edgeCaseHashes[0].longname)}`, loaded, () => {
    test('hash collisions: hashes match and all pages load with correct compactness', async ({ page }) => {
        for (const entry of edgeCaseHashes) {
            const hash = shardBytesFullNum(sanitize(entry.longname))
            expect(hash, `hash("${entry.longname}")`).toBe(entry.expectedHash)
        }
        for (const entry of edgeCaseHashes) {
            await page.goto(`${target}${articleUrl(entry.longname)}`)
            await waitForLoading(page)
            await checkAllCategoryBoxes(page)
            await expect(withExactText(page, 'span', entry.expectedCompactness)).toBeAttached()
        }
    })
})

urbanstatsFixture('make sure ties in custom table are resolved appropriately', `${target}/article.html?longname=33523%2C+USA&s=2cB5JjRm6YapUJ19cevM`, loaded, () => {
    async function getAllTexts(page: Page, selector: string): Promise<string[]> {
        await expect(page.locator(selector).first()).toBeAttached()
        return await page.locator(selector).allInnerTexts()
    }

    async function testSameOrdinalPercentile(page: Page): Promise<void> {
        const longname = await page.locator('div.centered_text.subheadertext').first().innerText()
        const index = await page.locator('div[data-test-id="statistic-ordinal"]').first().innerText()
        await page.locator('a', { hasText: /^Coronary heart disease %$/ }).first().click()
        const tableLongnames = await getAllTexts(page, 'a[data-test-id="statistic-panel-longname-link"]')
        const tableIndices = await getAllTexts(page, 'div[data-test-id="statistic-ordinal"]')
        expect(tableLongnames).toContain(longname)
        expect(tableIndices[tableLongnames.indexOf(longname)]).toBe(index.split(' ')[0])
    }

    test('custom table tie-breaking', async ({ page }) => {
        await testSameOrdinalPercentile(page)
    })

    test('custom table tie-breaking in universe', async ({ page }) => {
        // florida
        await page.locator('img.universe-selector').click()
        await page.locator(`img.universe-selector-option[src="/icons/flags/${encodeURIComponent('Florida, USA')}.png"]`).click()
        await expect(page).toHaveURL(/universe=Florida/)
        await waitForLoading(page)
        await testSameOrdinalPercentile(page)
    })
})
