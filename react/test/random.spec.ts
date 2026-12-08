import { expect, Page } from '@playwright/test'

import { checkSidebarTextboxes, target, test, urbanstatsFixture, waitForLoading, withHamburgerMenu } from './playwright_utils'

const repeats = 15

async function assertIsArticle(page: Page): Promise<void> {
    await expect(page).toHaveURL(/\/article\.html\?longname=/)
}

// The sidebar tests start on an article, which already satisfies assertIsArticle
async function expectLeftSanMarino(page: Page): Promise<void> {
    await expect(page).not.toHaveURL(/San(\+|%20)Marino/)
}

function assertNoSetUniverse(page: Page): void {
    expect(page.url()).not.toContain('&universe=')
}

function assertNoSpecials(page: Page): void {
    expect(page.url()).not.toMatch(/\s(\(19\d\d|201\d|2021\)), USA$/)
    expect(page.url()).not.toMatch(/.*PC%2C.*/)
}

async function assertCorrect(page: Page): Promise<void> {
    // The redirect isn't done until the article it picked has loaded, which can outlast the assertion timeout
    await waitForLoading(page)
    // The negative assertions pass on the /random.html URL, so wait for the article first
    await assertIsArticle(page)
    assertNoSetUniverse(page)
    assertNoSpecials(page)
}

async function clickUniverseFlag(page: Page, universe: string): Promise<void> {
    await page.locator(`img.universe-selector-option[src="/icons/flags/${encodeURIComponent(universe)}.png"]`).click()
}

urbanstatsFixture('random-usa-by-population', `${target}/random.html?sampleby=population&universe=USA`, {}, () => {
    for (let count = 0; count < repeats; count++) {
        test(`random-usa-by-population-${count}`, async ({ page }) => {
            await assertCorrect(page)
            expect(page.url()).toMatch(/.*USA.*/)
        })
    }
})

urbanstatsFixture('random-usa-by-population-compat', `${target}/random.html?sampleby=population&us_only=true`, {}, () => {
    for (let count = 0; count < repeats; count++) {
        test(`random-usa-by-population-compat-${count}`, async ({ page }) => {
            await assertCorrect(page)
            expect(page.url()).toMatch(/.*USA.*/)
        })
    }
})

urbanstatsFixture('random-uniformly', `${target}/random.html?sampleby=uniform`, {}, () => {
    for (let count = 0; count < repeats; count++) {
        test(`random-uniformly-${count}`, async ({ page }) => {
            await assertCorrect(page)
        })
    }
})

urbanstatsFixture('random-by-population', `${target}/random.html?sampleby=population`, {}, () => {
    for (let count = 0; count < repeats; count++) {
        test(`random-by-population-${count}`, async ({ page }) => {
            await assertCorrect(page)
        })
    }
})

urbanstatsFixture('random-sidebar', `${target}/article.html?longname=San+Marino+city%2C+California%2C+USA`, {}, () => {
    test('sidebar-unweighted-button', async ({ page }) => {
        await withHamburgerMenu(page, async () => {
            await page.locator('a', { hasText: /^Unweighted$/ }).click()
        })
        await waitForLoading(page)
        await expectLeftSanMarino(page)
        await assertIsArticle(page)
    })

    test('sidebar-weighted-by-population-button', async ({ page }) => {
        await withHamburgerMenu(page, async () => {
            await page.locator('a', { hasText: /^Weighted by Population$/ }).click()
        })
        await waitForLoading(page)
        await expectLeftSanMarino(page)
        await assertIsArticle(page)
    })

    test('sidebar-filter-to-universe-checkbox', async ({ page }) => {
        await page.locator('img.universe-selector').click()
        await clickUniverseFlag(page, 'California, USA')

        const unweightedLink = page.locator('a', { hasText: /^Unweighted$/ })

        // By default the checkbox is off — random links should not include a universe param
        await expect(unweightedLink).not.toHaveAttribute('href', /universe/)

        await checkSidebarTextboxes(page, ['Filter to universe (California, USA)'])

        await expect(unweightedLink).toHaveAttribute('href', /universe=California%2C\+USA/)

        // Navigating via the updated link should still land on an article
        await withHamburgerMenu(page, async () => {
            await unweightedLink.click()
        })
        await waitForLoading(page)
        await expectLeftSanMarino(page)
        await assertIsArticle(page)
        expect(page.url()).toContain('universe=California%2C+USA')
    })
})
