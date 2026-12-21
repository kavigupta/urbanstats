import { expect } from '@playwright/test'

import { homePageSize } from './memory_limits'
import { memoryUsage, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

urbanstatsFixture('home page', `${target}/`, { beforeEach: waitForLoading }, () => {
    test('under memory limit home page', async ({ page }) => {
        expect(await memoryUsage(page)).toBeLessThan(homePageSize)
    })
})
