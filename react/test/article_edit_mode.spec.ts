import { expect } from '@playwright/test'

import { editButton, editModeSharedTests, filterBox, populationGroup } from './edit_mode_test_template'
import { target, test, urbanstatsFixture } from './playwright_utils'

/** What the article table's edit mode does that the comparison table's doesn't. */

const californiaPage = `${target}/article.html?longname=California%2C+USA`

urbanstatsFixture('article edit mode', californiaPage, {}, () => {
    test('clicking a stat name toggles its checkbox', async ({ page }) => {
        await page.locator(editButton).click()
        await expect(page.locator(populationGroup)).toBeChecked()

        await page.locator('label', { has: page.locator(populationGroup) }).locator('span').first().click()
        await expect(page.locator(populationGroup)).not.toBeChecked()
    })
})

// Small regions get election disclaimers.
urbanstatsFixture('article edit mode disclaimer', `${target}/article.html?longname=Alpine County%2C+California%2C+USA`, {}, () => {
    test('stat disclaimer icon shows in edit mode', async ({ page }) => {
        await page.locator(editButton).click()
        await page.locator(filterBox).fill('Election')
        await expect(page.locator('.stats_table .disclaimer-toggle').first()).toBeVisible()
    })
})

editModeSharedTests({
    name: 'article',
    page: californiaPage,
    scope: '.stats_table',
    editButtonLabel: 'Select',
    // A single column, so its plot has only the one unnamed series.
    expectedPlotSeries: [],
    congressional: {
        page: `${target}/article.html?longname=02139%2C+USA`,
        expectedRegions: ['02139'],
    },
})
