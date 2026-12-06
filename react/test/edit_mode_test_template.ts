import { expect, Locator, Page } from '@playwright/test'

import { screencap, test, urbanstatsFixture } from './playwright_utils'

export const editButton = '[data-test-id=edit-mode-edit]'
export const doneButton = '[data-test-id=edit-mode-done]'
export const filterBox = '[data-test-id=edit-mode-filter]'
// Population is a single-stat group, so its row is the one carrying the group checkbox.
export const populationGroup = '[data-test-id=edit_group_population]'

export function populationRow(page: Page): Locator {
    return page.locator('.for-testing-table-row', { has: page.locator(populationGroup) })
}

/** Enters staging by following a settings link with a setting already saved, without which the link silently applies. */
export async function enterStaging(page: Page, url: string): Promise<void> {
    await page.locator('input[data-test-id=use_imperial]').click()
    await page.goto(`${url}&s=29ZqGgHgeNSXMA9`)
}

/** Edit mode tests shared by the article and comparison tables. */
export function editModeSharedTests(spec: {
    /** Prefixes the fixture names, so the two callers' fixtures stay distinguishable. */
    name: string
    page: string
    /** A selector for the table the edit tree lives on. */
    scope: string
    editButtonLabel: string
    /** Empty for a single-column table, whose plot has one unnamed series. */
    expectedPlotSeries: string[]
    congressional: { page: string, expectedRegions: string[] }
}): void {
    // Above the table rather than on it, so it stays out of the table's horizontal scroll.
    const stagingControls = '[data-test-id=staging_controls]'
    const mainCategory = '[data-test-id=edit_category_main]'
    const clearFilterButton = '[data-test-id=edit-mode-filter-clear]'
    const warning = '[data-test-id=article-warning]'
    const warningEditAction = '[data-test-id=warning-edit-action]'
    const statisticValue = '.testing-statistic-value'
    const year2020 = '[data-test-id=edit_year_2020]'

    urbanstatsFixture(`${spec.name} edit mode shared`, spec.page, () => {
        test('edit mode toggles the checkbox tree on the table', async ({ page }, testInfo) => {
            await expect(page.locator(editButton)).toHaveText(spec.editButtonLabel)
            await expect(page.locator(mainCategory)).toHaveCount(0)
            await screencap(page, testInfo)

            await page.locator(editButton).click()

            await expect(page.locator(doneButton)).toBeVisible()
            await expect(page.locator(filterBox)).toBeVisible()
            await expect(page.locator(mainCategory)).toBeChecked()
            await screencap(page, testInfo)

            await page.locator(doneButton).click()
            await expect(page.locator(editButton)).toBeVisible()
            await expect(page.locator(mainCategory)).toHaveCount(0)
        })

        test('the filter narrows the tree', async ({ page }) => {
            await page.locator(editButton).click()
            await page.locator(filterBox).fill('gene')

            await expect(page.locator('[data-test-id=edit_group_generation_genx]:not([inert] *)')).toBeVisible()
            await expect(page.locator(mainCategory)).toHaveCount(0)

            await page.locator(filterBox).clear()
            await expect(page.locator(mainCategory)).toBeVisible()
        })

        test('the filter can be cleared with its x button', async ({ page }) => {
            await page.locator(editButton).click()
            await expect(page.locator(filterBox)).toBeVisible()
            await expect(page.locator(clearFilterButton)).toHaveCount(0)

            await page.locator(filterBox).fill('gene')
            await expect(page.locator(mainCategory)).toHaveCount(0)

            await page.locator(clearFilterButton).click()

            await expect(page.locator(filterBox)).toHaveValue('')
            await expect(page.locator(clearFilterButton)).toHaveCount(0)
            await expect(page.locator(mainCategory)).toBeVisible()
        })

        test('a stat can be expanded in edit mode', async ({ page }) => {
            await page.locator(editButton).click()
            await expect(page.locator(filterBox)).toBeVisible()

            await page.locator(spec.scope).locator('.expand-toggle:not([inert] *)').first().click()

            const histogram = page.locator(spec.scope).locator('.histogram-svg-panel')
            await expect(histogram).toBeVisible()
            for (const series of spec.expectedPlotSeries) {
                await expect(histogram).toContainText(series)
            }
        })

        test('a group the year selection empties warns in its own row', async ({ page }, testInfo) => {
            await page.locator(editButton).click()
            await expect(page.locator(year2020)).toBeChecked()
            await expect(populationRow(page).locator(statisticValue).first()).toBeVisible()

            await page.locator(year2020).click()

            // The row stays -- it's the only way back to the checkbox -- and the warning takes the
            // place of its values.
            await expect(populationRow(page).locator(warning)).toHaveText(/^\s*Select .*2020.* to see this statistic\.\s*$/)
            await expect(populationRow(page).locator(statisticValue)).toHaveCount(0)
            await screencap(page, testInfo)

            await page.locator(year2020).click()
            await expect(populationRow(page).locator(statisticValue).first()).toBeVisible()
            await expect(populationRow(page).locator(warning)).toHaveCount(0)
        })

        test('a warning is a way into edit mode', async ({ page }) => {
            await page.locator(editButton).click()
            await page.locator(year2020).click()
            // The tree's own warning names settings that are already on screen, so it offers no button.
            await expect(populationRow(page).locator(warning)).toBeVisible()
            await expect(populationRow(page).locator(warningEditAction)).toHaveCount(0)
            await page.locator(doneButton).click()

            const editAction = page.locator(spec.scope).locator(warningEditAction).first()
            await expect(editAction).toHaveText('Select')

            await editAction.click()

            // Edit mode, open on the year checkboxes the warning named.
            await expect(page.locator(filterBox)).toBeVisible()
            await expect(page.locator(year2020)).not.toBeChecked()
        })

        test('unselecting every category leaves the tree unwarned', async ({ page }) => {
            await page.locator(editButton).click()
            await expect(page.locator(mainCategory)).toBeVisible()
            for (const category of await page.locator('input[data-test-id^=edit_category_]').all()) {
                if (await category.isChecked()) {
                    await category.click()
                }
            }

            // The tree the user fixes this with is right there, so there's nothing to warn about.
            await expect(page.locator(spec.scope).locator(warning)).toHaveCount(0)
            await expect(page.locator(mainCategory)).toBeVisible()

            await page.locator(doneButton).click()
            await expect(page.locator(spec.scope).locator(warning)).toHaveText('No Statistics are selected')
        })

        test('edit mode is ephemeral across reloads', async ({ page }) => {
            await page.locator(editButton).click()
            await expect(page.locator(doneButton)).toBeVisible()

            await page.reload()

            await expect(page.locator(editButton)).toBeVisible()
            await expect(page.locator(doneButton)).toHaveCount(0)
        })
    })

    urbanstatsFixture(`${spec.name} edit mode staging`, spec.page, () => {
        test('edit mode auto-opens in staging', async ({ page }, testInfo) => {
            await expect(page.locator(filterBox)).toBeVisible()
            await expect(page.locator(stagingControls)).toBeVisible()
            // Discard/Apply replace the Done button.
            await expect(page.locator(doneButton)).toHaveCount(0)
            await expect(page.locator(spec.scope).locator('input[data-test-highlight=true]').first()).toBeAttached()
            await screencap(page, testInfo)
        })

        test('applying staged changes also exits edit mode', async ({ page }) => {
            await page.locator(stagingControls).locator('button[data-test-id=apply]').click()
            await expect(page.locator(stagingControls)).toHaveCount(0)
            await expect(page.locator(editButton)).toBeVisible()
        })

        test('discarding staged changes also exits edit mode', async ({ page }) => {
            await page.locator(stagingControls).locator('button[data-test-id=discard]').click()
            await expect(page.locator(stagingControls)).toHaveCount(0)
            await expect(page.locator(editButton)).toBeVisible()
        })
    }, page => enterStaging(page, spec.page))

    urbanstatsFixture(`${spec.name} edit mode mobile`, spec.page, () => {
        test('mobile edit mode drops every column but the value', async ({ page }, testInfo) => {
            await page.locator(editButton).click()
            await expect(page.locator(filterBox)).toBeVisible()
            await expect(page.locator(spec.scope).locator(statisticValue).first()).toBeVisible()
            await expect(page.locator(spec.scope).locator('[data-test-id=statistic-ordinal]')).toHaveCount(0)
            await screencap(page, testInfo, { fullPage: false })
        })
    }, page => page.setViewportSize({ width: 400, height: 800 }))

    urbanstatsFixture(`${spec.name} edit mode congressional`, spec.congressional.page, () => {
        test('congressional representatives table shows when the stat is enabled', async ({ page }, testInfo) => {
            const congressionalGroup = page.locator('[data-test-id=edit_group_metadata_show_metadata_congressional_representatives]')
            const congressionalWidget = page.locator(spec.scope).locator('[data-test-id=congressional-representatives]')

            await page.locator(editButton).click()
            await page.locator(filterBox).fill('Congressional')
            await expect(congressionalGroup).toBeVisible()

            await expect(congressionalWidget).toHaveCount(0)

            await congressionalGroup.click()
            await expect(congressionalWidget).toBeVisible()
            for (const region of spec.congressional.expectedRegions) {
                await expect(congressionalWidget).toContainText(region)
            }
            await screencap(page, testInfo)
        })
    })
}
