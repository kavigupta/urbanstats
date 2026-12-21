import { expect } from '@playwright/test'

import { memoryUsage, replaceInput, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

urbanstatsFixture('mapper', `${target}/mapper.html`, { beforeEach: waitForLoading }, () => {
    test('counties USA', async ({ page }) => {
        await replaceInput(page, 'Subnational Region', 'County')
        expect(await memoryUsage(page)).toBeLessThan(186_000_000)
    })
})
