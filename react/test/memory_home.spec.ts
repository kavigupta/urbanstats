import { expect } from '@playwright/test'

import { homePageSize } from './memory_limits'
import { loaded, memoryUsage, target, test, urbanstatsFixture } from './test_utils'

urbanstatsFixture('home page', `${target}/`, loaded, () => {
    test('under memory limit home page', async ({ page }) => {
        expect(await memoryUsage(page)).toBeLessThan(homePageSize)
    })
})
