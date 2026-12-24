import fs from 'fs'
import { gzipSync } from 'zlib'

import { expect, Locator, Page, TestInfo } from '@playwright/test'

import { urlFromCode } from './mapper_test_shared'
import { download, saveImage, saveSnapshot, screencap, test, urbanstatsFixture, waitForLoading, waitForMapsToRender } from './playwright_utils'

// Iceland and Urban Center by default, since they have little data to load
export function mapper(
    testFn: typeof test.only,
    name: string,
    { code, geo = 'Urban Center', universe = 'Iceland' }: { code: string, geo?: string, universe?: string },
    testBlock: (page: Page, testInfo: TestInfo) => Promise<void>,
): void {
    urbanstatsFixture(`quick-${code}`, urlFromCode(geo, universe, code), { beforeEach: waitForLoading }, () => {
        testFn(name, ({ page }, testInfo) => testBlock(page, testInfo))
    })
}

export function nthEditor(page: Page, n: number): Locator {
    return page.locator('pre[contenteditable="plaintext-only"]:not([inert] *)').nth(n)
}

export function errors(page: Page): Locator {
    return page.locator('#test-editor-result:not([inert] *)')
}

/** Unlike `toHaveText`, this compares whitespace too. */
export async function expectCode(page: Page, expected: string): Promise<void> {
    await expect.poll(() => nthEditor(page, 0).textContent()).toBe(expected)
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

/** Checks the selection of the first editor. */
export async function expectSelection(page: Page, expected: { anchor: number, focus: number }): Promise<void> {
    await expect(nthEditor(page, 0)).toBeFocused()
    await expect.poll(() => page.evaluate(() => {
        const selection = window.getSelection()
        return { anchor: selection?.anchorOffset, focus: selection?.focusOffset }
    })).toEqual(expected)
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

async function expectMainCode(page: Page, code: string): Promise<void> {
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

export async function downloadPNG(page: Page, testInfo: TestInfo): Promise<void> {
    await waitForLoading(page)
    // Map content layers are only drawn once something waits for the maps
    await waitForMapsToRender(page)
    saveImage(testInfo, fs.readFileSync(await download(page, page.locator('button:not(:disabled)', { hasText: /^Export as PNG$/ }))))
}

export function testCode(testFn: typeof test.only, geographyKind: string, universe: string, code: string, name: string, includeGeojson: boolean): void {
    urbanstatsFixture(name, urlFromCode(geographyKind, universe, code), { beforeEach: waitForLoading }, () => {
        testFn(name, async ({ page }, testInfo) => {
            await expectMainCode(page, code)
            await expectNoErrors(page)
            await toggleCustomScript(page)
            // now in autoux mode
            await expectNoErrors(page)
            await toggleCustomScript(page)
            // now in custom mode
            await expectNoErrors(page)
            await expectMainCode(page, code)
            await toggleCustomScript(page)
            // now in autoux mode
            await expectNoErrors(page)
            await page.reload()
            await waitForLoading(page)
            await toggleCustomScript(page)
            // back to custom mode
            await expectMainCode(page, code)
            await screencap(page, testInfo, { removeEntireMap: false })
            if (includeGeojson) {
                const geojson = fs.readFileSync(await download(page, page.locator('button', { hasText: /^Export as GeoJSON$/ })), 'utf8')
                saveSnapshot(testInfo, `mapping-geojson-${name}.json.gz`, gzipSync(JSON.stringify(JSON.parse(geojson), null, 2)))
            }
            await downloadPNG(page, testInfo)
        })
    })
}

export async function pointerDrag(locator: Locator, deltaX: number, deltaY: number): Promise<void> {
    const box = (await locator.boundingBox())!
    const downEvent = { pointerId: 1, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }
    const upEvent = { ...downEvent, clientX: downEvent.clientX + deltaX, clientY: downEvent.clientY + deltaY }
    await locator.dispatchEvent('pointerdown', downEvent)
    await locator.dispatchEvent('pointermove', upEvent)
    await locator.dispatchEvent('pointerup', upEvent)
}
