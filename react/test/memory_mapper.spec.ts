import { expect } from '@playwright/test'

import { memoryUsage, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

urbanstatsFixture('mapper', `${target}/mapper.html`, { beforeEach: waitForLoading }, () => {
    test('counties USA', async ({ page }) => {
        const input = page.locator('input[value="Subnational Region"]:not([inert] *)')
        // `fill` alone would leave the mouse where it was, and the options menu highlights the option it opens under
        await input.click()
        await input.fill('County')
        // Not `input.press`, since the input no longer has the original value
        await page.keyboard.press('Enter')
        expect(await memoryUsage(page)).toBeLessThan(186_000_000)
    })
})
