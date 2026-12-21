import { expect } from '@playwright/test'

import { memoryUsage, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

urbanstatsFixture('mapper', `${target}/mapper.html`, { beforeEach: waitForLoading }, () => {
    test('counties USA', async ({ page }) => {
        const input = page.locator('input[value="Subnational Region"]:not([inert] *)')
        await input.click()
        await input.fill('County')
        // Not `input.press`, since the input no longer has the original value
        await page.keyboard.press('Enter')
        await waitForLoading(page)
        expect(await memoryUsage(page)).toBeLessThan(186_000_000)
    })
})
