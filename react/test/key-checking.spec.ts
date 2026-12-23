import { expect } from '@playwright/test'

import type { TestWindow } from '../src/utils/TestUtils'

import { takeFailTestConsoleMessages, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

// The checking lives in an rspack alias over `react`, so only the served bundle exercises it
urbanstatsFixture('key checking', `${target}/`, { beforeEach: waitForLoading }, () => {
    test('bad keys fail a test', async ({ page }) => {
        await page.evaluate(() => {
            (window as unknown as TestWindow).testUtils.createElementsWithBadKeys()
        })
        const messages = await takeFailTestConsoleMessages(page, 2)
        expect(messages).toHaveLength(2)
        expect(messages[0]).toContain('Encountered two children with the same key, `a`')
        expect(messages[1]).toContain('Each child in a list should have a unique "key" prop')
    })
})
