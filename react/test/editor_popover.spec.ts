import { expect } from '@playwright/test'

import { target, test, urbanstatsFixture } from './playwright_utils'

urbanstatsFixture('editor popover', `${target}/editor.html`, {}, () => {
    test('an open popover updates its value when the script finishes', async ({ page }) => {
        const editor = page.locator('#test-editor-body').first()
        await editor.click()
        await page.keyboard.type('x = 1')
        await expect(page.locator('#test-editor-result').first()).toHaveText('1')

        const releaseScripts = await page.evaluateHandle(() => {
            // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its worker below
            const postMessage = Worker.prototype.postMessage
            const held: (() => void)[] = []
            Worker.prototype.postMessage = function (this: Worker, message: unknown) {
                held.push(() => { postMessage.call(this, message) })
            }
            return () => { held.forEach((send) => { send() }) }
        })
        await page.keyboard.press('Backspace')
        await page.keyboard.type('2')

        await editor.locator('span').getByText('x', { exact: true }).hover()
        const popoverValue = editor.locator('[contenteditable=false] pre')
        await expect(popoverValue).toHaveText('1')
        await releaseScripts.evaluate((release) => { release() })
        await expect(popoverValue).toHaveText('2')
    })
})
