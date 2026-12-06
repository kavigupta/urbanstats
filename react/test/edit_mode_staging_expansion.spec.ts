import { expect, Page } from '@playwright/test'

import { target, test, urbanstatsFixture } from './playwright_utils'

/**
 * Edit mode opens categories with a selected group, and also ones with a highlighted group, so a link
 * turning off a category's only selected group still shows the change.
 */

const californiaPage = `${target}/article.html?longname=California%2C+USA`

const stagingControls = '[data-test-id=staging_controls]'
const filterBox = '[data-test-id=edit-mode-filter]'
const vacancy = '[data-test-id=edit_group_vacancy]:not([inert] *)'
const hispanic = '[data-test-id=edit_group_hispanic]:not([inert] *)'

function categoryToggleButton(categoryId: string, direction: 'Expand' | 'Collapse'): string {
    return `[data-category-id=${categoryId}][aria-label^="${direction} "]:not(.sidebar-section *)`
}

function subcategoryToggleButton(subcategoryId: string, direction: 'Expand' | 'Collapse'): string {
    return `[data-subcategory-id=${subcategoryId}][aria-label^="${direction} "]`
}

async function enterEditMode(page: Page): Promise<void> {
    await page.locator('[data-test-id=edit-mode-edit]').click()
    await expect(page.locator(filterBox)).toBeVisible()
}

let vacancyOffLink: string

urbanstatsFixture('generate link with an unselected group', californiaPage, () => {
    test('a link records Vacancy as unselected', async ({ page }) => {
        await enterEditMode(page)
        await page.locator(categoryToggleButton('housing', 'Expand')).click()
        await page.locator(vacancy).click()
        await page.locator(vacancy).click()

        vacancyOffLink = page.url()
    })
})

urbanstatsFixture('visit that link with Vacancy selected', californiaPage, () => {
    test('the category whose only selection is staged off is expanded', async ({ page }) => {
        await expect(page.locator(stagingControls)).toBeVisible()
        await expect(page.locator(filterBox)).toBeVisible()
        await expect(page.locator(categoryToggleButton('housing', 'Collapse'))).toBeVisible()

        await expect(page.locator(vacancy)).not.toBeChecked()
        await expect(page.locator(vacancy)).toHaveAttribute('data-test-highlight', 'true')
    })

    test('categories with nothing staged behind them stay collapsed', async ({ page }) => {
        await expect(page.locator(categoryToggleButton('race', 'Expand'))).toBeVisible()
    })
}, async (page) => {
    await enterEditMode(page)
    await page.locator(categoryToggleButton('housing', 'Expand')).click()
    await page.locator(vacancy).click()

    await page.goto(vacancyOffLink)
})

let hispanicOffLink: string

urbanstatsFixture('generate link with an unselected group inside a subcategory', californiaPage, () => {
    test('a link records Hispanic as unselected', async ({ page }) => {
        await enterEditMode(page)
        await page.locator(categoryToggleButton('race', 'Expand')).click()
        await page.locator(subcategoryToggleButton('race_composition', 'Expand')).click()
        await page.locator(hispanic).click()
        await page.locator(hispanic).click()

        hispanicOffLink = page.url()
    })
})

urbanstatsFixture('visit that link with Hispanic selected', californiaPage, () => {
    test('the subcategory whose only selection is staged off is expanded along with its category', async ({ page }) => {
        await expect(page.locator(stagingControls)).toBeVisible()
        await expect(page.locator(categoryToggleButton('race', 'Collapse'))).toBeVisible()
        await expect(page.locator(subcategoryToggleButton('race_composition', 'Collapse'))).toBeVisible()

        await expect(page.locator(hispanic)).not.toBeChecked()
        await expect(page.locator(hispanic)).toHaveAttribute('data-test-highlight', 'true')
    })
}, async (page) => {
    await enterEditMode(page)
    await page.locator(categoryToggleButton('race', 'Expand')).click()
    await page.locator(subcategoryToggleButton('race_composition', 'Expand')).click()
    await page.locator(hispanic).click()

    await page.goto(hispanicOffLink)
})
