import { expect, Page } from '@playwright/test'

import { memoryUsage, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

async function replaceInput(page: Page, original: string, replacement: string): Promise<void> {
    const input = page.locator(`input:not([inert] *)[value=${JSON.stringify(original)}]`).first()
    await input.click()
    await input.fill(replacement)
    await page.keyboard.press('Enter')
}

urbanstatsFixture('mapper', `${target}/mapper.html`, { beforeEach: waitForLoading }, () => {
    test('USA zip and back', async ({ page }) => {
        await replaceInput(page, 'Subnational Region', 'ZIP')
        await waitForLoading(page)
        await replaceInput(page, 'ZIP', 'Subnational Region')
        await waitForLoading(page)

        expect(await memoryUsage(page, targetInfo => targetInfo.type === 'page')).toBeLessThan(66_000_000)
    })
})
