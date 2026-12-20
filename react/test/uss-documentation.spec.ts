import { expect, Locator, Page } from '@playwright/test'

import { constantCategories } from '../src/urban-stats-script/documentation-category'

import { screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

function nthEditor(page: Page, n: number): Locator {
    return page.locator('pre[contenteditable="plaintext-only"]:not([inert] *)').nth(n)
}

function describeSelection(page: Page): Promise<{ isCollapsed: boolean, anchor: string, focus: string, activeElement: string }> {
    return page.evaluate(() => {
        const selection = window.getSelection()!
        const describeNode = (node: Node | null): string => `${node?.nodeName} ${JSON.stringify(node?.textContent?.slice(0, 20))}`
        return {
            isCollapsed: selection.isCollapsed,
            anchor: `${describeNode(selection.anchorNode)} @${selection.anchorOffset}`,
            focus: `${describeNode(selection.focusNode)} @${selection.focusOffset}`,
            activeElement: describeNode(document.activeElement),
        }
    })
}

/**
 * The editor learns of a new selection from an event that arrives after the key press or click.
 * Playwright can act before that, and the editor then restores its old selection, which can move the focus.
 */
async function waitForSelectionChange(page: Page): Promise<void> {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
    // Goes around the event loop enough times for React to render the new selection
    await waitForLoading(page)
}

urbanstatsFixture('uss documentation', `${target}/uss-documentation.html`, { beforeEach: waitForLoading }, () => {
    test('undo is scoped by editor', async ({ page }) => {
        const placeholder = 'Enter Urban Stats Script\n'
        const result = page.locator('#test-editor-panel').first().locator('#test-editor-result')
        // Results rerender the editor and reset its selection, which can race with the next key or click
        const expectOriginal = async (): Promise<void> => {
            await expect.poll(() => nthEditor(page, 0).textContent()).not.toBe(placeholder)
            await expect(result).toHaveText('22')
            await waitForSelectionChange(page)
        }
        const expectCleared = async (): Promise<void> => {
            await expect.poll(() => nthEditor(page, 0).textContent()).toBe(placeholder)
            await expect(result).toHaveText('null')
            await waitForSelectionChange(page)
        }

        await expectOriginal()
        await nthEditor(page, 0).click()
        await waitForSelectionChange(page)
        await page.keyboard.press('Control+a')
        await waitForSelectionChange(page)
        // Polls the whole description, so that a failure shows where the selection was
        await expect.poll(() => describeSelection(page)).toMatchObject({ isCollapsed: false })
        await page.keyboard.press('Backspace')
        await expectCleared()
        await page.keyboard.press('Control+z')
        await expectOriginal()
        await page.keyboard.press('Control+y')
        await expectCleared()
        await page.locator('h1').first().click()
        await waitForSelectionChange(page)
        await page.keyboard.press('Control+z')
        await expectCleared()
        await nthEditor(page, 1).click()
        await waitForSelectionChange(page)
        await page.keyboard.press('Control+z')
        await expectCleared()
        await nthEditor(page, 0).click()
        await waitForSelectionChange(page)
        await page.keyboard.press('Control+z')
        await expectOriginal()
    })

    test('documentation screenshot collapsed', async ({ page }, testInfo) => {
        // waitForLoading doesn't wait for the editors' results
        await expect(page.locator('#test-editor-result').first()).toBeVisible()
        await expect(page.locator('#test-editor-panel:not(:has(#test-editor-result))')).toHaveCount(0)
        await screencap(page, testInfo)
    })

    for (const category of constantCategories) {
        test(`documentation screenshot constants category page (${category})`, async ({ page }, testInfo) => {
            await page.goto(`${target}/uss-documentation.html?doc=${category}`)
            await screencap(page, testInfo)
        })
    }
})
