import { expect } from '@playwright/test'

import { target, test, urbanstatsFixture } from './test_utils'

urbanstatsFixture('text box typing', `${target}/mapper.html`, {}, () => {
    test('typing is not scrambled when React runs effects late', async ({ page }) => {
        await page.locator('button[data-test=edit-text-boxes]').click()
        await page.locator('[data-test="add"]').click()
        await expect(page.locator('.ql-editor')).toBeFocused()
        await page.keyboard.type('Hello')
        await expect(page.locator('.ql-editor')).toHaveText('Hello')
        await page.waitForTimeout(500)

        // React's scheduler posts null to itself for each slice of work
        const release = await page.evaluateHandle(() => {
            // eslint-disable-next-line @typescript-eslint/unbound-method -- Called with its port below
            const postMessage = MessagePort.prototype.postMessage
            const held: MessagePort[] = []
            MessagePort.prototype.postMessage = function () { held.push(this) }
            return () => { held.splice(0).forEach((port) => { postMessage.call(port, null) }) }
        })

        // Slow enough that the scheduler yields between a render and its effects
        const cdp = await page.context().newCDPSession(page)
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 20 })

        // The first move renders, but the second is reported before that render's effects can run
        await page.keyboard.press('ArrowLeft')
        await page.waitForTimeout(500)
        await release.evaluate((releaseHeld) => { releaseHeld() })
        await page.waitForTimeout(500)
        await page.keyboard.press('ArrowLeft')
        await page.waitForTimeout(500)
        await page.keyboard.type('XY')

        await expect(page.locator('.ql-editor')).toHaveText('HelXYlo')
    })

    test('redo puts the caret where typing left it', async ({ page }) => {
        const editor = page.locator('.ql-editor')
        await page.locator('button[data-test=edit-text-boxes]').click()
        await page.locator('[data-test="add"]').click()
        await expect(editor).toBeFocused()
        // Past the undo chunking, so that undo keeps the box, and stopped, so that slow typing is still one undo
        await page.clock.setFixedTime(Date.now() + 1100)
        await page.keyboard.type('Hello World')
        // Twice, since a wrong caret that the first redo saves to the undo stack shows up on the second
        for (let i = 0; i < 2; i++) {
            await page.keyboard.press('Control+z')
            await expect(editor).toHaveText('')
            await page.keyboard.press('Control+y')
            await expect(editor).toHaveText('Hello World')
        }
        await page.keyboard.type('!')
        await expect(editor).toHaveText('Hello World!')
    })
})
