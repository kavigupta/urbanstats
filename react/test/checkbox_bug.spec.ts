import { expect, Page } from '@playwright/test'

import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

/**
 * Regression test for https://github.com/kavigupta/urbanstats/issues/1978
 *
 * The Election category contains disjoint groups for US articles
 * (us_presidential_election) and Canadian articles (canada_general_election_*).
 * If the saved indeterminate state for a category only refers to groups that
 * aren't available on the current page, clicking the category checkbox becomes a
 * no-op, and the checkbox can never be checked again.
 */

const electionCheck = '[data-test-id=edit_category_election]'
const usPresidentialCheck = '[data-test-id=edit_group_us_presidential_election]:not([inert] *)'
const electionExpandButton = '[data-category-id=election][aria-label^="Expand "]:not(.sidebar-section *)'
const californiaPage = `${target}/article.html?longname=California%2C+USA`
const torontoPage = `${target}/article.html?longname=Toronto+CDR%2C+Ontario%2C+Canada`

/** Edit mode is ephemeral, so it has to be reopened after any reload or navigation. */
async function enterEditMode(page: Page): Promise<void> {
    await page.locator('[data-test-id=edit-mode-edit]').click()
    await expect(page.locator('[data-test-id=edit-mode-filter]')).toBeVisible()
}

async function navigate(page: Page, url: string): Promise<void> {
    await page.goto(url)
    await waitForLoading(page)
}

urbanstatsFixture('cross-page category checkbox', californiaPage, () => {
    test('election-checkbox-clickable-after-switching-countries', async ({ page }) => {
        // On a US article, select only the US-specific group in the Election category.
        // This saves an indeterminate state of [us_presidential_election].
        await enterEditMode(page)
        await page.locator(electionExpandButton).click()
        await page.locator(usPresidentialCheck).click()
        await expect(page.locator(usPresidentialCheck)).toBeChecked()

        // Switch to a Canadian article, where the Election category contains an
        // entirely different set of groups, none of which are selected.
        await navigate(page, torontoPage)

        await enterEditMode(page)
        await expect(page.locator(electionCheck)).not.toBeChecked()

        // Clicking the category checkbox should check it, since the saved
        // indeterminate state has nothing to restore on this page.
        await page.locator(electionCheck).click()
        await expect(page.locator(electionCheck)).toBeChecked()
    })

    test('category-checkbox-affects-groups-from-other-pages', async ({ page }) => {
        /**
         * Stat group settings are global, not per-page, so toggling a category writes to every group
         * in it, including the ones the current page can't show. A category checkbox therefore
         * displays only the groups available on the current page, but acts on all of them.
         *
         * This test pins that down, since scoping the writes to the available groups would look like a
         * reasonable change to make while fixing an unrelated bug.
         */
        await enterEditMode(page)
        await page.locator(electionExpandButton).click()
        await page.locator(usPresidentialCheck).click()
        await expect(page.locator(electionCheck)).toBeChecked()

        await navigate(page, torontoPage)

        // Cycle the category through checked and back to unchecked, using only Canadian groups.
        await enterEditMode(page)
        await page.locator(electionCheck).click()
        await expect(page.locator(electionCheck)).toBeChecked()
        await page.locator(electionCheck).click()
        await expect(page.locator(electionCheck)).not.toBeChecked()

        await navigate(page, californiaPage)

        // The unchecking applied to the US group too, even though it isn't shown on the Canadian page.
        await enterEditMode(page)
        await expect(page.locator(electionCheck)).not.toBeChecked()
    })
})
