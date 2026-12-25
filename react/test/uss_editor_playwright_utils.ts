import { expect, Locator, Page } from '@playwright/test'

import { waitForLoading } from './playwright_utils'

export function nthEditor(page: Page, n: number): Locator {
    return page.locator('pre[contenteditable="plaintext-only"]:not([inert] *)').nth(n)
}

export function errors(page: Page): Locator {
    return page.locator('#test-editor-result:not([inert] *)')
}

/** Unlike `toHaveText`, this compares whitespace too. */
export async function expectCode(page: Page, expected: string, editorIndex = 0): Promise<void> {
    await expect.poll(() => nthEditor(page, editorIndex).textContent()).toBe(expected)
}

/**
 * The editor learns of a new selection from an event that arrives after the key press or click.
 * Playwright can act before that, and the editor then restores its old selection.
 */
export async function waitForSelectionChange(page: Page): Promise<void> {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
    // Goes around the event loop enough times for React to render the new selection
    await waitForLoading(page)
}

export async function typeInEditor(page: Page, n: number, text: string, { clear = false } = {}): Promise<void> {
    const editor = nthEditor(page, n)
    await editor.click()
    await waitForSelectionChange(page)
    if (clear) {
        await page.keyboard.press('Control+a')
        await waitForSelectionChange(page)
        await page.keyboard.press('Backspace')
    }
    else {
        // Clicking a narrow editor lands the caret inside the text rather than past the end of it
        await editor.evaluate((element) => {
            const selection = window.getSelection()!
            selection.selectAllChildren(element)
            selection.collapseToEnd()
        })
    }
    await waitForSelectionChange(page)
    await page.keyboard.type(text)
}

/** Checks that the editor is focused and has this selection. */
export async function expectSelection(page: Page, expected: { anchor: number, focus: number }, editorIndex = 0): Promise<void> {
    await expect(nthEditor(page, editorIndex)).toBeFocused()
    await expect.poll(() => page.evaluate(() => {
        const selection = window.getSelection()
        return { anchor: selection?.anchorOffset, focus: selection?.focusOffset }
    })).toEqual(expected)
}

export async function expectSelectionIsNthEditor(page: Page, index: number | null): Promise<void> {
    if (index === null) {
        await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true)
    }
    else {
        await expect(nthEditor(page, index)).toBeFocused()
    }
}

export function checkSelector(page: Page, label: RegExp): Locator {
    return page.locator('label:not([inert] *)', { hasText: label }).locator('..').locator('input[type="checkbox"]')
}

export async function toggleCustomScript(page: Page): Promise<void> {
    await checkSelector(page, /^Enable custom script/).click()
}

export function mainCode(page: Page): Locator {
    return page.locator('#test-editor-body')
}

export async function expectMainCode(page: Page, code: string): Promise<void> {
    await expect.poll(async () => (await mainCode(page).textContent())?.trim()).toBe(code.trim())
}

export async function checkTextboxesDirect(page: Page, names: string[], nth: number): Promise<void> {
    for (const name of names) {
        const checkbox = page.locator('div.checkbox-setting:not([inert] *)').getByRole('checkbox', { name, exact: true }).nth(nth)
        const wasChecked = await checkbox.isChecked()
        await checkbox.click()
        await expect(checkbox, `Clicking ${name} did not toggle it`).toBeChecked({ checked: !wasChecked })
    }
}

export function dragHandle(page: Page, nth: number): Locator {
    return page.locator('button[aria-roledescription="sortable"]:not([inert] *)').nth(nth)
}

export async function expectNoErrors(page: Page): Promise<void> {
    await expect(errors(page)).toHaveCount(0)
}
