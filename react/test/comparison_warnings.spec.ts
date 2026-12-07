import { expect, Locator, Page } from '@playwright/test'

import { comparisonPage, screencap, test, urbanstatsFixture } from './playwright_utils'

const filterBox = '[data-test-id=edit-mode-filter]'
const warningEditAction = '[data-test-id=warning-edit-action]'
const warningName = '[data-test-id=article-warning-name]'

async function withEditMode(page: Page, block: () => Promise<void>): Promise<void> {
    await page.locator('[data-test-id=edit-mode-edit]').click()
    await expect(page.locator(filterBox)).toBeVisible()
    await block()
    await page.locator('[data-test-id=edit-mode-done]').click()
    await expect(page.locator('[data-test-id=edit-mode-edit]')).toBeVisible()
}

async function selectOnlyCategory(page: Page, categoryId: string): Promise<void> {
    for (const checkbox of await page.locator('input[data-test-id^=edit_category_]').all()) {
        if (await checkbox.isChecked()) {
            await checkbox.click()
        }
    }
    await page.locator(`[data-test-id=edit_category_${categoryId}]`).click()
}

/**
 * Leaves Main selected with no year selected, so its groups that have years are all missing and
 * its year-less groups -- Area and Compactness -- are all that is left in the table.
 */
async function selectMainWithoutYears(page: Page): Promise<void> {
    await withEditMode(page, async () => {
        await selectOnlyCategory(page, 'main')
        await page.locator('[data-test-id=edit_year_2020]').click()
    })
}

async function togglePopulationSources(page: Page, names: string[]): Promise<void> {
    for (const name of names) {
        await page.locator(`[data-test-id="edit_source Population ${name}"]`).click()
    }
}

const missingMainGroups = ['Population', 'PW Density (r=1km)', 'AW Density']

function populationWarning(page: Page, message: string): Locator {
    return page.locator('.for-testing-table-row', { hasText: message }).locator(warningName).getByText('Population', { exact: true })
}

urbanstatsFixture('comparison warnings', comparisonPage([
    'San Francisco city, California, USA',
    'Boston city, Massachusetts, USA',
]), {}, () => {
    test('comparison-warnings-in-place', async ({ page }, testInfo) => {
        await selectMainWithoutYears(page)
        await expect(page.locator(warningName)).toHaveText(missingMainGroups)
        await expect(populationWarning(page, 'Select 2020, 2010, or 2000 to see this statistic.')).toBeVisible()
        const rows = page.locator('.for-testing-table-row')
        await expect(rows.nth(0).locator('[data-test-id=article-warning]')).toBeVisible()
        await expect(rows.nth(3).getByRole('link', { name: 'Area', exact: true })).toBeVisible()
        await expect(rows.nth(3).locator('[data-test-id=article-warning]')).toHaveCount(0)
        await screencap(page, testInfo)
    })
})

// Comparing across countries is the only place all the sources can be turned off.
urbanstatsFixture('comparison warnings across data sources', comparisonPage([
    'Ontario, Canada',
    'California, USA',
]), {}, () => {
    test('comparison-warnings-all-sources-disabled', async ({ page }, testInfo) => {
        // GHSL is off by default, so turning off the National Census leaves nothing enabled
        await withEditMode(page, () => togglePopulationSources(page, ['National Census']))
        await expect(populationWarning(page, 'National Census and GHSL are disabled. Enable one to see this statistic.')).toBeVisible()
        await expect(page.getByRole('link', { name: 'Area', exact: true })).toBeVisible()
        await screencap(page, testInfo)
    })

    test('comparison-warnings-enable-one-opens-edit-mode', async ({ page }) => {
        await withEditMode(page, () => togglePopulationSources(page, ['National Census']))
        await expect(page.locator(warningEditAction).first()).toHaveText('Enable one')

        await page.locator(warningEditAction).first().click()

        // Edit mode, open on the sources the warning named.
        await expect(page.locator(filterBox)).toBeVisible()
        await expect(page.locator('[data-test-id="edit_source Population National Census"]')).not.toBeChecked()
    })

    test('comparison-warnings-source-only-hides-statistics-with-another', async ({ page }) => {
        // Education comes from the National Census only, so there is no other source to choose instead.
        await withEditMode(page, async () => {
            await selectOnlyCategory(page, 'education')
            await togglePopulationSources(page, ['National Census'])
        })
        await expect(page.locator(warningName)).toHaveCount(0)
    })
})

// Two US states, so the National Census and GHSL are both choosable, and GHSL only has 2020.
urbanstatsFixture('comparison warnings with a year the enabled source lacks', comparisonPage([
    'Massachusetts, USA',
    'California, USA',
]), {}, () => {
    test('comparison-warnings-year-missing-from-enabled-source', async ({ page }) => {
        // leaves 2010, a year GHSL has no data for, as the only year selected
        await withEditMode(page, async () => {
            await togglePopulationSources(page, ['National Census', 'GHSL'])
            await page.locator('[data-test-id=edit_year_2020]').click()
            await page.locator('[data-test-id=edit_year_2010]').click()
        })
        // GHSL is enabled and simply has no data for 2010, so the years are what's missing, not a source
        await expect(populationWarning(page, 'Select 2020 to see this statistic.')).toBeVisible()
    })
})

// Enough regions that the table is narrower transposed.
urbanstatsFixture('transposed comparison warnings', comparisonPage([
    'Santa Clarita city, California, USA',
    'Santa Clara city, California, USA',
    'Boston city, Massachusetts, USA',
    'San Francisco city, California, USA',
    'Denver city, Colorado, USA',
    'Seattle city, Washington, USA',
]), {}, () => {
    test('comparison-transposed-warnings-are-columns', async ({ page }, testInfo) => {
        await selectMainWithoutYears(page)
        await expect(page.locator('span.serif.value').getByText('Region', { exact: true }), 'the table should have transposed').toBeVisible()
        const warnings = page.locator('[data-test-id=article-warning]')
        await expect(warnings).toHaveCount(missingMainGroups.length)
        await expect(warnings.first()).toContainText('Select 2020, 2010, or 2000 to see this statistic.')
        await expect(page.locator('[data-test-id=statistic-link]')).toHaveText([...missingMainGroups, 'Area', 'Compactness'])
        // The warnings are columns here, so none of them takes a row
        await expect(page.locator(warningName)).toHaveCount(0)
        await screencap(page, testInfo)
    })

    test('comparison-transposed-warning-column-opens-edit-mode', async ({ page }) => {
        await selectMainWithoutYears(page)
        // Drawn down a column rather than along a row, but still the way into edit mode.
        await page.locator(warningEditAction).first().click()
        await expect(page.locator(filterBox)).toBeVisible()
    })
})
