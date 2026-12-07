import { expect, Page } from '@playwright/test'

import { screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const editButton = '[data-test-id=edit-mode-edit]'
const doneButton = '[data-test-id=edit-mode-done]'
const filterBox = '[data-test-id=edit-mode-filter]'
const stagingControls = '[data-test-id=staging_controls]'
const histogramPanel = '.histogram-svg-panel'
const histogramRelative = '[data-test-id=histogram_relative]'
const expandToggle = '.expand-toggle'

/** Edit mode is ephemeral, so it has to be reopened after any reload or navigation. */
async function enterEditMode(page: Page): Promise<void> {
    await expect(page.locator(`${editButton}, ${filterBox}`)).toBeVisible()
    if (await page.locator(editButton).count() > 0) {
        await page.locator(editButton).click()
    }
    await expect(page.locator(filterBox)).toBeVisible()
}

async function withEditMode(page: Page, block: () => Promise<void>): Promise<void> {
    await enterEditMode(page)
    await block()
    await page.locator(doneButton).click()
    await expect(page.locator(editButton)).toBeVisible()
}

/** Expands Main so Population is reachable when unselected. Needed again after leaving staging, which exits edit mode. */
async function openTree(page: Page): Promise<void> {
    await enterEditMode(page)
    const expandMain = page.locator('[data-category-id=main][aria-label^="Expand "]:not(.sidebar-section *)')
    if (await expandMain.count() > 0) {
        await expandMain.click()
        await expect(page.locator('[data-category-id=main][aria-label^="Collapse "]:not(.sidebar-section *)')).toBeVisible()
    }
}

async function goto(page: Page, url: string): Promise<void> {
    await page.goto(url)
    await waitForLoading(page)
}

async function expectInputTestIdValues(page: Page, mapping: Record<string, boolean>): Promise<void> {
    for (const [testId, value] of Object.entries(mapping)) {
        const selector = `input[data-test-id=${testId}]:not([inert] *)`
        await expect(page.locator(selector).first(), `expected selector '${selector}' to have 'checked' value ${value}`).toBeChecked({ checked: value })
    }
}

/** In document order, so the sidebar's settings come before the edit table's. */
async function expectHighlightedInputTestIds(page: Page, testIds: string[]): Promise<void> {
    const highlightedInputs = page.locator('input[data-test-highlight=true]:not([inert] *)')
    await expect.poll(() => highlightedInputs.evaluateAll(inputs => inputs.map(input => input.getAttribute('data-test-id')))).toEqual(testIds)
}

export function linkSettingsTests(baseLink: string): void {
    const baseUrl = `${target}${baseLink}`

    let defaultLink: string
    let expectedLink: string

    urbanstatsFixture('generate link', baseUrl, () => {
        test('formulates correct link', async ({ page }) => {
            defaultLink = page.url()

            // Check imperial, uncheck population
            await page.locator('input[data-test-id=use_imperial]').click()

            await expect.poll(() => page.url()).not.toBe(defaultLink)
            const imperialLink = page.url()
            await page.locator('input[data-test-id=edit_group_population]:not([inert] *)').click()
            await expect.poll(() => page.url()).not.toBe(imperialLink)
            expectedLink = page.url()
        })
    }, async (page) => {
        await waitForLoading(page)
        await openTree(page)
    })

    urbanstatsFixture('paste link new visitor', target, () => {
        test('settings are applied correctly to new visitor', async ({ page }, testInfo) => {
            // assuming localstorage is cleared (happens in the fixture)
            await openTree(page)

            // Should be no staging menu as this was first visit so we steal the settings from the vector
            await expect(page.locator(stagingControls)).toHaveCount(0)

            await expectInputTestIdValues(page, {
                use_imperial: true,
                edit_group_population: false,
            })

            await screencap(page, testInfo)
        })

        test('settings are not saved for new visitor if they do not make any modifications', async ({ page }, testInfo) => {
            await goto(page, baseUrl)

            await openTree(page)

            await expectInputTestIdValues(page, {
                use_imperial: false,
                edit_group_population: true,
            })

            await expect.poll(() => page.url()).toBe(defaultLink)

            await screencap(page, testInfo)
        })

        test('settings are saved for new visitor if they do make a modification', async ({ page }, testInfo) => {
            await withEditMode(page, async () => {
                await page.locator('input[data-test-id=edit_year_2010]').click()
            })

            await goto(page, baseUrl)

            await openTree(page)

            await expectInputTestIdValues(page, {
                use_imperial: true,
                edit_group_population: false,
                edit_year_2010: true,
            })

            await screencap(page, testInfo)
        })
    }, page => goto(page, expectedLink))

    urbanstatsFixture('paste link previous visitor', baseUrl, () => {
        test('should have the staging controls', async ({ page }, testInfo) => {
            await expect(page.locator(stagingControls)).toBeVisible()

            await expectHighlightedInputTestIds(page, ['use_imperial', 'edit_year_2010', 'edit_category_main', 'edit_group_population'])

            await screencap(page, testInfo)
        })

        test('discard staged settings', async ({ page }, testInfo) => {
            await page.locator('button[data-test-id=discard]').click()
            await expect(page.locator(stagingControls)).toHaveCount(0)
            await openTree(page)
            await expectHighlightedInputTestIds(page, [])
            await expectInputTestIdValues(page, {
                use_imperial: false,
                edit_group_population: true,
                edit_year_2010: true,
            })

            await screencap(page, testInfo)
        })

        test('apply staged settings', async ({ page }, testInfo) => {
            await page.locator('button[data-test-id=apply]').click()
            await expect(page.locator(stagingControls)).toHaveCount(0)
            await openTree(page)
            await expectHighlightedInputTestIds(page, [])
            await expectInputTestIdValues(page, {
                use_imperial: true,
                edit_group_population: false,
                edit_year_2010: false,
            })

            await page.reload()
            await waitForLoading(page)
            await openTree(page)

            // Settings persist after reload without staging
            await expect(page.locator(stagingControls)).toHaveCount(0)
            await expectInputTestIdValues(page, {
                use_imperial: true,
                edit_group_population: false,
                edit_year_2010: false,
            })

            await screencap(page, testInfo)
        })

        test('manually discard changes', async ({ page }, testInfo) => {
            await page.locator('input[data-test-id=use_imperial]').click()
            await page.locator('input[data-test-id=edit_group_population]:not([inert] *)').click()

            await expectHighlightedInputTestIds(page, ['edit_year_2010']) // category is unhighlighted because its groups aren't highlighted

            await page.locator('input[data-test-id=edit_year_2010]').click()

            await expect(page.locator(stagingControls)).toHaveCount(0)

            await expectInputTestIdValues(page, {
                use_imperial: false,
                edit_group_population: true,
                edit_year_2010: true,
            })

            await screencap(page, testInfo)
        })

        test('apply some changes', async ({ page }, testInfo) => {
            // Apply everything but use_imperial
            await page.locator('input[data-test-id=use_imperial]').click()

            await expectHighlightedInputTestIds(page, ['edit_year_2010', 'edit_category_main', 'edit_group_population'])

            await page.locator('button[data-test-id=apply]').click()

            await expect(page.locator(stagingControls)).toHaveCount(0)

            await openTree(page)

            await expectInputTestIdValues(page, {
                use_imperial: false,
                edit_group_population: false,
                edit_year_2010: false,
            })

            await screencap(page, testInfo)
        })
    }, async (page) => {
        await waitForLoading(page)
        await withEditMode(page, async () => {
            await page.locator('input[data-test-id=edit_year_2010]').click() // change a setting so settings are saved
        })
        await goto(page, expectedLink)
        await openTree(page)
    })

    let histogramLink: string
    let histogramLinkWithRelativeChanged: string
    let histogramLinkWithBar: string

    urbanstatsFixture('generate histogram link', baseUrl, () => {
        test('open histogram', async ({ page }) => {
            await page.locator(expandToggle).first().click()
            await expect(page.locator(histogramPanel)).toBeVisible()

            histogramLink = page.url()
        })

        test('open histogram with relative changed', async ({ page }) => {
            await page.locator(expandToggle).first().click()
            await page.locator(histogramRelative).click()
            await expect(page.locator(histogramRelative)).not.toBeChecked()

            histogramLinkWithRelativeChanged = page.url()
        })

        test('open bar histogram', async ({ page }) => {
            await page.locator(expandToggle).first().click()
            await page.locator('[data-test-id=histogram_type]').selectOption({ label: 'Bar' })
            await expect(page.locator('[data-test-id=histogram_type]')).toHaveValue('Bar')

            histogramLinkWithBar = page.url()
        })
    }, waitForLoading)

    urbanstatsFixture('paste histogram link', target, () => {
        test('histogram is visible', async ({ page }, testInfo) => {
            await expect(page.locator(histogramPanel)).toBeVisible()
            await screencap(page, testInfo)
        })

        test('not in staging mode', async ({ page }) => {
            await expect(page.locator(histogramPanel)).toBeVisible()
            await expect(page.locator(stagingControls)).toHaveCount(0)
        })

        test('settings are not saved for new visitor', async ({ page }) => {
            await goto(page, baseUrl)
            await expect(page.locator(expandToggle).first()).toBeVisible()
            await expect(page.locator(histogramPanel)).toHaveCount(0)
        })

        test('settings are saved for new visitor once they make a change', async ({ page }) => {
            await page.locator(histogramRelative).click()
            await goto(page, baseUrl)
            await expect(page.locator(histogramPanel)).toBeVisible()
        })
    }, page => goto(page, histogramLink))

    urbanstatsFixture('paste histogram relative changed link', target, () => {
        test('relative changed histogram is visible', async ({ page }, testInfo) => {
            await expect(page.locator(histogramPanel)).toBeVisible()
            await expect(page.locator(histogramRelative)).not.toBeChecked()
            await screencap(page, testInfo)
        })

        test('relative changed histogram is not in staging mode', async ({ page }) => {
            await expect(page.locator(histogramPanel)).toBeVisible()
            await expect(page.locator(stagingControls)).toHaveCount(0)
        })
    }, page => goto(page, histogramLinkWithRelativeChanged))

    urbanstatsFixture('paste histogram bar link', target, () => {
        test('histogram has bar selected', async ({ page }) => {
            await expect(page.locator('[data-test-id=histogram_type]')).toHaveValue('Bar')
        })
    }, page => goto(page, histogramLinkWithBar))

    let hiddenHistogramLink: string

    /*
     * Test that settings included in the link, but not visible, are not applied
     */
    urbanstatsFixture('generate hidden histogram link', baseUrl, () => {
        test('open histogram, and changed to non-relative, but then hide stat path', async ({ page }) => {
            await page.locator(expandToggle).first().click()
            await page.locator(histogramRelative).click()

            // uncheck the main stats
            await withEditMode(page, async () => {
                await page.locator('[data-test-id=edit_category_main]').click()
            })

            hiddenHistogramLink = page.url()
        })
    }, waitForLoading)

    urbanstatsFixture('visit hidden histogram link and reopen stats', target, () => {
        test('histogram should not be visible', async ({ page }) => {
            await expect(page.locator(expandToggle).first()).toBeVisible()
            await expect(page.locator(histogramPanel)).toHaveCount(0)
        })

        test('upon opening histogram, relative setting should be correct (not like the previous setting)', async ({ page }) => {
            await page.locator(expandToggle).first().click()
            await expect(page.locator(histogramRelative)).toBeChecked()
        })

        test('link should not include histogram settings', async ({ page }) => {
            await expect.poll(() => page.url()).not.toBe(hiddenHistogramLink)
        })
    }, async (page) => {
        await goto(page, hiddenHistogramLink)
        await withEditMode(page, async () => {
            await page.locator('[data-test-id=edit_category_main]').click()
        })
    })
}
