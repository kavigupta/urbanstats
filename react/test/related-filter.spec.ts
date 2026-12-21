import { expect, Locator, Page } from '@playwright/test'

import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const relatedSearchInput = (page: Page): Locator => page.locator('input[data-test-id=related-search]')

const relatedButton = (page: Page, name: string): Locator => page.locator('a', { hasText: new RegExp(`^${name}$`) })

// California, USA has many different related region types (counties, cities,
// congressional districts, etc.) making it a good target for filter tests.
urbanstatsFixture('related filter', `${target}/article.html?longname=California%2C+USA`, { beforeEach: waitForLoading }, () => {
    test('filter input is present', async ({ page }) => {
        await expect(relatedSearchInput(page)).toBeVisible()
        await expect(relatedSearchInput(page)).toHaveAttribute('placeholder', 'Filter Related Regions')
    })

    test('filtering by region shortname shows matching button and hides others', async ({ page }) => {
        await relatedSearchInput(page).fill('San Francisco')
        await expect(relatedButton(page, 'San Francisco County')).toBeVisible()
        await expect(relatedButton(page, 'Alameda County')).toHaveCount(0)
    })

    test('clearing the filter restores all buttons', async ({ page }) => {
        await relatedSearchInput(page).fill('San Francisco')
        await expect(relatedButton(page, 'Alameda County')).toHaveCount(0)
        await relatedSearchInput(page).selectText()
        await relatedSearchInput(page).press('Delete')
        await expect(relatedButton(page, 'Alameda County')).toBeVisible()
    })

    test('filter that matches nothing hides all related buttons', async ({ page }) => {
        await relatedSearchInput(page).fill('zzzznotaplace')
        await expect(page.locator('a.serif')).toHaveCount(0)
    })

    // "Counties" is the display name for the County region type (pluralised by displayType).
    // Filtering by it should show county buttons and hide unrelated region types like cities.
    test('filtering by region type label shows only that type', async ({ page }) => {
        await relatedSearchInput(page).fill('Counties')
        await expect(relatedButton(page, 'Alameda County')).toBeVisible()
        // Continent should not appear when filtering for Counties
        await expect(relatedButton(page, 'North America')).toHaveCount(0)
    })

    // "Contained By" is the displayName of the "contained_by" relationship type.
    // Filtering by it should show buttons from that group (e.g. USA) and hide buttons
    // from other groups (e.g. California's counties in the "contains" group).
    test('filtering by relationship type label shows only that relationship group', async ({ page }) => {
        await relatedSearchInput(page).fill('Contained By')
        await expect(relatedButton(page, 'USA').first()).toBeVisible()
        // Counties are in the "contains" group, not "contained by"
        await expect(relatedButton(page, 'Alameda County')).toHaveCount(0)
    })

    // California has 58 counties, so the county group shows "More" by default.
    // Any active search term should suppress all "More" buttons regardless of
    // how many results remain.
    test('more button is not shown when any search term is active', async ({ page }) => {
        const moreButton = relatedButton(page, 'More')
        await expect(moreButton.first()).toBeVisible()
        // "Counties" still matches all 58 counties, but More should still be hidden
        await relatedSearchInput(page).fill('Counties')
        await expect(moreButton).toHaveCount(0)
        // Clearing the filter restores the More button
        await relatedSearchInput(page).selectText()
        await relatedSearchInput(page).press('Delete')
        await expect(moreButton.first()).toBeVisible()
    })

    test('filter persists when navigating to a new article', async ({ page }) => {
        await relatedSearchInput(page).fill('Counties')
        await expect(relatedButton(page, 'Yuba County')).toBeVisible()
        // Navigate to Texas
        await page.locator('button[data-test-id="1"]').first().click()
        await waitForLoading(page)
        // Filter value should be preserved after navigation
        await expect(relatedSearchInput(page)).toHaveValue('Counties')
        await expect(relatedButton(page, 'Zavala County')).toBeVisible()
    })
})
