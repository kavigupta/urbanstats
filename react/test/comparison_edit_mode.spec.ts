import { expect } from '@playwright/test'

import { doneButton, editButton, editModeSharedTests, enterStaging, filterBox, populationGroup, populationRow } from './edit_mode_test_template'
import { comparisonPage, downloadCSV, screencap, target, test, urbanstatsFixture } from './playwright_utils'

/** What the comparison table's edit mode does that the article table's doesn't. */

const upperSGV = 'Upper San Gabriel Valley CCD [CCD], Los Angeles County, California, USA'
const swSGV = 'Southwest San Gabriel Valley CCD [CCD], Los Angeles County, California, USA'

const twoRegions = comparisonPage([upperSGV, swSGV])
// Enough regions that the table is wider than the screen and scrolls horizontally.
const scrollingRegions = comparisonPage(['China', 'USA', 'Japan', 'Indonesia', 'India', 'Brazil'])
// Four countries with a settings vector that leaves few enough statistics selected to transpose.
const transposed = `${target}/comparison.html?longnames=%5B%22China%22%2C%22USA%22%2C%22Japan%22%2C%22Indonesia%22%5D&s=6TunChiToWxwZeDP`

const comparisonTable = '[data-test-id=comparison-table]'

urbanstatsFixture('comparison edit mode', twoRegions, {}, () => {
    test('each region keeps a column of values in edit mode', async ({ page }) => {
        await page.locator(editButton).click()
        await expect(populationRow(page).locator('.testing-statistic-value')).toHaveCount(2)
    })

    test('toggling a group in edit mode changes what the comparison shows', async ({ page }) => {
        const populationName = page.locator(comparisonTable).getByRole('link', { name: 'Population', exact: true })
        await expect(populationName).toBeVisible()

        await page.locator(editButton).click()
        await page.locator(populationGroup).click()
        await page.locator(doneButton).click()
        await expect(page.locator(editButton)).toBeVisible()
        await expect(populationName).toHaveCount(0)

        await page.locator(editButton).click()
        await page.locator(populationGroup).click()
        await page.locator(doneButton).click()
        await expect(populationName).toBeVisible()
    })

    test('a multi-row group keeps a column of values per region on every row', async ({ page }) => {
        await page.locator(editButton).click()
        // A second year makes Population a two-row group: a header row carrying the checkbox,
        // and a row per year pointing at it.
        await page.locator('[data-test-id=edit_year_2010]').click()

        // Matched via `for`, unlike the year checkbox's row with the same text.
        const row2010 = page.locator('.for-testing-table-row', { has: page.locator('label[for=edit-checkbox-population]', { hasText: /^2010$/ }) })
        await expect(row2010.locator('.testing-statistic-value')).toHaveCount(2)
    })

    test('csv export in edit mode covers the selected statistics, not the whole tree', async ({ page }) => {
        await page.locator(editButton).click()
        await expect(page.locator(filterBox)).toBeVisible()

        const csvContent = await downloadCSV(page)
        expect(csvContent).toContain('Population')
        // Race is off by default; edit mode showing its rows must not put them in the export.
        expect(csvContent).not.toContain('White %')
    })
})

// USA and Canada are both countries, so their statistics could be ranked against each other, but
// ISO codes are metadata, which have no ordinals.
const onlyIsoCode = `${comparisonPage(['USA', 'Canada'])}&s=2cNpMzJ4v2q1f42BDx3Z`

urbanstatsFixture('comparison edit mode ordinals', onlyIsoCode, {}, () => {
    test('csv export in edit mode leaves out ordinals the selected statistics do not have', async ({ page }) => {
        expect(await downloadCSV(page)).not.toContain('(Rank)')

        await page.locator(editButton).click()
        // The rest of the tree does have ordinals, so the table gains the columns the export must not.
        await expect(page.locator(comparisonTable).locator('.serif', { hasText: /^Ord$/ }).first()).toBeVisible()

        const csvContent = await downloadCSV(page)
        expect(csvContent).toContain('ISO Code')
        expect(csvContent).not.toContain('(Rank)')
    })
})

// A transposed comparison puts the statistics across the top, which edit mode has to undo.
urbanstatsFixture('comparison edit mode transposed', transposed, {}, () => {
    test('editing a transposed comparison pops out of transpose', async ({ page }, testInfo) => {
        const regionHeader = page.locator(comparisonTable).locator('.serif', { hasText: /^Region$/ })
        await expect(regionHeader).toBeVisible()
        await screencap(page, testInfo)

        await page.locator(editButton).click()

        await expect(page.locator(filterBox)).toBeVisible()
        await expect(regionHeader).toHaveCount(0)
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('comparison edit mode staging while scrolling', scrollingRegions, {
    beforeEach: async (page) => {
        // A table this wide puts the sidebar behind the hamburger menu.
        await page.locator('.hamburgermenu').click()
        await enterStaging(page, scrollingRegions)
    },
}, () => {
    test('the staging buttons stay on screen when the table scrolls horizontally', async ({ page }, testInfo) => {
        await expect(page.locator('[data-test-id=staging_controls]')).toBeVisible()

        // Guards the fixture: without a table wider than the screen there's nothing to scroll off.
        expect((await page.locator(comparisonTable).boundingBox())!.width).toBeGreaterThan(page.viewportSize()!.width)

        await expect(page.locator('button[data-test-id=apply]')).toBeInViewport({ ratio: 1 })
        await screencap(page, testInfo)
    })
})

editModeSharedTests({
    name: 'comparison',
    page: twoRegions,
    scope: comparisonTable,
    // Named to distinguish it from the per-region replace/delete controls.
    editButtonLabel: 'Select Statistics',
    expectedPlotSeries: ['Upper San Gabriel Valley CCD', 'Southwest San Gabriel Valley CCD'],
    congressional: {
        page: comparisonPage(['02139, USA', '10001, USA']),
        // The widget has to cover every region, not just the first.
        expectedRegions: ['02139', '10001'],
    },
})
