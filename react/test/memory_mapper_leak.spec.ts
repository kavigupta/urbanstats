import { expect } from '@playwright/test'

import { memoryUsage, replaceInput, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

urbanstatsFixture('mapper', `${target}/mapper.html`, { beforeEach: waitForLoading }, () => {
    test('USA zip and back', async ({ page }) => {
        await replaceInput(page, 'Subnational Region', 'ZIP')
        await waitForLoading(page)
        await replaceInput(page, 'ZIP', 'Subnational Region')
        await waitForLoading(page)

        expect(await memoryUsage(page, targetInfo => targetInfo.type === 'page')).toBeLessThan(63_000_000)
    })
})
