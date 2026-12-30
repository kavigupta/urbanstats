import { expect, JSHandle, Locator, Page } from '@playwright/test'

import { testUndoChunking } from '../src/utils/undo-chunking'

import { nthEditor, typeInEditor } from './editor_test_utils'
import { mapper } from './mapper_test_utils'
import { getInput, loaded, replaceInput, target, test, urbanstatsFixture } from './test_utils'

const placeholder = 'Enter Urban Stats Script'

const firstEditor = (page: Page): Locator => page.locator('#test-editor-body').first()
const firstResult = (page: Page): Locator => page.locator('#test-editor-result').first()
const selectedText = (page: Page): Promise<string> => page.evaluate(() => window.getSelection()!.toString().trim())

/** The browser sends `selectionchange` some time after the selection changes. This makes everything else come first, until the returned function is called. */
async function holdSelectionChange(page: Page): Promise<JSHandle<() => void>> {
    return page.evaluateHandle(() => {
        const listener = (e: Event): void => { e.stopImmediatePropagation() }
        document.addEventListener('selectionchange', listener, { capture: true })
        return () => {
            document.removeEventListener('selectionchange', listener, { capture: true })
            document.dispatchEvent(new Event('selectionchange'))
        }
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

urbanstatsFixture('editor selection', `${target}/uss-documentation.html`, loaded, () => {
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

    test('undo restores a selection made just before an edit without a key press', async ({ page }) => {
        const script = (await firstEditor(page).textContent())!.trim()
        await holdSelectionChange(page)
        await firstEditor(page).click()
        await page.keyboard.press('Control+a')
        await page.keyboard.insertText('7')
        await expect(firstEditor(page)).toHaveText('7')

        await page.keyboard.press('Control+z')
        await expect(firstEditor(page)).toHaveText(script)
        await expect(firstEditor(page)).toBeFocused()
        expect(await selectedText(page)).toBe(script)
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

    test('a script finishing keeps the direction of a selection', async ({ page }) => {
        const releaseScripts = await editWithoutRunning(page)
        for (let i = 0; i < 3; i++) {
            await page.keyboard.press('Shift+ArrowLeft')
        }
        expect(await selectedText(page)).toBe('1;')

        await rerenderFromResult(page, releaseScripts)
        for (let i = 0; i < 2; i++) {
            await page.keyboard.press('Shift+ArrowLeft')
        }
        expect(await selectedText(page)).toBe('= 1;')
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

mapper(test, 'undo does not focus an editor that was left just before the edit', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await replaceInput(page, 'PW Density (r=1km)', 'Custom Expression')
    await typeInEditor(page, 0, ' ')
    await page.waitForTimeout(testUndoChunking)
    const releaseSelectionChange = await holdSelectionChange(page)
    await replaceInput(page, 'Uridis', 'Custom Expression')
    await expect(nthEditor(page, 1)).toBeVisible()
    await releaseSelectionChange.evaluate((release) => { release() })

    await page.keyboard.press('Control+z')
    await expect(getInput(page, 'Uridis')).toBeVisible()
    await expect(nthEditor(page, 0)).not.toBeFocused()
})
