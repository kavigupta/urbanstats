import { expect, Page } from '@playwright/test'

import { comparisonPage, doSearch, screencap, target, test, urbanstatsFixture, waitForLoading, waitForSelectedSearchResult } from './playwright_utils'

const loaded = { beforeEach: waitForLoading }

async function expectLocationWithoutSettings(page: Page, expected: string): Promise<void> {
    await expect.poll(() => {
        const url = new URL(page.url())
        url.searchParams.delete('s')
        return url.toString()
    }).toBe(expected)
}

async function openUniverseSelector(page: Page): Promise<void> {
    await page.locator('img.universe-selector').click()
    await expect(page.locator('img.universe-selector-option').first()).toBeVisible()
}

async function clickUniverseFlag(page: Page, universe: string): Promise<void> {
    await page.locator(`img.universe-selector-option[src="/icons/flags/${encodeURIComponent(universe)}.png"]`).click()
}

async function createComparison(page: Page, searchTerm: string): Promise<void> {
    await page.locator('input[placeholder="Other region..."]').fill(searchTerm)
    await waitForSelectedSearchResult(page)
    await page.keyboard.press('Enter')
}

urbanstatsFixture('article universe selector test', `${target}/article.html?longname=San+Marino+city%2C+California%2C+USA`, loaded, () => {
    test('article-universe-selector-test-california', async ({ page }, testInfo) => {
        await openUniverseSelector(page)
        await screencap(page, testInfo)
        await clickUniverseFlag(page, 'California, USA')
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=San+Marino+city%2C+California%2C+USA&universe=California%2C+USA`)
    })

    test('universe selector closes when loses focus', async ({ page }) => {
        await openUniverseSelector(page)
        await page.locator('body').click()
        await expect(page.locator('.universe-selector-option')).toHaveCount(0)
    })
})

urbanstatsFixture('article universe selector test international', `${target}/article.html?longname=Delhi+%5BNew+Delhi%5D+Urban+Center%2C+India`, loaded, () => {
    test('article-universe-selector-test-india', async ({ page }, testInfo) => {
        await openUniverseSelector(page)
        await screencap(page, testInfo)
        await clickUniverseFlag(page, 'India')
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Delhi+%5BNew+Delhi%5D+Urban+Center%2C+India&universe=India`)
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('article universe navigation test', `${target}/article.html?longname=San+Marino+city%2C+California%2C+USA&universe=California%2C+USA`, loaded, () => {
    test('article-universe-right-arrow', async ({ page }) => {
        // click right population arrow
        await page.locator('button[data-test-id="1"]').first().click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Camp+Pendleton+South+CDP%2C+California%2C+USA&universe=California%2C+USA`)
    })

    test('article-universe-ordinal', async ({ page }) => {
        // the ordinal for the universe
        await page.locator('span[data-test-id="editable-ordinal"]').first().fill('3')
        await page.keyboard.press('Enter')
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=San+Jose+city%2C+California%2C+USA&universe=California%2C+USA`)
    })

    test('article-universe-statistic-page', async ({ page }, testInfo) => {
        await page.locator('a', { hasText: /^Area$/ }).first().click()
        await expectLocationWithoutSettings(page, `${target}/statistic.html?statname=Area&article_type=City&start=821&amount=20&universe=California%2C+USA`)
        await screencap(page, testInfo)
    })

    test('article-universe-related-button', async ({ page }) => {
        await page.locator('a', { hasText: /^Los Angeles County$/ }).first().click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Los+Angeles+County%2C+California%2C+USA&universe=California%2C+USA`)
    })

    test('article-universe-search', async ({ page }) => {
        await doSearch(page, 'Chino')
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Chino+city%2C+California%2C+USA&universe=California%2C+USA`)
    })

    test('article-universe-compare', async ({ page }, testInfo) => {
        await createComparison(page, 'San Francisco city california')
        await expectLocationWithoutSettings(page, `${comparisonPage(['San Marino city, California, USA', 'San Francisco city, California, USA'])}&universe=California%2C+USA`)
        await screencap(page, testInfo)
    })

    test('article-universe-compare-different', async ({ page }, testInfo) => {
        // Chicago isn't in California, so the comparison can't keep the universe
        await createComparison(page, 'Chicago city illinois')
        await expectLocationWithoutSettings(page, comparisonPage(['San Marino city, California, USA', 'Chicago city, Illinois, USA']))
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('article universe state test', `${target}/article.html?longname=California%2C+USA`, loaded, () => {
    test('article-universe-state-world', async ({ page }, testInfo) => {
        await openUniverseSelector(page)
        await clickUniverseFlag(page, 'world')
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=California%2C+USA&universe=world`)
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('article universe state from subnational test', `${target}/article.html?longname=Kerala%2C+India`, loaded, () => {
    test('article-universe-state-from-subnational', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
        // click the > button
        await page.locator('button[data-test-id="1"]').first().click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=California%2C+USA&universe=world`)
        await screencap(page, testInfo)
    })
})

async function pullRows(page: Page): Promise<string[][]> {
    const rows = page.locator('div.for-testing-table-row')
    await expect(rows.first()).toBeVisible()
    return (await rows.allInnerTexts()).map(text => text.split('\n').slice(0, -2))
}

urbanstatsFixture('values-same-by-universe', `${target}/article.html?longname=California%2C+USA`, loaded, () => {
    test('values-same-by-universe', async ({ page }) => {
        const original = await pullRows(page)
        await openUniverseSelector(page)
        await clickUniverseFlag(page, 'world')
        // Until then the rows are still the original ones, which would trivially match
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=California%2C+USA&universe=world`)
        await waitForLoading(page)
        const withWorld = await pullRows(page)
        // the world universe also ranks Canadian provinces, so every ordinal and percentile differs
        const withoutRanks = (rows: string[][]): string[][] => rows.map(row => row.map((cell, column) => column >= 3 ? '<varies>' : cell))
        expect(withoutRanks(withWorld)).toEqual(withoutRanks(original))
    })
})
