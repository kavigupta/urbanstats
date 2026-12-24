import { expect, Locator, Page } from '@playwright/test'

import { createUSSStatisticsPage, dataValues, drag, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const loaded = { beforeEach: waitForLoading }

const columnHeader = (page: Page, nth: number): Locator => page.locator('[data-test-id="sortable-column-header"]').nth(nth)
const columnHeaderLink = (page: Page, nth: number): Locator => columnHeader(page, nth).locator('[data-test-id="statistic-link"]')
const sortIndicator = (page: Page, nth: number): Locator => columnHeader(page, nth).locator('.testing-order-swap')
const dragHandle = (page: Page, nth: number): Locator => page.locator('button[aria-roledescription="sortable"]:not([inert] *)').nth(nth)

async function expectColumnNames(page: Page, names: string[]): Promise<void> {
    for (const [nth, name] of names.entries()) {
        await expect(columnHeaderLink(page, nth)).toHaveText(name)
    }
}

async function dragHandles(page: Page, from: number, to: number): Promise<void> {
    // The mouse can only reach handles on screen, and with the first at the top of the pane the third is too
    await dragHandle(page, 0).evaluate((handle) => { handle.scrollIntoView({ block: 'start' }) })
    await drag(page, dragHandle(page, from), dragHandle(page, to))
}

async function toggleCustomScript(page: Page): Promise<void> {
    await page.locator('label:not([inert] *)', { hasText: /^Enable custom script/ }).click()
}

const twoColumnUSS = `table(
    columns=[
        column(values=density_pw_1km, name="Col A", unit=unitDensity),
        column(values=commute_transit, name="Col B", unit=unitPercentage)
    ]
)`

urbanstatsFixture('column reorder basic', createUSSStatisticsPage(twoColumnUSS, 1, 5), loaded, () => {
    test('drag column header swaps columns', async ({ page }) => {
        await expectColumnNames(page, ['Col A', 'Col B'])

        await drag(page, columnHeader(page, 0), columnHeader(page, 1))

        await waitForLoading(page)
        await expectColumnNames(page, ['Col B', 'Col A'])
    })

    test('column reorder persists in URL', async ({ page }) => {
        await drag(page, columnHeader(page, 0), columnHeader(page, 1))
        await waitForLoading(page)
        await expectColumnNames(page, ['Col B', 'Col A'])

        await page.reload()
        await waitForLoading(page)
        await expectColumnNames(page, ['Col B', 'Col A'])
    })

    test('sort indicator follows logical column after reorder', async ({ page }) => {
        // Click column 0 header to sort by it; sort indicator should appear on col 0
        await columnHeader(page, 0).click()
        await waitForLoading(page)
        await expect(sortIndicator(page, 0)).not.toHaveAttribute('alt', 'both')
        await expect(sortIndicator(page, 1)).toHaveAttribute('alt', 'both')

        // Drag col 0 to col 1 — sort indicator must follow the logical column to position 1
        await drag(page, columnHeader(page, 0), columnHeader(page, 1))
        await waitForLoading(page)
        await expect(sortIndicator(page, 0)).toHaveAttribute('alt', 'both')
        await expect(sortIndicator(page, 1)).not.toHaveAttribute('alt', 'both')
    })

    test('column reorder updates data values', async ({ page }) => {
        await expect.poll(() => dataValues(page)).toHaveLength(10)
        const valsBefore = await dataValues(page)

        await drag(page, columnHeader(page, 0), columnHeader(page, 1))
        await waitForLoading(page)

        // The two columns have different statistics so values should differ
        await expect.poll(() => dataValues(page)).not.toEqual(valsBefore)
    })
})

const threeColumnURL = createUSSStatisticsPage(`table(
    columns=[
        column(values=density_pw_1km, name="C1", unit=unitDensity),
        column(values=commute_transit, name="C2", unit=unitPercentage),
        column(
            values=traffic_fatalities_per_capita,
            name="C3",
            unit=unitFatalitiesPerCapita
        )
    ]
)`, 1, 5)

urbanstatsFixture('column reorder multi-column', threeColumnURL, loaded, () => {
    test('drag last column to first position', async ({ page }) => {
        await expectColumnNames(page, ['C1', 'C2', 'C3'])

        await drag(page, columnHeader(page, 2), columnHeader(page, 0))

        await waitForLoading(page)
        await expectColumnNames(page, ['C3', 'C1', 'C2'])
    })

    test('multiple sequential reorders', async ({ page }) => {
        // Move C1 → position 1 (C1, C2, C3 → C2, C1, C3)
        await drag(page, columnHeader(page, 0), columnHeader(page, 1))
        await waitForLoading(page)
        await expectColumnNames(page, ['C2', 'C1', 'C3'])

        // Move C3 → position 0 (C2, C1, C3 → C3, C2, C1)
        await drag(page, columnHeader(page, 2), columnHeader(page, 0))
        await waitForLoading(page)
        await expectColumnNames(page, ['C3', 'C2', 'C1'])
    })

    test('reordering via autoux', async ({ page }) => {
        await page.locator('button[data-test-id="edit"]').click()
        await toggleCustomScript(page)
        await dragHandles(page, 0, 2)
        await expectColumnNames(page, ['C2', 'C3', 'C1'])
    })

    test('does not duplicate keys', async ({ page }) => {
        await page.locator('button[data-test-id="edit"]').click()
        await toggleCustomScript(page)

        await dragHandles(page, 2, 0)
        await expectColumnNames(page, ['C3', 'C1', 'C2'])

        await page.locator('button[title="Remove element"]').nth(2).click()

        await page.locator('button[data-test-id="test-add-vector-element-button"]').click()
    })
})

const variableURL = createUSSStatisticsPage(`
columns = [
    column(values=density_pw_1km, name="Col A", unit=unitDensity),
    column(values=commute_transit, name="Col B", unit=unitPercentage)
]
table(
    columns=columns
)`, 1, 5)

urbanstatsFixture('uss with columns variable', variableURL, loaded, () => {
    test('drag column header does not swap columns', async ({ page }) => {
        await expect(page.locator('[data-test-id="statistic-link"]').first()).toBeVisible()
        await expect(columnHeaderLink(page, 0)).toHaveCount(0)
    })
})
