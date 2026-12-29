import { expect, Page } from '@playwright/test'

import { loaded, target, test, urbanstatsFixture, waitForLoading } from './test_utils'

const pollutionTag = 'FGeQWrY52z2nuK'

async function goToExtremeArticle(page: Page): Promise<void> {
    // ensure there's only one element with class 'for-testing-table-row'
    await expect(page.locator('.for-testing-table-row')).toHaveCount(1)
    while (true) {
        // Typing key by key races the field's select-all on focus
        await page.locator('span[data-test-id="editable-ordinal"]').fill('-1')
        await page.keyboard.press('Enter')
        await waitForLoading(page)
        const lastButton = page.locator('button[data-test-id="1"]').last()
        if (await lastButton.isDisabled()) {
            break
        }
        await lastButton.click()
        await waitForLoading(page)
    }
}

urbanstatsFixture('pollution', `${target}/article.html?longname=California%2C+USA&s=${pollutionTag}`, loaded, () => {
    test('pollution-not-negative-test', async ({ page }) => {
        await goToExtremeArticle(page)
        await expect(page.locator('span.testing-statistic-value')).toHaveText(['0.00'])
    })
})
