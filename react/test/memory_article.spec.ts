import { expect } from '@playwright/test'

import { californiaArticleSize } from './memory_limits'
import { loaded, memoryUsage, target, test, urbanstatsFixture } from './test_utils'

urbanstatsFixture('california', `${target}/article.html?longname=California%2C+USA&s=GczH23sVhzZkQid`, loaded, () => {
    test('under memory limit california', async ({ page }) => {
        expect(await memoryUsage(page)).toBeLessThan(californiaArticleSize)
    })
})
