import { expect, Page } from '@playwright/test'

import { comparisonPage, downloadImage, selectMainWithoutYears, target, test, urbanstatsFixture } from './playwright_utils'

/** Screenshots should leave out warnings, which the reference images check. */

async function expectWarnings(page: Page): Promise<void> {
    await expect(page.locator('[data-test-id=article-warning]').first(), 'the page should be showing warnings to leave out').toBeVisible()
}

urbanstatsFixture('article warning screenshot', `${target}/article.html?longname=San+Francisco+city%2C+California%2C+USA`, {}, () => {
    test('article-warnings-absent-from-screenshot', async ({ page }, testInfo) => {
        await selectMainWithoutYears(page)
        await expectWarnings(page)
        await downloadImage(page, testInfo)
    })
})

urbanstatsFixture('comparison warning screenshot', comparisonPage([
    'San Francisco city, California, USA',
    'Boston city, Massachusetts, USA',
]), {}, () => {
    test('comparison-warnings-absent-from-screenshot', async ({ page }, testInfo) => {
        await selectMainWithoutYears(page)
        await expectWarnings(page)
        await downloadImage(page, testInfo)
    })
})

// Enough regions that the table is narrower transposed, where the warnings are columns.
urbanstatsFixture('transposed comparison warning screenshot', comparisonPage([
    'Santa Clarita city, California, USA',
    'Santa Clara city, California, USA',
    'Boston city, Massachusetts, USA',
    'San Francisco city, California, USA',
    'Denver city, Colorado, USA',
    'Seattle city, Washington, USA',
]), {}, () => {
    test('comparison-transposed-warnings-absent-from-screenshot', async ({ page }, testInfo) => {
        await selectMainWithoutYears(page)
        await expect(page.locator('span.serif.value').getByText('Region', { exact: true }), 'the table should have transposed').toBeVisible()
        await expectWarnings(page)
        await downloadImage(page, testInfo)
    })
})
