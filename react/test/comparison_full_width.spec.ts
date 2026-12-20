import { expect, Page } from '@playwright/test'

import { comparisonPage, screencap, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const sidebar = '.left_panel'
const hamburgerMenu = '.hamburgermenu'
const comparisonTable = '[data-test-id=comparison-table]'

async function tableScrolls(page: Page): Promise<boolean> {
    await expect(page.locator(comparisonTable)).toBeVisible()
    return await page.locator(comparisonTable).evaluate((table) => {
        for (let element: Element | null = table; element !== null; element = element.parentElement) {
            if (getComputedStyle(element).overflowX === 'scroll') {
                return true
            }
        }
        return false
    })
}

const cities = [
    'Los Angeles city, California, USA',
    'New York city, New York, USA',
    'Denver city, Colorado, USA',
    'Houston city, Texas, USA',
    'Miami city, Florida, USA',
    'Chicago city, Illinois, USA',
    'Boston city, Massachusetts, USA',
]

urbanstatsFixture('narrow comparison', comparisonPage(cities.slice(0, 3)), {
    beforeEach: waitForLoading,
}, () => {
    test('a narrow comparison keeps the sidebar', async ({ page }) => {
        await expect(page.locator(sidebar)).toBeVisible()
        await expect(page.locator(hamburgerMenu)).toHaveCount(0)
        await expect.poll(() => tableScrolls(page)).toBe(false)
    })
})

urbanstatsFixture('wide comparison', comparisonPage(cities.slice(0, 4)), {
    beforeEach: waitForLoading,
}, () => {
    test('a wide comparison goes full width without scrolling', async ({ page }) => {
        await expect(page.locator(hamburgerMenu)).toBeVisible()
        await expect(page.locator(sidebar)).toHaveCount(0)
        await expect.poll(() => tableScrolls(page)).toBe(false)

        await page.locator('[data-test-id=manipulation-button-delete]').nth(3).click()

        await expect(page.locator(sidebar)).toBeVisible()
        await expect(page.locator(hamburgerMenu)).toHaveCount(0)
        await waitForLoading(page)
    })
})

urbanstatsFixture('very wide comparison', comparisonPage(cities), {
    beforeEach: waitForLoading,
}, () => {
    test('a comparison too wide for full width scrolls', async ({ page }) => {
        await expect(page.locator(hamburgerMenu)).toBeVisible()
        await expect(page.locator(sidebar)).toHaveCount(0)
        await expect.poll(() => tableScrolls(page)).toBe(true)
    })
})

urbanstatsFixture('wide comparison on a wide screen', comparisonPage(cities.slice(0, 4)), {
    beforeEach: async (page) => {
        await page.setViewportSize({ width: 2200, height: 1600 })
        await waitForLoading(page)
    },
}, () => {
    test('a wide comparison on a wide screen only takes the room it needs', async ({ page }, testInfo) => {
        await expect(page.locator(comparisonTable)).toBeVisible()
        await expect(page.locator(sidebar)).toHaveCount(0)
        await expect.poll(async () => (await page.locator(comparisonTable).boundingBox())?.width).toBeLessThan(1400)
        await screencap(page, testInfo)
    })
})
