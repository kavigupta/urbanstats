import { expect } from '@playwright/test'

import { categoryToggleButton, filterBox, interactableGroupCheckbox } from './article_edit_tree_test_template'
import { enterEditMode, target, test, urbanstatsFixture } from './playwright_utils'

/**
 * Edit mode opens categories with a selected group, and also ones with a highlighted group, so a link
 * turning off a category's only selected group still shows the change.
 */

const californiaPage = `${target}/article.html?longname=California%2C+USA`

const stagingControls = '[data-test-id=staging_controls]'
const vacancy = interactableGroupCheckbox('vacancy')
const hispanic = interactableGroupCheckbox('hispanic')

function subcategoryToggleButton(subcategoryId: string, direction: 'Expand' | 'Collapse'): string {
    return `[data-subcategory-id=${subcategoryId}][aria-label^="${direction} "]`
}

let vacancyOffLink: string

urbanstatsFixture('generate link with an unselected group', californiaPage, {}, () => {
    test('a link records Vacancy as unselected', async ({ page }) => {
        await enterEditMode(page)
        await page.locator(categoryToggleButton('housing', 'Expand')).click()
        await page.locator(vacancy).click()
        await page.locator(vacancy).click()

        vacancyOffLink = page.url()
    })
})

urbanstatsFixture('visit that link with Vacancy selected', californiaPage, {
    beforeEach: async (page) => {
        await enterEditMode(page)
        await page.locator(categoryToggleButton('housing', 'Expand')).click()
        await page.locator(vacancy).click()

        await page.goto(vacancyOffLink)
    },
}, () => {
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
})

let hispanicOffLink: string

urbanstatsFixture('generate link with an unselected group inside a subcategory', californiaPage, {}, () => {
    test('a link records Hispanic as unselected', async ({ page }) => {
        await enterEditMode(page)
        await page.locator(categoryToggleButton('race', 'Expand')).click()
        await page.locator(subcategoryToggleButton('race_composition', 'Expand')).click()
        await page.locator(hispanic).click()
        await page.locator(hispanic).click()

        hispanicOffLink = page.url()
    })
})

urbanstatsFixture('visit that link with Hispanic selected', californiaPage, {
    beforeEach: async (page) => {
        await enterEditMode(page)
        await page.locator(categoryToggleButton('race', 'Expand')).click()
        await page.locator(subcategoryToggleButton('race_composition', 'Expand')).click()
        await page.locator(hispanic).click()

        await page.goto(hispanicOffLink)
    },
}, () => {
    test('the subcategory whose only selection is staged off is expanded along with its category', async ({ page }) => {
        await expect(page.locator(stagingControls)).toBeVisible()
        await expect(page.locator(categoryToggleButton('race', 'Collapse'))).toBeVisible()
        await expect(page.locator(subcategoryToggleButton('race_composition', 'Collapse'))).toBeVisible()

        await expect(page.locator(hispanic)).not.toBeChecked()
        await expect(page.locator(hispanic)).toHaveAttribute('data-test-highlight', 'true')
    })
})
