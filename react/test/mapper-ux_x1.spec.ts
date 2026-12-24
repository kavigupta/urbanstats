import { expect, Locator, Page, TestInfo } from '@playwright/test'

import { testUndoChunking } from '../src/utils/undo-chunking'

import { urlFromCode } from './mapper_test_shared'
import { checkSelector, downloadImage, expectCode, getInput, linkWithExactText, replaceInput, screencap, target, test, toggleCustomScript, typeInEditor, urbanstatsFixture, waitForLoading, withHamburgerMenu } from './playwright_utils'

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

async function checkTextboxesDirect(page: Page, names: string[]): Promise<void> {
    for (const name of names) {
        const label = page.locator('label', { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) })
        const checkbox = page.locator('div.checkbox-setting:not([inert] *)').filter({ has: label }).first().locator('input')
        const wasChecked = await checkbox.isChecked()
        await checkbox.click()
        await expect(checkbox, `Clicking ${name} did not toggle it`).toBeChecked({ checked: !wasChecked })
    }
}

function addVectorElementButton(page: Page): Locator {
    return page.locator('button[data-test-id="test-add-vector-element-button"]:not([inert] *)')
}

urbanstatsFixture('mapper default', `${target}/mapper.html`, { beforeEach: waitForLoading }, () => {
    test('showing a popover does not clip in split view', async ({ page }, testInfo) => {
        await toggleCustomScript(page)
        await page.locator('span', { hasText: /^linearScale/ }).first().hover()
        await page.waitForTimeout(1000)
        const doc = page.locator('div', { hasText: /^Creates a linear scale/ }).first()
        const editor = page.locator('#test-editor-body')
        await expect(doc).toBeVisible()
        const docBox = (await doc.boundingBox())!
        const editorBox = (await editor.boundingBox())!
        expect(docBox.x + docBox.width).toBeLessThan(editorBox.x + editorBox.width)
        // Not fullPage, which would move the mouse and close the popover
        await screencap(page, testInfo, { fullPage: false, locator: page.locator('[data-test=split-left]'), removeEntireMap: false })
    })

    for (const platform of ['desktop', 'mobile']) {
        test(`open sidebar ${platform}`, async ({ page }, testInfo) => {
            if (platform === 'mobile') {
                await page.setViewportSize({ width: 400, height: 800 })
            }
            await withHamburgerMenu(page, async () => {
                await screencap(page, testInfo, { removeEntireMap: false })
                await linkWithExactText(page, 'Home').click()
                await expect(page).toHaveURL(`${target}/`)
            })
        })
    }

    test('change theme setting in sidebar menu', async ({ page }) => {
        await withHamburgerMenu(page, async () => {
            const themeSelect = page.locator('.theme-setting select')
            await themeSelect.selectOption('Dark Mode')
            await expect(themeSelect).toHaveValue('Dark Mode')
        })
    })

    for (const { constant, docSubpage } of [{ constant: 'linearScale', docSubpage: 'scale' }, { constant: 'rampUridis', docSubpage: 'ramp' }] as const) {
        test(`hover editor click link to documentation of constant ${constant}`, async ({ page }, testInfo) => {
            await toggleCustomScript(page)
            await page.locator('span', { hasText: new RegExp(`^${constant}$`) }).first().hover()
            await expect(linkWithExactText(page, constant)).toBeVisible()
            await screencap(page, testInfo, { fullPage: false, removeEntireMap: false })
            const popup = page.waitForEvent('popup')
            await linkWithExactText(page, constant).click()
            const docPage = await popup
            await expect(docPage).toHaveURL(`${target}/uss-documentation.html?doc=${docSubpage}#${constant}`)
            await screencap(docPage, testInfo, { fullPage: false, removeEntireMap: false })
        })
    }

    test('custom node propagation linear scale', async ({ page }) => {
        await checkTextboxesDirect(page, ['center'])
        await replaceInput(page, 'Constant', 'Custom Expression')
        await typeInEditor(page, 0, '2 + 3', { clear: true })
        // switch whole thing to a custom expression
        await replaceInput(page, 'Linear Scale', 'Custom Expression')
        await expectCode(page, 'linearScale(center=2 + 3)\n')
        // switch back to linear scale
        await replaceInput(page, 'Custom Expression', 'Linear Scale')
        await expectCode(page, '2 + 3\n')
    })
})

urbanstatsFixture('mapper default', `${target}/mapper.html?settings=H4sIAAAAAAAAAy2NwQrCMAxAf2Xk1MEuXpUd9Cp6cOw2GHENM7ilpWkVGf67HS6H8HgPkgVGcmNA%2F%2FicWSzsoUl3wchOcCpuNGaACpLwi4JS7m1zzEKHwD7CfoGkmu2QNLr56iyZDjooD50MTiyvhwoTQ6Iymwt600mRx2LE2pIox0%2Fv3%2F3uOVf%2FogNOVE8shKFZ2ZRbCTj7el1tYMu62Tsqzehrcac%2FmfyphO%2F3B5Qv%2BrjbAAAA`, { beforeEach: waitForLoading }, () => {
    test('download file via site screencap button', async ({ page }, testInfo) => {
        await downloadImage(page, testInfo)
    })
})

mapper(test, 'universe navigation', { code: `cMap(
    data=density_pw_1km,
    scale=logScale(),
    ramp=rampUridis,
    basemap=noBasemap()
)` }, async (page, testInfo) => {
    await screencap(page, testInfo, { removeEntireMap: false })
    await downloadImage(page, testInfo)
    const universeSelector = page.locator('.universe-selector')
    // assert the current universe in the mapper settings is Iceland
    await expect(universeSelector).toBeVisible()
    await expect(universeSelector).toHaveAttribute('alt', 'Iceland')
    await expect(getInput(page, 'Iceland')).toBeVisible()
    // Step 1: change universe via universe selector in the mapper settings
    await replaceInput(page, 'Iceland', 'Denmark')
    await waitForLoading(page)
    await screencap(page, testInfo, { removeEntireMap: false })
    await downloadImage(page, testInfo)
    await expect(universeSelector).toHaveAttribute('alt', 'Denmark') // change reflected in universe selector
    await expect(getInput(page, 'Denmark')).toBeVisible() // change reflected in mapper settings
    // Step 2: change universe via header universe selector
    await universeSelector.click()
    await page.locator('div', { hasText: /^Ireland$/ }).first().click()
    await waitForLoading(page)
    await screencap(page, testInfo, { removeEntireMap: false })
    await downloadImage(page, testInfo)
    await expect(universeSelector).toHaveAttribute('alt', 'Ireland') // change reflected in universe selector
    await expect(getInput(page, 'Ireland')).toBeVisible() // change reflected in mapper settings
})

mapper(test, 'add custom elements to vector', { code: 'pMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await toggleCustomScript(page)
    await checkTextboxesDirect(page, ['Insets'])
    await replaceInput(page, 'Iceland', 'Custom Expression', 1)
    await addVectorElementButton(page).click()
})

mapper(test, 'add non-custom elements to vector', { code: 'pMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await toggleCustomScript(page)
    await checkTextboxesDirect(page, ['Insets'])
    await replaceInput(page, 'Iceland', 'Custom Inset', 1)
    await addVectorElementButton(page).click()
})

mapper(test, 'label resize sync', { code: `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampGistRainbow,
    textBoxes=[
        textBox(
            screenBounds={north: 0.75, east: 0.75, south: 0.25, west: 0.25},
            text=rtfDocument([rtfString("some text\\n")]),
            backgroundColor=rgb(1, 0.973, 0.941),
            borderColor=rgb(0.2, 0.2, 0.2),
            borderWidth=1
        )
    ]
)` }, async (page) => {
    await page.setViewportSize({ width: 400, height: 800 })
    await toggleCustomScript(page)
    await page.locator('textarea:not([inert] *)').first().evaluate((textArea) => {
        textArea.style.height = '200px'
    })
    await expect.poll(() => page.evaluate(() => {
        const addElementButton = Array.from(document.querySelectorAll('[data-test-id="test-add-vector-element-button"]:not([inert] *)')).pop()!
        const exportPngButton = Array.from(document.querySelectorAll('button:not([inert] *)')).find(button => button.textContent === 'Export as PNG')!
        return addElementButton.getBoundingClientRect().bottom < exportPngButton.getBoundingClientRect().top
    })).toBe(true)
})

mapper(test, 'preamble checkbox stays checked when preamble is cleared', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    const preamble = checkSelector(page, /^Preamble/)
    await expect(preamble).not.toBeChecked()
    await preamble.click()
    await expect(preamble).toBeChecked()
    // Past undo's chunking, so the undo below doesn't take the click with it
    await page.waitForTimeout(testUndoChunking + 100)

    // Type some preamble code
    await typeInEditor(page, 0, 'myVar = 42', { clear: true })
    await expect(preamble).toBeChecked()

    // Clear the preamble via backspace (ctrl+a backspace in helper)
    await typeInEditor(page, 0, '', { clear: true })
    await expect(preamble).toBeChecked()

    // Undo should not unexpectedly uncheck the preamble
    await page.keyboard.press('Control+z')
    await expect(preamble).toBeChecked()
})
