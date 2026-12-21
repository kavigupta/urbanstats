import { expect } from '@playwright/test'

import { californiaArticleSize } from './memory_limits'
import { memoryUsage, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

urbanstatsFixture('california', `${target}/article.html?longname=California%2C+USA&s=GczH23sVhzZkQid`, { beforeEach: waitForLoading }, () => {
    test('under memory limit california', async ({ page }) => {
        expect(await memoryUsage(page)).toBeLessThan(californiaArticleSize)
    })
})
