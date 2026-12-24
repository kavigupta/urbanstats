import { expect, Locator, Page, TestInfo } from '@playwright/test'

import {
    checkSelector, errors, expectNoErrors, mainCode, nthEditor, toggleCustomScript, typeInEditor, waitForSelectionChange,
} from './mapper_playwright_utils'
import { urlFromCode } from './mapper_test_shared'
import { getInput, replaceInput, screencap, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

// Iceland and Urban Center by default, since they have little data to load
function mapper(
    testFn: typeof test.only,
    name: string,
    { code, geo = 'Urban Center', universe = 'Iceland' }: { code: string, geo?: string, universe?: string },
    testBlock: (page: Page, testInfo: TestInfo) => Promise<void>,
): void {
    urbanstatsFixture(`quick-${code}`, urlFromCode(geo, universe, code), { beforeEach: waitForLoading }, () => {
        testFn(name, ({ page }, testInfo) => testBlock(page, testInfo))
    })
}

async function checkBox(page: Page, label: RegExp): Promise<void> {
    await checkSelector(page, label).click()
}

function computedValue(page: Page, name: string): Locator {
    return page.locator(`input[data-test="computed-value"][data-test-name="${name}"]:not([inert] *)`)
}

/** Unlike `toHaveText`, this compares whitespace too. */
async function expectEditorText(page: Page, editorIndex: number, expected: string): Promise<void> {
    await expect.poll(() => nthEditor(page, editorIndex).textContent()).toBe(expected)
}

async function expectNoEditorFocused(page: Page): Promise<void> {
    await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true)
}

async function expectCaret(page: Page, editorIndex: number, offset: number): Promise<void> {
    await expect(nthEditor(page, editorIndex)).toBeFocused()
    await expect.poll(() => page.evaluate(() => {
        const selection = window.getSelection()
        return { anchor: selection?.anchorOffset, focus: selection?.focusOffset }
    })).toEqual({ anchor: offset, focus: offset })
}

async function typeLineAtStart(page: Page, editorIndex: number, text: string): Promise<void> {
    await typeInEditor(page, editorIndex, '')
    await page.keyboard.press('Home')
    await waitForSelectionChange(page)
    await page.keyboard.type(`${text}\n`)
}

const conditionCode = 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)'

mapper(test, 'title follows the map', { code: 'cMap(data=density_pw_1km, label="First")' }, async (page) => {
    await expect(page).toHaveTitle('First')
    await toggleCustomScript(page)
    // The title is read out of the script, so an edit that never navigates still has to move it.
    await typeInEditor(page, 0, 'cMap(data=density_pw_1km, label="Second")', { clear: true })
    await expect(page).toHaveTitle('Second')
    await typeInEditor(page, 0, 'cMap(data=density_pw_1km)', { clear: true })
    await expect(page).toHaveTitle('PW Density (r=1km)')
})

mapper(test, 'manipulate point map', { code: 'pMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await toggleCustomScript(page)
    await expectNoErrors(page)
})

mapper(test, 'manipulate insets', { code: 'cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await toggleCustomScript(page)
    await expectNoErrors(page)
    await checkBox(page, /^Insets/)
    await expect(getInput(page, 'Custom Insets')).toBeVisible() // Insets immediately deconstruct when checked
    await replaceInput(page, 'Iceland', 'Custom Inset', 1) // second one, since the first is the universe selector
    const east = page.locator('input[value^="-13.4"]:not([inert] *)')
    await east.click()
    await east.fill('-13')
    await page.keyboard.press('Enter')
    await expectNoErrors(page)
    await toggleCustomScript(page)
    await expect.poll(() => mainCode(page).textContent()).toBe(
        `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    insets=constructInsets([
        constructInset(
            screenBounds={north: 1, east: 1, south: 0, west: 0},
            mapBounds={north: 66.546, east: -13, south: 63.384, west: -24.542},
            mainMap=true,
            name="Iceland"
        )
    ])
)\n`,
    )
})

mapper(test, 'cluster map enable insets', { code: 'clusterMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page, testInfo) => {
    await toggleCustomScript(page)
    await expectNoErrors(page)
    await checkBox(page, /^Insets/)
    await expectNoErrors(page)
    await screencap(page, testInfo, { removeEntireMap: false, scrollPaneTo: checkSelector(page, /^Insets/) })
})

mapper(test, 'scale shows the bounds it computed', { code: 'cMap(data=density_pw_1km, scale=linearScale(min=1, max=3), ramp=rampUridis)' }, async (page) => {
    await toggleCustomScript(page)
    await expect(computedValue(page, 'center')).toHaveValue('2')
    await expect(computedValue(page, 'min')).toHaveCount(0)
    await expect(computedValue(page, 'max')).toHaveCount(0)
})

mapper(test, 'computed bounds outlive a failed run', { code: 'cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await toggleCustomScript(page)
    await expect(computedValue(page, 'min')).toBeVisible()
    await checkBox(page, /^max/)
    await replaceInput(page, 'Constant', 'Custom Expression')
    await typeInEditor(page, 0, 'unknownFunction()', { clear: true })
    await expect(errors(page)).toHaveText(['Undefined variable: unknownFunction at 1:1-15'])
    await expect(computedValue(page, 'min')).toBeVisible()
})

function errorInSubfield(testFn: typeof test.only, category: string, errorCausingCode: string, error: string): void {
    mapper(testFn, `${category} error in subfield`, { code: 'cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page, testInfo) => {
        await toggleCustomScript(page)
        await expectNoErrors(page)
        await replaceInput(page, 'Linear Scale', 'Custom Expression')
        await typeInEditor(page, 0, errorCausingCode, { clear: true })
        await expect(errors(page)).toHaveText([error])
        await screencap(page, testInfo, { removeEntireMap: false })
    })
}

errorInSubfield(test, 'syntax', 'linearScale(max=)', 'Unexpected bracket ) at 1:17')
errorInSubfield(test, 'semantic', 'linearScale(max=2 + "hi")', 'Invalid types for operator +: number and string at 1:17-24')

function errorInSubsubfield(testFn: typeof test.only, category: string, errorCausingCode: string, error: string): void {
    mapper(testFn, `${category} error in subsubfield`, { code: 'cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page, testInfo) => {
        await toggleCustomScript(page)
        await expectNoErrors(page)
        await checkBox(page, /^max/)
        await replaceInput(page, 'Constant', 'Custom Expression')
        await typeInEditor(page, 0, errorCausingCode, { clear: true })
        await expect(errors(page)).toHaveText([error])
        await screencap(page, testInfo, { removeEntireMap: false })
    })
}

errorInSubsubfield(test, 'syntax', '0.1 + ', 'Unexpected end of input at 1:5')
errorInSubsubfield(test, 'semantic', 'unknownFunction()', 'Undefined variable: unknownFunction at 1:1-15')

mapper(test, 'race condition', { code: conditionCode }, async (page) => {
    for (let i = 0; i < 10; i++) {
        await replaceInput(page, 'Urban Center', 'Subnational Region')
        await replaceInput(page, 'Iceland', 'USA')

        await page.keyboard.press('Control+z')
        await expect(getInput(page, 'Iceland')).toBeVisible()

        await page.keyboard.press('Control+z')
        await expect(getInput(page, 'Urban Center')).toBeVisible()
    }
})

function undoButton(page: Page): Locator {
    return page.locator('button', { hasText: /^Undo$/ })
}

function redoButton(page: Page): Locator {
    return page.locator('button', { hasText: /^Redo$/ })
}

undoRedoTest(test, 'desktop', false)
undoRedoTest(test, 'mobile', true)

function undoRedoTest(testFn: typeof test.only, name: string, mobile: boolean): void {
    const doUndo = (page: Page): Promise<void> => mobile ? undoButton(page).click() : page.keyboard.press('Control+z')
    const doRedo = (page: Page): Promise<void> => mobile ? redoButton(page).click() : page.keyboard.press('Control+y')
    mapper(testFn, `undo redo ${name}`, { code: conditionCode }, async (page) => {
        if (mobile) {
            await page.setViewportSize({ width: 400, height: 800 })
            await expect(undoButton(page)).toBeDisabled()
        }

        await replaceInput(page, 'Urban Center', 'Subnational Region')
        await page.waitForTimeout(2000)
        await replaceInput(page, 'Iceland', 'USA')
        await page.waitForTimeout(2000)
        await replaceInput(page, 'PW Density (r=1km)', 'Custom Expression')
        await page.waitForTimeout(2000)
        await typeLineAtStart(page, 0, '"Hello, World"')
        await page.waitForTimeout(2000)
        await replaceInput(page, 'Uridis', 'Custom Expression')
        await page.waitForTimeout(2000)
        await typeLineAtStart(page, 1, '"Hello, World"')
        await page.waitForTimeout(2000)

        await doUndo(page)
        await expectEditorText(page, 1, 'rampUridis\n')
        await expectEditorText(page, 0, '"Hello, World"\ndensity_pw_1km\n')
        await expectCaret(page, 1, 0)

        await doUndo(page)
        await expect(getInput(page, 'Uridis')).toBeVisible()
        await expectEditorText(page, 0, '"Hello, World"\ndensity_pw_1km\n')
        await expect(nthEditor(page, 1)).toHaveCount(0)
        await expectNoEditorFocused(page)

        await doUndo(page)
        await expectEditorText(page, 0, 'density_pw_1km\n')
        await expectCaret(page, 0, 0)

        await doUndo(page)
        await expect(getInput(page, 'PW Density (r=1km)')).toBeVisible()
        await expect(nthEditor(page, 0)).toHaveCount(0)
        await expectNoEditorFocused(page)

        await doUndo(page)
        await expect(getInput(page, 'Iceland')).toBeVisible()

        await doUndo(page)
        await expect(getInput(page, 'Urban Center')).toBeVisible()

        if (mobile) {
            await expect(undoButton(page)).toBeDisabled()
            await expect(redoButton(page)).toBeEnabled()
        }

        await doRedo(page)
        await expect(getInput(page, 'Subnational Region')).toBeVisible()

        await doRedo(page)
        await expect(getInput(page, 'USA')).toBeVisible()
        await expectNoEditorFocused(page)

        await doRedo(page)
        await expectEditorText(page, 0, 'density_pw_1km\n')
        await expectCaret(page, 0, 0)

        await doRedo(page)
        await expectEditorText(page, 0, '"Hello, World"\ndensity_pw_1km\n')
        await expectNoEditorFocused(page)

        await doRedo(page)
        await expectEditorText(page, 1, 'rampUridis\n')
        await expectCaret(page, 1, 0)

        await doRedo(page)
        await expectEditorText(page, 1, '"Hello, World"\nrampUridis\n')
        // The caret stays at the start of the line after the inserted one
        await expectCaret(page, 1, 1)

        if (mobile) {
            await expect(undoButton(page)).toBeEnabled()
            await expect(redoButton(page)).toBeDisabled()
        }
    })
}
