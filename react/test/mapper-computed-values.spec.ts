import { expect } from '@playwright/test'

import { target, test, urbanstatsFixture } from './playwright_utils'

urbanstatsFixture('mapper computed values', `${target}/mapper.html`, {}, () => {
    for (const width of [1400, 400]) {
        test(`the first result does not move the settings at ${width}px`, async ({ page }) => {
            await page.setViewportSize({ width, height: 800 })
            await page.addInitScript(() => {
                // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its worker below
                const postMessage = Worker.prototype.postMessage
                const released = new Promise((resolve) => { window.addEventListener('release-workers', resolve) })
                Worker.prototype.postMessage = function (this: Worker, message: unknown) {
                    void released.then(() => { postMessage.call(this, message) })
                }
            })
            await page.reload()

            const computedValues = page.locator('[data-test=computed-value]:not([inert] *)')
            const checkboxPositions = (): Promise<number[]> => page.locator('input[type=checkbox]:not([inert] *)')
                .evaluateAll(checkboxes => checkboxes.map(checkbox => checkbox.getBoundingClientRect().top))

            await expect(page.getByRole('checkbox', { name: 'max', exact: true })).toBeVisible()
            await expect(computedValues).toHaveCount(0)
            const before = await checkboxPositions()
            await page.evaluate(() => window.dispatchEvent(new Event('release-workers')))
            await expect(computedValues).toHaveCount(3, { timeout: 30_000 })
            expect(await checkboxPositions()).toEqual(before)
        })
    }
})
