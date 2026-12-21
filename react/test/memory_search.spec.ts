import { expect } from '@playwright/test'

import { homePageSize, searchSize } from './memory_limits'
import { memoryUsage, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

urbanstatsFixture('home page', `${target}/`, { beforeEach: waitForLoading }, () => {
    test('click away from search box and return to memory limit', async ({ page }) => {
        expect(await memoryUsage(page)).toBeLessThan(homePageSize)
        await page.locator('#searchbox').click()
        const searchUsage = await memoryUsage(page)
        expect(searchUsage).toBeGreaterThan(homePageSize)
        expect(searchUsage).toBeLessThan(homePageSize + searchSize)
        await page.locator('body').click()
        expect(await memoryUsage(page)).toBeLessThan(homePageSize)
    })
})
