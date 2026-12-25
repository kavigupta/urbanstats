import { expect } from '@playwright/test'

import { loaded, memoryUsage, replaceInput, target, test, urbanstatsFixture } from './test_utils'

urbanstatsFixture('mapper', `${target}/mapper.html`, loaded, () => {
    test('counties USA', async ({ page }) => {
        await replaceInput(page, 'Subnational Region', 'County')
        expect(await memoryUsage(page)).toBeLessThan(186_000_000)
    })
})
