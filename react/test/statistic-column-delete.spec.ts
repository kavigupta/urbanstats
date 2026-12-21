import { expect, Locator, Page } from '@playwright/test'

import { createUSSStatisticsPage, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const loaded = { beforeEach: waitForLoading }

const columnHeaderLink = (page: Page, nth: number): Locator => page.locator('[data-test-id="statistic-link"]').nth(nth)
const sortIndicator = (page: Page, nth: number): Locator => page.locator('.testing-order-swap').nth(nth)
const deleteButton = (page: Page, nth: number): Locator => page.locator('[data-test-id="delete-column"]').nth(nth)

const twoColumnUSS = `table(
    columns=[
        column(values=density_pw_1km, name="Col A", unit=unitDensity),
        column(values=commute_transit, name="Col B", unit=unitPercentage)
    ]
)`

urbanstatsFixture('column delete basic', createUSSStatisticsPage(twoColumnUSS, 1, 5), loaded, () => {
    test('clicking delete removes the column', async ({ page }) => {
        await deleteButton(page, 0).click()
        await waitForLoading(page)

        await expect(columnHeaderLink(page, 0)).toHaveText('Col B')
        await expect(columnHeaderLink(page, 1)).toHaveCount(0)
    })

    test('deletion persists after reload', async ({ page }) => {
        await deleteButton(page, 0).click()
        await waitForLoading(page)

        await page.reload()
        await waitForLoading(page)

        await expect(columnHeaderLink(page, 0)).toHaveText('Col B')
        await expect(columnHeaderLink(page, 1)).toHaveCount(0)
    })
})

const threeColumnUSS = `table(
    columns=[
        column(values=density_pw_1km, name="C1", unit=unitDensity),
        column(values=commute_transit, name="C2", unit=unitPercentage),
        column(
            values=traffic_fatalities_per_capita,
            name="C3",
            unit=unitFatalitiesPerCapita
        )
    ]
)`

urbanstatsFixture('column delete sort indicator', createUSSStatisticsPage(threeColumnUSS, 1, 5), loaded, () => {
    test('sort indicator resets to column 0, descending, start 1, when deleting the sort column', async ({ page }) => {
        await sortIndicator(page, 1).click()
        await sortIndicator(page, 1).click()
        await waitForLoading(page)
        await expect(sortIndicator(page, 1)).toHaveAttribute('alt', 'up')

        await page.locator('button[data-test-id="1"]').click()
        await expect(page).toHaveURL(/start=6/)

        await deleteButton(page, 1).click()
        await waitForLoading(page)

        await expect(sortIndicator(page, 0)).toHaveAttribute('alt', 'down')
        await expect(sortIndicator(page, 1)).toHaveAttribute('alt', 'both')

        await expect(page).toHaveURL(/start=1/)
    })

    test('sort indicator shifts when deleting a column before the sort column', async ({ page }) => {
        await sortIndicator(page, 2).click()
        await waitForLoading(page)
        await expect(sortIndicator(page, 2)).not.toHaveAttribute('alt', 'both')

        await deleteButton(page, 0).click()
        await waitForLoading(page)

        await expect(sortIndicator(page, 0)).toHaveAttribute('alt', 'both')
        await expect(sortIndicator(page, 1)).not.toHaveAttribute('alt', 'both')
    })
})

urbanstatsFixture('column delete single column', createUSSStatisticsPage(`table(
    columns=[
        column(values=density_pw_1km, name="Col A", unit=unitDensity)
    ]
)`, 1, 5), loaded, () => {
    test('delete button is not shown with a single column', async ({ page }) => {
        await expect(columnHeaderLink(page, 0)).toBeVisible()
        await expect(deleteButton(page, 0)).toHaveCount(0)
    })
})

urbanstatsFixture('column delete variable columns', createUSSStatisticsPage(`
columns = [
    column(values=density_pw_1km, name="Col A", unit=unitDensity),
    column(values=commute_transit, name="Col B", unit=unitPercentage)
]
table(
    columns=columns
)`, 1, 5), loaded, () => {
    test('delete button is not shown when columns are defined via a variable', async ({ page }) => {
        await expect(columnHeaderLink(page, 0)).toBeVisible()
        await expect(deleteButton(page, 0)).toHaveCount(0)
    })
})
