import fs from 'fs'
import { gzipSync } from 'zlib'

import { expect, Locator, Page } from '@playwright/test'

import type { TestWindow } from '../src/utils/TestUtils'

import { expectNoErrors, toggleCustomScript } from './mapper_playwright_utils'
import { settingsFromURL } from './mapper_test_shared'
import { clickMapFeature, download, screencap, target, test, urbanstatsFixture, waitForLoading, waitForMapsToRender } from './playwright_utils'

const loaded = { beforeEach: waitForLoading }

const code = 'cMap(data=population, scale=linearScale(), ramp=rampUridis, basemap=noBasemap())'

function url(settings: object): string {
    return `${target}/mapper.html?settings=${encodeURIComponent(gzipSync(JSON.stringify({ ...settings, script: { uss: code } })).toString('base64'))}`
}

function geographies(...universes: string[]): { universe: string, geographyKind: string }[] {
    return universes.map(universe => ({ universe, geographyKind: 'Subnational Region' }))
}

function geographyRows(page: Page): Locator {
    return page.locator('[data-test-id=test-geography-row]')
}

function rowInput(page: Page, row: number, which: 0 | 1): Locator {
    return geographyRows(page).nth(row).locator('input').nth(which)
}

function settingsGeographies(page: Page): unknown {
    return (settingsFromURL(page.url()) as { geographies: unknown }).geographies
}

function maps(page: Page): Locator {
    return page.locator('[id^="map-"]')
}

function handle(page: Page, mapNumber: number, pos: 'add'): Locator {
    return page.locator(`[id^="map-${mapNumber}"] [data-test="${pos}"]`)
}

urbanstatsFixture('far apart geographies', url({ geographies: geographies('USA', 'France') }), loaded, () => {
    // Too far apart to share a map, so each gets one, and each keeps its insets over its own half.
    test('far apart geographies', async ({ page }, testInfo) => {
        await expectNoErrors(page)
        await screencap(page, testInfo, { removeEntireMap: false })
    })
})

urbanstatsFixture('neighbouring geographies', url({ geographies: geographies('USA', 'Canada') }), loaded, () => {
    // Neighbours share one map, and the USA's insets stay over the part of it the USA covers.
    test('neighbouring geographies', async ({ page }, testInfo) => {
        await expectNoErrors(page)
        await screencap(page, testInfo, { removeEntireMap: false })
    })
})

urbanstatsFixture('clicking a geography goes to its own universe', url({ geographies: geographies('USA', 'France') }), loaded, () => {
    test('clicking a geography goes to its own universe', async ({ page }) => {
        await expect(() => clickMapFeature(page, /, France$/)).toPass({ timeout: 30_000 })
        await expect(page).toHaveURL(/universe=France/)
    })
})

urbanstatsFixture('the header keeps a universe only while there is one', url({ geographies: geographies('USA') }), loaded, () => {
    test('the header keeps a universe only while there is one', async ({ page }) => {
        const universeFlag = page.locator('button[aria-label="Switch Universes"]')
        await expect(universeFlag).toBeVisible()
        await page.locator('[data-test-id=test-add-geography-button]').click()
        await expect(universeFlag).toHaveCount(0)
        // The maps are rebuilt for the new geography, and the end-of-test accessibility check can catch them half-labelled
        await waitForLoading(page)
        await waitForMapsToRender(page)
    })
})

urbanstatsFixture('adding and removing geographies', url({ geographies: geographies('USA') }), loaded, () => {
    test('adding and removing geographies', async ({ page }) => {
        await page.locator('[data-test-id=test-add-geography-button]').click()
        await expect(rowInput(page, 1, 0)).toHaveValue('USA')

        const universe = rowInput(page, 1, 0)
        await universe.click()
        await universe.fill('France')
        await universe.press('Enter')
        await expect(rowInput(page, 1, 0)).toHaveValue('France')
        await expect.poll(() => settingsGeographies(page)).toEqual(geographies('USA', 'France'))
        await waitForLoading(page)
        await expectNoErrors(page)

        await page.locator('[data-test-id=test-remove-geography-button]').nth(0).click()
        await expect.poll(() => settingsGeographies(page)).toEqual(geographies('France'))
    })
})

const metaLine = 'meta(kind="mapper", universe=["USA", "France"], geographyKind=["Subnational Region", "Subnational Region"])'

urbanstatsFixture('export several geographies', url({ geographies: geographies('USA', 'France') }), loaded, () => {
    test('export several geographies', async ({ page }) => {
        const exported = fs.readFileSync(await download(page, page.locator('button', { hasText: /^Export Script$/ })), 'utf-8')
        expect(exported.split('\n')[0]).toEqual(metaLine)
    })
})

urbanstatsFixture('import several geographies', url({ geographies: geographies('Iceland') }), loaded, () => {
    test('import several geographies', async ({ page }) => {
        const fileChooser = page.waitForEvent('filechooser')
        await page.locator('button', { hasText: /^Import Script$/ }).click()
        await (await fileChooser).setFiles({ name: 'script.uss', mimeType: 'text/plain', buffer: Buffer.from(`${metaLine}\n${code}`) })
        await expect.poll(() => settingsGeographies(page)).toEqual(geographies('USA', 'France'))
    })
})

// Links made before a map could span several geographies name it with scalars.
urbanstatsFixture('a link naming its geography as scalars', url({ universe: 'USA', geographyKind: 'Urban Area' }), loaded, () => {
    test('a link naming its geography as scalars', async ({ page }) => {
        await expect(geographyRows(page)).toHaveCount(1)
        await expect(rowInput(page, 0, 0)).toHaveValue('USA')
        await expect(rowInput(page, 0, 1)).toHaveValue('Urban Area')
        await expectNoErrors(page)
    })
})

urbanstatsFixture('adding an inset to a geography', url({ geographies: geographies('USA', 'France') }), loaded, () => {
    test('adding an inset on a main map shows that map', async ({ page }) => {
        await toggleCustomScript(page)
        await page.locator('button[data-test=edit-insets]').click()
        await expect(page.locator('[data-test="add"]').first()).toBeVisible()
        await waitForMapsToRender(page)
        const longitudes = (): Promise<number[]> => page.evaluate(() => Array.from(document.querySelectorAll('[id^="map-"]'))
            .map(element => (window as unknown as TestWindow).testUtils.maps.get(element.id)!.getCenter().lng))
        const before = await longitudes()
        const hasAdd = await Promise.all(before.map(async (lng, i) => lng > -30 && await handle(page, i, 'add').count() > 0))
        const franceMain = hasAdd.indexOf(true)
        expect(franceMain).toBeGreaterThanOrEqual(0)
        await handle(page, franceMain, 'add').click()
        await expect(maps(page)).toHaveCount(before.length + 1)
        await expect.poll(async () => (await longitudes()).at(-1)).toBeGreaterThan(-30)
    })
})
