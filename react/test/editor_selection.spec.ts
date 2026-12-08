import { expect, JSHandle, Locator, Page } from '@playwright/test'

import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const placeholder = 'Enter Urban Stats Script'

const firstEditor = (page: Page): Locator => page.locator('#test-editor-body').first()
const firstResult = (page: Page): Locator => page.locator('#test-editor-result').first()
const selectedText = (page: Page): Promise<string> => page.evaluate(() => window.getSelection()!.toString().trim())

/** The browser sends `selectionchange` some time after the selection changes. This makes everything else come first. */
async function holdSelectionChange(page: Page): Promise<void> {
    await page.evaluate(() => {
        document.addEventListener('selectionchange', (e) => { e.stopImmediatePropagation() }, { capture: true })
    })
}

/** Changes the first script, and returns a function that lets it run. */
async function editWithoutRunning(page: Page): Promise<JSHandle<() => void>> {
    const releaseScripts = await page.evaluateHandle(() => {
        // eslint-disable-next-line @typescript-eslint/unbound-method -- called with its worker below
        const postMessage = Worker.prototype.postMessage
        const held: (() => void)[] = []
        Worker.prototype.postMessage = function (this: Worker, message: unknown) {
            held.push(() => { postMessage.call(this, message) })
        }
        return () => { held.forEach((send) => { send() }) }
    })
    await firstEditor(page).click()
    await page.keyboard.press('Control+Home')
    await page.keyboard.type('z = 1; ')
    await expect(firstEditor(page)).toContainText('z = 1; x = 2')
    return releaseScripts
}

/** Lets the script run, and waits for the editor to rebuild its contents with the result. */
async function rerenderFromResult(page: Page, releaseScripts: JSHandle<() => void>): Promise<void> {
    const oldContents = await firstEditor(page).locator('span').first().elementHandle()
    await releaseScripts.evaluate((release) => { release() })
    await expect.poll(() => oldContents.evaluate(element => element.isConnected)).toBe(false)
}

urbanstatsFixture('editor selection', `${target}/uss-documentation.html`, { beforeEach: waitForLoading }, () => {
    test.beforeEach(async ({ page }) => {
        await expect(firstResult(page)).toHaveText('22')
    })

    test('undo restores a selection made just before the edit', async ({ page }) => {
        const script = (await firstEditor(page).textContent())!.trim()
        await holdSelectionChange(page)
        await firstEditor(page).click()
        await page.keyboard.press('Control+a')
        await page.keyboard.press('Backspace')
        await expect(firstEditor(page)).toHaveText(placeholder)

        await page.keyboard.press('Control+z')
        await expect(firstEditor(page)).toHaveText(script)
        await expect(firstEditor(page)).toBeFocused()
        expect(await selectedText(page)).toBe(script)

        await page.keyboard.press('Control+y')
        await expect(firstEditor(page)).toHaveText(placeholder)
    })

    test('a script finishing keeps a selection made just before', async ({ page }) => {
        const releaseScripts = await editWithoutRunning(page)
        const script = (await firstEditor(page).textContent())!.trim()
        await holdSelectionChange(page)
        await page.keyboard.press('Control+a')
        expect(await selectedText(page)).toBe(script)

        await rerenderFromResult(page, releaseScripts)
        expect(await selectedText(page)).toBe(script)
    })

    test('a script finishing does not take focus back after a click elsewhere', async ({ page }) => {
        const releaseScripts = await editWithoutRunning(page)
        await holdSelectionChange(page)
        await page.locator('h1').first().click()
        await expect(firstEditor(page)).not.toBeFocused()

        await rerenderFromResult(page, releaseScripts)
        await expect(firstEditor(page)).not.toBeFocused()
    })
})
