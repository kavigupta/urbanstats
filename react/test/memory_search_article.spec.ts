import { expect } from '@playwright/test'

import { californiaArticleSize, homePageSize, searchSize } from './memory_limits'
import { memoryUsage, target, test, urbanstatsFixture, waitForLoading, waitForSelectedSearchResult } from './playwright_utils'

urbanstatsFixture('home page', `${target}/`, { beforeEach: waitForLoading }, () => {
    test('go to article and return to under memory limit', async ({ page }) => {
        expect(await memoryUsage(page)).toBeLessThan(homePageSize)
        await page.locator('#searchbox').click()
        const searchUsage = await memoryUsage(page)
        expect(searchUsage).toBeGreaterThan(homePageSize)
        expect(searchUsage).toBeLessThan(homePageSize + searchSize)
        await page.locator('#searchbox').fill('California')
        await waitForSelectedSearchResult(page)
        await page.keyboard.press('Enter')
        expect(await memoryUsage(page)).toBeLessThan(californiaArticleSize)
    })
})
