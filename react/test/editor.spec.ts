import { expect, Page, TestInfo } from '@playwright/test'

import { screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'
import { expectCode, expectSelection, nthEditor, typeInEditor } from './uss_editor_playwright_utils'

const keyMapping = new Map<string, string>(Object.entries({
    '\n': 'Enter',
    '\t': 'Tab',
    '\b': 'Backspace',
    '⬆': 'ArrowUp',
    '➡': 'ArrowRight',
    '⬇': 'ArrowDown',
    '⬅': 'ArrowLeft',
    '⌂': 'Home',
    '⌦': 'Delete',
    '␃': 'End',
}))

// One input event per character, like TestCafe's CDP char events. The undo chunking tests need a run of them sent without waiting on each.
async function typeTextWithKeys(page: Page, inputText: string): Promise<void> {
    const cdp = await page.context().newCDPSession(page)
    for (const part of inputText.split(new RegExp(`([${[...keyMapping.keys()].join('')}])`))) {
        const key = keyMapping.get(part)
        if (key !== undefined) {
            await page.keyboard.press(key)
        }
        else {
            await Promise.all(Array.from(part, char => cdp.send('Input.insertText', { text: char })))
        }
    }
    await cdp.detach()
}

async function expectResult(page: Page, expected: string): Promise<void> {
    await expect.poll(() => page.locator('#test-editor-result').first().textContent()).toBe(expected)
}

async function checkCode(page: Page, testInfo: TestInfo, code: string, expected: string): Promise<void> {
    await typeInEditor(page, 0, code)
    await expectResult(page, expected)
    await screencap(page, testInfo, { locator: page.locator('#test-editor-panel') })
}

async function expectSelectionIsNthEditor(page: Page, index: number | null): Promise<void> {
    if (index === null) {
        await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true)
    }
    else {
        await expect(nthEditor(page, index)).toBeFocused()
    }
}

const loaded = { beforeEach: waitForLoading }

urbanstatsFixture('editor test', `${target}/editor.html`, loaded, () => {
    test('basic arithmetic', async ({ page }, testInfo) => {
        await checkCode(page, testInfo, '2 + 3 ** 4 + 5 ** 2 * 3', '158')
    })

    test('functions', async ({ page }, testInfo) => {
        await checkCode(page, testInfo, 'min([max([1, 2, 3]), sum([4, 5, 6])])', '3')
    })

    test('conditionals', async ({ page }, testInfo) => {
        const code = `
x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
if (x > 5) { y = x * 2 } else { y = x / 2 }
y`
        const output = `[
    0.5,
    1,
    1.5,
    2,
    2.5,
    12,
    14,
    16,
    18,
    20
]`
        await checkCode(page, testInfo, code, output)
    })

    test('conditionals more complex', async ({ page }, testInfo) => {
        const code = `x = [2, 3, 4, 5]
y = [1, 2, 3, 4]
condition(x > 3)
y `
        const output = `[
    NaN,
    NaN,
    3,
    4
]`
        await checkCode(page, testInfo, code, output)
    })

    test('syntax errors', async ({ page }, testInfo) => {
        await checkCode(page, testInfo, '2 + (3 * 4', 'Expected closing bracket ) to match this one at 1:5')
    })

    test('syntax error halfway down', async ({ page }, testInfo) => {
        const code = `
x = [1, 2, 3, 4, 5]
y = [2, 3 4, 5]
z = [3, 4, 5, 6, 7]
`
        await checkCode(page, testInfo, code, 'Expected comma , or closing bracket ] after vector element at 3:11')
    })

    test('post-reload', async ({ page }, testInfo) => {
        await checkCode(page, testInfo, '2 + 3 ** 4 + 5 ** 2 * 3', '158')
        await page.reload()
        await waitForLoading(page)
        await expectResult(page, '158')
    })

    test('tab inserts spaces', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, 'if (true) {\n\t"hello"\n}')
        await expectCode(page, 'if (true) {\n    "hello"\n}\n')
    })

    test('deletes whole indent', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, 'if (true) {\n\t"hello"\n}⬆➡➡➡\b')
        await expectCode(page, 'if (true) {\n"hello"\n}\n')
    })

    test('enter inserts newline', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, '1 + 2\n3 + 4')
        await expectCode(page, '1 + 2\n3 + 4\n')
        await expectResult(page, '7')
    })

    test('backspace deletes newline', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, '"hi"\n"there"')
        await expectCode(page, '"hi"\n"there"\n')
        // Move to start of second line and backspace to join lines
        await page.keyboard.press('Home')
        await page.keyboard.press('Backspace')
        await expectCode(page, '"hi""there"\n')
    })

    test('backspace deletes selection spanning newline', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, '"ab"\n"cd"')
        for (const key of 'ArrowLeft ArrowLeft Shift+ArrowLeft Shift+ArrowLeft Shift+ArrowLeft Shift+ArrowLeft Shift+ArrowLeft Backspace'.split(' ')) {
            await page.keyboard.press(key)
        }
        await expectCode(page, '"ad"\n')
    })

    test('delete removes newline forward', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, '"ab"\n"cd"')
        // Move to end of first line and press delete
        await typeTextWithKeys(page, '⌂⬆␃⌦')
        await expectCode(page, '"ab""cd"\n')
    })

    test('delete removes selection spanning newline', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, '"ab"\n"cd"')
        for (const key of 'ArrowLeft ArrowLeft Shift+ArrowLeft Shift+ArrowLeft Shift+ArrowLeft Shift+ArrowLeft Shift+ArrowLeft Delete'.split(' ')) {
            await page.keyboard.press(key)
        }
        await expectCode(page, '"ad"\n')
    })

    test('autocomplete pi with enter', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, 'p\n')
        await expectCode(page, 'pi\n')
        await expectResult(page, '3.141592653589793')
    })

    test('autocomplete exp with tab', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, 'e⬇\t(1)')
        await expectCode(page, 'exp(1)\n')
        await expectResult(page, '2.718281828459045')
    })

    test('autocomplete sum with click', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, 's')
        await page.locator('div', { hasText: /^sum$/ }).first().click()
        await typeTextWithKeys(page, '([1, 2])')
        await expectCode(page, 'sum([1, 2])\n')
        await expectResult(page, '3')
    })
})

// Long undo chunking catches problems with initial undo chunk
urbanstatsFixture('editor (undoChunking = 10000)', `${target}/editor.html?undoChunking=10000`, loaded, () => {
    test('undo autocomplete', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, 'p\n')
        await expectCode(page, 'pi\n')
        await expectResult(page, '3.141592653589793')
        await page.keyboard.press('Control+z')
        await expectCode(page, 'Enter Urban Stats Script\n')
        await expectResult(page, 'null')
        await page.keyboard.press('Control+y')
        await expectCode(page, 'pi\n')
        await expectResult(page, '3.141592653589793')
        await expectSelection(page, { anchor: 2, focus: 2 })
    })
})

urbanstatsFixture('editor (undoChunking = 0)', `${target}/editor.html?undoChunking=0`, loaded, () => {
    test('undo redo selection select all', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, 'null')
        await page.keyboard.press('Control+a')
        await expectSelection(page, { anchor: 0, focus: 4 })
        await page.keyboard.press('Backspace')
        await expectCode(page, 'Enter Urban Stats Script\n')
        await page.keyboard.press('Control+z')
        await expectCode(page, 'null\n')
        await expectSelection(page, { anchor: 0, focus: 4 })
        await page.keyboard.press('Control+y')
        await expectCode(page, 'Enter Urban Stats Script\n')
        await page.keyboard.press('Control+z')
        await expectCode(page, 'null\n')
        await expectSelection(page, { anchor: 0, focus: 4 })
    })
})

urbanstatsFixture('editor (undoChunking = 500)', `${target}/editor.html?undoChunking=500`, loaded, () => {
    test('undo redo chunking middle', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, '"the quick brown fox"')
        await page.waitForTimeout(1000)
        await page.keyboard.press('ArrowLeft')
        await typeTextWithKeys(page, ' jumped over the lazy dog')
        await page.keyboard.press('Control+z')
        await expectCode(page, '"the quick brown fox"\n')
        const length = '"the quick brown fox'.length
        await expectSelection(page, { anchor: length, focus: length })
        await typeTextWithKeys(page, ' was cool')
        await page.keyboard.press('Control+y')
        await expectCode(page, '"the quick brown fox was cool"\n')
        await expectResult(page, '"the quick brown fox was cool"')
    })

    test('deselect', async ({ page }) => {
        await nthEditor(page, 0).click()
        await expectSelectionIsNthEditor(page, 0)
        await page.keyboard.press('Control+Shift+d')
        await expectSelectionIsNthEditor(page, null)
    })

    test('switch selection undo', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, '1')
        await page.waitForTimeout(1000)
        await typeTextWithKeys(page, ' + 2')
        await page.waitForTimeout(1000)
        await page.keyboard.press('Control+Shift+s')
        await expectSelectionIsNthEditor(page, 1)
        await typeTextWithKeys(page, ' + 3')
        await expectResult(page, '6')
        await page.keyboard.press('Control+z')
        await expectSelectionIsNthEditor(page, 1)
        await page.keyboard.press('Control+z')
        await expectSelectionIsNthEditor(page, 0)
        await page.keyboard.press('Control+y')
        await expectSelectionIsNthEditor(page, 1)
        await page.keyboard.press('Control+y')
        await expectSelectionIsNthEditor(page, 1)
        await expectResult(page, '6')
    })

    test('show documentation popover', async ({ page }, testInfo) => {
        const autocompleteMenu = page.locator('div', { hasText: /^colorPink$/ })
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, 'pi')
        await expect(autocompleteMenu.first()).toBeVisible()
        // The screenshot needs the value in the popover
        await expectResult(page, '3.141592653589793')
        await page.locator('span', { hasText: /^pi/ }).first().hover()
        await page.waitForTimeout(1000)
        await expect(autocompleteMenu).toHaveCount(0)
        const doc = page.locator('div', { hasText: /^The mathematical constant/ }).first()
        await expect(doc).toBeVisible()
        // Not fullPage, which would move the mouse and close the popover
        await screencap(page, testInfo, { fullPage: false, locator: page.locator('#test-editor-panel') })

        // hovering on the popover shouldn't close it
        await doc.hover()
        await expect(doc).toBeVisible()

        // hovering elsewhere should close the docs
        await page.locator('#searchbox').hover()
        await expect(doc).toHaveCount(0)

        // Continuing to type should reopen autocomplete
        await typeTextWithKeys(page, 'n')
        await expect(autocompleteMenu.first()).toBeVisible()
    })

    test('documentation popover link is clickable', async ({ page }) => {
        // The editor needs a selection, since that's what used to blur the editor and dismiss the popover on mousedown
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, 'pi')
        await page.locator('span', { hasText: /^pi/ }).first().hover()
        await page.waitForTimeout(1000)

        const docLink = page.locator('h4 a', { hasText: /^pi$/ })
        await expect(docLink).toBeVisible()
        const popup = page.waitForEvent('popup')
        await docLink.click()
        await expect(await popup).toHaveURL(/\/uss-documentation\.html/)
    })

    test('show values of constants and variables in popovers', async ({ page }) => {
        await nthEditor(page, 0).click()
        await typeTextWithKeys(page, 'tau = 2 * pi')
        // Hovering over tau opens no popover until it has a value
        await expectResult(page, '6.283185307179586')

        await page.locator('span', { hasText: /^pi/ }).first().hover()
        await page.waitForTimeout(1000)

        // Value of pi should show up in the docs, and we should be able to select it
        await expect.poll(() => page.evaluate(() => {
            const divs = Array.from(document.querySelectorAll('pre'))
            for (const div of divs) {
                if (div.textContent === '3.141592653589793') {
                    const range = document.createRange()
                    range.selectNodeContents(div)
                    const selection = window.getSelection()!
                    selection.removeAllRanges()
                    selection.addRange(range)
                    return window.getSelection()?.toString() === '3.141592653589793'
                }
            }
            return false
        })).toBe(true)

        await nthEditor(page, 0).hover()

        // We should also be able to inspect the value of tau
        await page.locator('span', { hasText: /^tau/ }).first().hover()
        await page.waitForTimeout(1000)

        // There should be 3 onscreen (2 editors, one popover)
        await expect(page.locator('pre', { hasText: /^6\.283185307179586$/ })).toHaveCount(3)
    })
})
