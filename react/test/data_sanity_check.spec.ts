import { expect, Page } from '@playwright/test'

import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const pollutionTag = 'FGeQWrY52z2nuK'

async function goToExtremeArticle(page: Page): Promise<void> {
    // ensure there's only one element with class 'for-testing-table-row'
    await expect(page.locator('.for-testing-table-row')).toHaveCount(1)
    while (true) {
        const editableContent = page.locator('span[data-test-id="editable-ordinal"]')
        await editableContent.click()
        await page.keyboard.press('ControlOrMeta+a')
        await page.keyboard.press('Delete')
        await page.keyboard.type('-1')
        await page.keyboard.press('Enter')
        await waitForLoading(page)
        const lastButton = page.locator('button[data-test-id="1"]').last()
        if (await lastButton.isDisabled()) {
            break
        }
        await lastButton.click()
    }
}

urbanstatsFixture('pollution', `${target}/article.html?longname=California%2C+USA&s=${pollutionTag}`, { beforeEach: waitForLoading }, () => {
    test('pollution-not-negative-test', async ({ page }) => {
        await goToExtremeArticle(page)
        await expect(page.locator('span.testing-statistic-value')).toHaveText(['0.00'])
    })
})
