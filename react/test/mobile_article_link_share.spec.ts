import { expect, Page } from '@playwright/test'

import { screencap, target, test, urbanstatsFixture, waitForLoading, withHamburgerMenu } from './playwright_utils'

function mobileArticle(url: string): { beforeEach: (page: Page) => Promise<void> } {
    return {
        beforeEach: async (page) => {
            await page.setViewportSize({ width: 400, height: 800 })
            // Must navigate AFTER resize otherwise settings are not applied correctly
            await page.goto(url)
            await waitForLoading(page)
        },
    }
}

urbanstatsFixture(
    'paste simple ordinals link with overall pointer selection',
    target,
    mobileArticle(`${target}/article.html?longname=Concord+Urban+Center%2C+USA&s=oWHKo6pbBn2h`),
    () => {
        test('with simple ordinals, does not apply pointer selection setting', async ({ page }, testInfo) => {
            await expect(page.locator('h1').first()).toBeVisible()
            await expect(page.locator('select[data-test-id=tablePointerSelect]')).toHaveCount(0)
            await screencap(page, testInfo)
            await withHamburgerMenu(page, async () => {
                await page.locator('label', { hasText: /^Simple Ordinals$/ }).click()
            })
            await expect(page.locator('select[data-test-id=tablePointerSelect]')).toHaveValue('pointer_in_class')
        })
    },
)

urbanstatsFixture(
    'paste with overall pointer selection (no simple ordinals)',
    target,
    mobileArticle(`${target}/article.html?longname=Concord+Urban+Center%2C+USA&s=oWHKo6omkB1f`),
    () => {
        test('no simple ordinals, does apply pointer selection setting', async ({ page }, testInfo) => {
            await expect(page.locator('select[data-test-id=tablePointerSelect]')).toHaveValue('pointer_overall')
            await screencap(page, testInfo)
        })

        test('navigate backwards', async ({ page }) => {
            await page.locator('button[data-test-id="-1"]').first().click()
            await expect(page.locator('h1', { hasText: /^Akron MSA$/ })).toBeVisible()
        })

        test('change select to pointer_in_class and navigate forwards', async ({ page }) => {
            await page.locator('select[data-test-id=tablePointerSelect]').selectOption({ label: 'Within Type' })
            await page.locator('button[data-test-id="1"]').first().click()
            await expect(page.locator('h1', { hasText: /^Buffalo Urban Center$/ })).toBeVisible()
        })
    },
)
