import { gzipSync } from 'zlib'

import { expect, Locator, Page } from '@playwright/test'

import { expectCode, screencap, target, test, urbanstatsFixture, waitForLoading, waitForSelectionChange } from './playwright_utils'

function urlFromCode(geographyKind: string, universe: string, code: string): string {
    const settingsJSON = JSON.stringify({
        geographies: [{ universe, geographyKind }],
        script: {
            uss: code,
        },
    })
    return `${target}/mapper.html?settings=${encodeURIComponent(gzipSync(settingsJSON).toString('base64'))}`
}

async function toggleCustomScript(page: Page): Promise<void> {
    await page.locator('label:not([inert] *)', { hasText: /^Enable custom script/ }).locator('..').locator('input[type="checkbox"]').click()
}

async function expectNoErrors(page: Page): Promise<void> {
    await expect(page.locator('#test-editor-result:not([inert] *)')).toHaveCount(0)
}

async function drag(locator: Locator, deltaX: number, deltaY: number): Promise<void> {
    const box = (await locator.boundingBox())!
    const downEvent = { pointerId: 1, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }
    const upEvent = { ...downEvent, clientX: downEvent.clientX + deltaX, clientY: downEvent.clientY + deltaY }
    await locator.dispatchEvent('pointerdown', downEvent)
    await locator.dispatchEvent('pointermove', upEvent)
    await locator.dispatchEvent('pointerup', upEvent)
}

function exactText(text: string): RegExp {
    return new RegExp(`^${text}$`)
}

export function runTests(platform: 'desktop' | 'mobile'): void {
    const resize = async (page: Page): Promise<void> => {
        if (platform === 'mobile') {
            await page.setViewportSize({ width: 400, height: 800 })
        }
    }

    const editTextBoxesButton = (page: Page): Locator => page.locator('button[data-test=edit-text-boxes]')
    const acceptButton = (page: Page): Locator => page.locator('button', { hasText: exactText('Accept') })

    async function changeValue(page: Page, from: string, to: string): Promise<void> {
        await page.locator(`input[value="${from}"] + iframe`).first().click()
        await page.locator('div', { hasText: exactText(to) }).first().click()
        await page.waitForTimeout(1000)
    }

    const expectedNewTextBoxCode = `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    textBoxes=[
        textBox(
            screenBounds={north: 0.75, east: 0.75, south: 0.25, west: 0.25},
            text=rtfDocument([
                rtfString(
                    "Hello, World!",
                    size=36,
                    font="Courier New",
                    bold=true,
                    underline=true
                ),
                rtfString("\\n", align=alignCenter),
                rtfString(
                    "This is text",
                    size=36,
                    font="Courier New",
                    bold=true,
                    underline=true
                ),
                rtfString("\\n", align=alignCenter)
            ]),
            backgroundColor=rgb(1, 0.973, 0.941),
            borderColor=rgb(0.2, 0.2, 0.2),
            borderWidth=1
        )
    ]
)
`

    urbanstatsFixture(`default map`, `${target}/mapper.html`, {
        beforeEach: async (page) => {
            await waitForLoading(page)
            await resize(page)
        },
    }, () => {
        test(`basic add box`, async ({ page }, testInfo) => {
            await editTextBoxesButton(page).click()
            await page.locator('[data-test="add"]').click()
            await page.locator('.ql-editor').focus()
            await page.keyboard.type('Hello, World!')
            await screencap(page, testInfo)
            await page.locator('button:not(:disabled)', { hasText: exactText('Accept') }).click()

            await expect(page.locator('p', { hasText: exactText('Hello, World!') })).toBeVisible()
            await expect(editTextBoxesButton(page)).toBeVisible()
            if (platform === 'desktop') {
                // Flaky for mobile layout
                await screencap(page, testInfo)
            }
            else {
                // Gives the remounted maps their distinct labels before the end-of-test accessibility check
                await waitForLoading(page)
            }
        })

        test(`typing is not scrambled when selection reports lag behind keystrokes`, async ({ page }) => {
            await page.evaluate(() => {
                (window as { testSelectionReportDelay?: number }).testSelectionReportDelay = 50
            })
            await editTextBoxesButton(page).click()
            await page.locator('[data-test="add"]').click()
            await page.locator('.ql-editor').focus()
            await page.keyboard.type('Hello, World!')
            await page.locator('button:not(:disabled)', { hasText: exactText('Accept') }).click()

            await expect(page.locator('p', { hasText: exactText('Hello, World!') })).toBeVisible()
            // Gives the remounted maps their distinct labels before the end-of-test accessibility check
            await waitForLoading(page)
        })

        test(`create a new text box with formatting`, async ({ page }, testInfo) => {
            // Open the "Edit Text Boxes" dialog and add a new text box
            await editTextBoxesButton(page).click()
            await page.locator('[data-test="add"]').click()

            // Set font, size, and formatting
            await changeValue(page, 'Jost', 'Courier New')
            await changeValue(page, '16', '36')
            await page.locator('button', { hasText: exactText('B') }).click() // Bold
            await page.locator('button', { hasText: exactText('U') }).click() // Underline
            await page.locator('button[icon="center"]').click() // Center alignment

            // Add text content, without a click, which would lose the formatting chosen for the caret
            await expect(page.locator('.ql-editor')).toBeFocused()
            await page.keyboard.type('Hello, World!')
            await page.keyboard.press('Enter')
            await page.keyboard.type('This is text')

            // Finalize changes and verify still editable
            await screencap(page, testInfo)
            await acceptButton(page).click()
            await expect(editTextBoxesButton(page)).toBeVisible()

            // Verify no errors and expected code
            await toggleCustomScript(page)
            await expectNoErrors(page)
            await expectCode(page, expectedNewTextBoxCode)
        })

        // Setting the value directly keeps the focus, and so the selection, in the editor
        async function inputTextColor(page: Page, value: string): Promise<void> {
            await page.evaluate((color) => {
                const input: HTMLInputElement = document.querySelector('[data-test="textColor"] input[type="color"]')!
                // https://stackoverflow.com/a/46012210/724702
                // eslint-disable-next-line @typescript-eslint/unbound-method -- Hack
                const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
                nativeInputValueSetter.call(input, color)
                input.dispatchEvent(new Event('input', { bubbles: true }))
            }, value)
        }

        test(`change background color, border color, border width, insert images, insert formulas, format formulas`, async ({ page }, testInfo) => {
            let dialogAnswer = (message: string): string => { throw new Error(`Unexpected dialog: ${message}`) }
            page.on('dialog', async (dialog) => { await dialog.accept(dialogAnswer(dialog.message())) })

            await editTextBoxesButton(page).click()
            await page.locator('[data-test="add"]').click()

            // Change background color
            // eslint-disable-next-line no-restricted-syntax -- Color constant for tests
            await page.locator('[data-test="backgroundColor"] input[type="color"]').fill('#6666ff')

            // Change border color
            // eslint-disable-next-line no-restricted-syntax -- Color constant for tests
            await page.locator('[data-test="borderColor"] input[type="color"]').fill('#ff0000')

            // Insert a formula using prompt
            dialogAnswer = () => 'E=mc^2 + AI'
            await page.locator('button[icon="formula"]').click()

            // Insert an image
            dialogAnswer = message => message.includes('alt text') ? 'A cat with a surprised face' : 'https://http.cat/images/301.jpg'
            await page.locator('button[icon="image"]').click()
            await expect(page.locator('.ql-editor img')).toHaveAttribute('alt', 'A cat with a surprised face')

            // Change border width
            await changeValue(page, '1', '5')

            // Format the formula
            await page.locator('.ql-editor').focus()
            await waitForSelectionChange(page)
            await page.keyboard.press('Control+a')
            await waitForSelectionChange(page)
            // eslint-disable-next-line no-restricted-syntax -- Color constant for tests
            await inputTextColor(page, '#00FF00')

            // Insert text before the formula and make it black
            // TODO It's technically a bug that you have to insert a space before you get different formatting
            await page.keyboard.press('ArrowLeft')
            await page.keyboard.type(' ')
            await page.keyboard.press('ArrowLeft')
            await waitForSelectionChange(page)
            // eslint-disable-next-line no-restricted-syntax -- Color constant for tests
            await inputTextColor(page, '#000000')

            await page.keyboard.type('some stuff')

            // Select everything and resize
            await page.keyboard.press('Control+a')
            await waitForSelectionChange(page)
            await changeValue(page, '16', '24')

            // Accept changes and verify the "Edit Text Boxes" button is visible
            await acceptButton(page).click()
            await expect(editTextBoxesButton(page)).toBeVisible()

            // Ensure no errors, take a screenshot, and toggle custom script
            await expectNoErrors(page)
            if (platform === 'desktop') {
                // Flaky for mobile layout
                await screencap(page, testInfo)
            }
            await toggleCustomScript(page)

            // Verify the expected code
            const expected = `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    textBoxes=[
        textBox(
            screenBounds={north: 0.75, east: 0.75, south: 0.25, west: 0.25},
            text=rtfDocument([
                rtfString("some stuff", size=24, color=rgb(0, 0, 0)),
                rtfString(" ", size=24, color=rgb(0, 1, 0)),
                rtfFormula("E=mc^2 + AI", size=24, color=rgb(0, 1, 0)),
                rtfImage(
                    "https://http.cat/images/301.jpg",
                    size=24,
                    color=rgb(0, 1, 0),
                    alt="A cat with a surprised face"
                ),
                rtfString("\\n")
            ]),
            backgroundColor=rgb(0.4, 0.4, 1),
            borderColor=rgb(1, 0, 0),
            borderWidth=5
        )
    ]
)
`
            await expectCode(page, expected)

            // Reopen dialog, duplicate, delete, and finalize changes
            await toggleCustomScript(page)
            await editTextBoxesButton(page).click()
            await page.locator('[data-test="duplicate"]').click()
            await page.locator('[data-test="delete"]').nth(1).click()
            await acceptButton(page).click()

            // Verify code is still the same
            await toggleCustomScript(page)
            await expectCode(page, expected)
        })

        test('add new text box via autoux', async ({ page }) => {
            await page.locator('label', { hasText: exactText('Text Boxes') }).click()
            await waitForLoading(page)
            await expectNoErrors(page)
            await toggleCustomScript(page)
            await expectCode(page, `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    textBoxes=[
        textBox(
            screenBounds={west: 0, east: 0, north: 0, south: 0},
            text=rtfDocument([rtfString("")])
        )
    ]
)
`)
        })
    })

    urbanstatsFixture('with previous text box', urlFromCode('Subnational Region', 'USA', expectedNewTextBoxCode), {
        beforeEach: async (page) => {
            await waitForLoading(page)
            await resize(page)
            await toggleCustomScript(page)
        },
    }, () => {
        function getSelection(page: Page): Promise<{ text: string, anchorOffset: number, focusOffset: number }> {
            return page.evaluate(() => {
                const selection = window.getSelection()!
                return { text: selection.toString(), anchorOffset: selection.anchorOffset, focusOffset: selection.focusOffset }
            })
        }

        test(`duplicate text box, edit, resize, resposition, move down`, async ({ page }, testInfo) => {
            // Open dialog and duplicate text box
            await editTextBoxesButton(page).click()
            await page.locator('[data-test="duplicate"]').click()

            // Edit duplicated text box
            const editor = page.locator('.ql-editor').nth(1)
            await editor.focus()
            // Undo restores the selection in the text node, so start it there rather than in the paragraph
            await editor.locator('p').nth(1).evaluate((paragraph) => {
                const text = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT).nextNode()!
                window.getSelection()!.setBaseAndExtent(text, 0, text, text.textContent!.length)
            })
            await waitForSelectionChange(page)
            const selection1 = await getSelection(page)
            await changeValue(page, 'Courier New', 'Times New Roman')
            await editor.focus()
            await waitForSelectionChange(page)
            await page.keyboard.type('A line')
            await page.keyboard.press('Enter')
            await page.keyboard.type('Another line')
            await expect.poll(() => editor.textContent()).toBe('Hello, World!A lineAnother line')

            // Undo/Redo changes
            await page.keyboard.press('Control+z')
            await expect.poll(() => editor.textContent()).toBe('Hello, World!This is text')
            await expect.poll(() => getSelection(page)).toEqual(selection1)
            await page.keyboard.press('Control+y')
            // Only the text: Quill doesn't report the caret after every keystroke, so redo can restore it a few characters early
            await expect.poll(() => editor.textContent()).toBe('Hello, World!A lineAnother line')

            // Move, resize, and reorder text box
            await drag(page.locator('[data-test="move"]').nth(1), 100, 100)
            await drag(page.locator('[data-test="bottomRight"]').nth(1), 100, 100)
            await page.locator('[data-test="moveDown"]').first().click()
            await drag(page.locator('[data-test="move"]').nth(1), -100, -100)

            // Finalize and verify
            await acceptButton(page).click()
            await expect(editTextBoxesButton(page)).toBeVisible()
            await expectNoErrors(page)
            await screencap(page, testInfo)
            await toggleCustomScript(page)
            await expectCode(page, `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    textBoxes=[
        textBox(
            screenBounds={${platform === 'mobile' ? 'north: 0.5, east: 1, south: 0, west: 0.5' : 'north: 0.627, east: 0.985, south: 0, west: 0.392'}},
            text=rtfDocument([
                rtfString(
                    "Hello, World!",
                    size=36,
                    font="Courier New",
                    bold=true,
                    underline=true
                ),
                rtfString("\\n", align=alignCenter),
                rtfString(
                    "A line",
                    size=36,
                    font="Times New Roman",
                    bold=true,
                    underline=true
                ),
                rtfString("\\n", align=alignCenter),
                rtfString(
                    "Another line",
                    size=36,
                    font="Times New Roman",
                    bold=true,
                    underline=true
                ),
                rtfString("\\n", align=alignCenter)
            ]),
            backgroundColor=rgb(1, 0.973, 0.941),
            borderColor=rgb(0.2, 0.2, 0.2),
            borderWidth=1
        ),
        textBox(
            screenBounds={${platform === 'mobile' ? 'north: 1, east: 0.5, south: 0.5, west: 0' : 'north: 0.923, east: 0.658, south: 0.423, west: 0.158'}},
            text=rtfDocument([
                rtfString(
                    "Hello, World!",
                    size=36,
                    font="Courier New",
                    bold=true,
                    underline=true
                ),
                rtfString("\\n", align=alignCenter),
                rtfString(
                    "This is text",
                    size=36,
                    font="Courier New",
                    bold=true,
                    underline=true
                ),
                rtfString("\\n", align=alignCenter)
            ]),
            backgroundColor=rgb(1, 0.973, 0.941),
            borderColor=rgb(0.2, 0.2, 0.2),
            borderWidth=1
        )
    ]
)
`,
            )
        })
    })
}
