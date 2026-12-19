import { expect, Locator, Page } from '@playwright/test'

import { comparisonPage, expectLocationWithoutSettings, screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

// Test data for drag and drop tests
const china = 'China'
const usa = 'USA'
const japan = 'Japan'
const indonesia = 'Indonesia'
const brazil = 'Brazil'

const sortableButton = (page: Page, nth: number): Locator => page.locator('[data-test-id="sortable-comparison-heading"]').nth(nth)

// The sortable listens for pointer events, which Playwright's dragTo doesn't produce
async function drag(page: Page, from: Locator, to: Locator): Promise<void> {
    const fromBox = (await from.boundingBox())!
    const toBox = (await to.boundingBox())!
    await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 10 })
    await page.mouse.up()
}

urbanstatsFixture('drag and drop basic reordering', comparisonPage([china, usa, japan]), {}, () => {
    test('drag and drop basic reordering desktop', async ({ page }, testInfo) => {
        await screencap(page, testInfo)

        await drag(page, sortableButton(page, 0), sortableButton(page, 1))

        await screencap(page, testInfo)

        await expectLocationWithoutSettings(page, comparisonPage([usa, china, japan]))
    })
})

urbanstatsFixture('drag and drop transpose mode', `${target}/comparison.html?longnames=%5B%22China%22%2C%22USA%22%2C%22Japan%22%2C%22Indonesia%22%5D&s=6TunChiToWxwZeDP`, {}, () => {
    test('drag and drop transpose mode desktop', async ({ page }, testInfo) => {
        await screencap(page, testInfo)

        await drag(page, sortableButton(page, 0), sortableButton(page, 1))

        await screencap(page, testInfo)

        await expectLocationWithoutSettings(page, `${target}/comparison.html?longnames=%5B%22USA%22%2C%22China%22%2C%22Japan%22%2C%22Indonesia%22%5D`)
    })
})

urbanstatsFixture('drag and drop multiple reorderings', `${comparisonPage([china, usa, japan, indonesia, brazil])}&s=PnVFWSX4G4xJd`, {}, () => {
    test('drag and drop multiple reorderings', async ({ page }, testInfo) => {
        await screencap(page, testInfo)

        await drag(page, sortableButton(page, 0), sortableButton(page, 4))

        await screencap(page, testInfo)

        await expectLocationWithoutSettings(page, comparisonPage([usa, japan, indonesia, brazil, china]))

        await drag(page, sortableButton(page, 1), sortableButton(page, 0))

        await screencap(page, testInfo)

        await expectLocationWithoutSettings(page, comparisonPage([japan, usa, indonesia, brazil, china]))
    })
})

urbanstatsFixture('mobile comparison', `${target}/comparison.html?longnames=%5B%22California%2C+USA%22%2C%22Nevada%2C+USA%22%5D&s=CM4bTBmWGaxvULp8y1L6`, {
    beforeEach: async (page) => {
        await page.setViewportSize({ width: 400, height: 800 })
    },
}, () => {
    // https://github.com/kavigupta/urbanstats/issues/2189
    test('click on first histogram', async ({ page }) => {
        await waitForLoading(page)
        await page.locator('.expand-toggle').first().click()
        await expect(page.locator('.histogram-svg-panel')).toHaveCount(1)
    })
})
