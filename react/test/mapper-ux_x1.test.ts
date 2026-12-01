import { ClientFunction, Selector } from 'testcafe'

import { testUndoChunking } from '../src/utils/undo-chunking'

import { nthEditor, typeInEditor } from './editor_test_utils'
import { checkSelector, getInput, replaceInput, toggleCustomScript } from './mapper-utils'
import { checkTextboxesDirect, downloadImage, getLocation, mapper, screencap, target, urbanstatsFixture, useColorblindMode, waitForLoading, withHamburgerMenu } from './test_utils'

urbanstatsFixture('mapper default', `${target}/mapper.html`)

test('showing a popover does not clip in split view', async (t) => {
    await toggleCustomScript(t)
    await t.hover(Selector('span').withText(/^linearScale/))
    await t.wait(1000)
    const doc = Selector('div').withText(/^Creates a linear scale/)
    const editor = Selector('#test-editor-body')
    await t.expect((await doc.boundingClientRect).right).lt((await editor.boundingClientRect).right)
    await screencap(t, { fullPage: false, selector: Selector('[data-test=split-left]'), removeEntireMap: false }) // Fullpage false so we don't hover and close the popover
})

for (const platform of ['desktop', 'mobile']) {
    test(`open sidebar ${platform}`, async (t) => {
        if (platform === 'mobile') {
            await t.resizeWindow(400, 800)
        }
        await withHamburgerMenu(t, async () => {
            await screencap(t, { removeEntireMap: false })
            await t.click(Selector('a').withExactText('Home'))
            await t.expect(getLocation()).eql(`${target}/`)
        })
    })
}

test('change theme setting in sidebar menu', async (t) => {
    await withHamburgerMenu(t, async () => {
        const themeSelect = Selector('.theme-setting').find('select')
        await t.click(themeSelect).click(Selector('option').withExactText('Dark Mode'))
        await t.expect(themeSelect.value).eql('Dark Mode')
    })
    await screencap(t, { removeEntireMap: false })
})

test('change colorblind mode setting in sidebar menu', async (t) => {
    await useColorblindMode(t)
    await screencap(t, { removeEntireMap: false })
})

for (const { constant, docSubpage } of [{ constant: 'linearScale', docSubpage: 'scale' }, { constant: 'rampUridis', docSubpage: 'ramp' }] as const) {
    test(`hover editor click link to documentation of constant ${constant}`, async (t) => {
        await toggleCustomScript(t)
        await t.hover(Selector('span').withExactText(constant))
        await screencap(t, { fullPage: false, removeEntireMap: false })
        await t.click(Selector('a').withExactText(constant))
        await t.expect(getLocation()).eql(`${target}/uss-documentation.html?doc=${docSubpage}#${constant}`)
        await screencap(t, { fullPage: false, removeEntireMap: false })
    })
}

test('custom node propagation linear scale', async (t) => {
    await checkTextboxesDirect(t, ['center'])
    await replaceInput(t, 'Constant', 'Custom Expression')
    await typeInEditor(t, 0, '2 + 3', true)
    // switch whole thing to a custom expression
    await replaceInput(t, 'Linear Scale', 'Custom Expression')
    await t.expect(nthEditor(0).textContent).eql('linearScale(center=2 + 3)\n')
    // switch back to linear scale
    await replaceInput(t, 'Custom Expression', 'Linear Scale')
    await t.expect(nthEditor(0).textContent).eql('2 + 3\n')
})

urbanstatsFixture('mapper default', `${target}/mapper.html?settings=H4sIAAAAAAAAAy2NwQrCMAxAf2Xk1MEuXpUd9Cp6cOw2GHENM7ilpWkVGf67HS6H8HgPkgVGcmNA%2F%2FicWSzsoUl3wchOcCpuNGaACpLwi4JS7m1zzEKHwD7CfoGkmu2QNLr56iyZDjooD50MTiyvhwoTQ6Iymwt600mRx2LE2pIox0%2Fv3%2F3uOVf%2FogNOVE8shKFZ2ZRbCTj7el1tYMu62Tsqzehrcac%2FmfyphO%2F3B5Qv%2BrjbAAAA`)

test('download file via site screencap button', async (t) => {
    await downloadImage(t)
})

mapper(() => test)('universe navigation', { code: `cMap(
    data=density_pw_1km,
    scale=logScale(),
    ramp=rampUridis,
    basemap=noBasemap()
)` }, async (t) => {
    await waitForLoading()
    await screencap(t, { removeEntireMap: false })
    await downloadImage(t)
    const universeSelector = Selector('.universe-selector')
    // assert the current universe in the mapper settings is Iceland
    await t.expect(universeSelector.exists).ok()
    await t.expect(universeSelector.getAttribute('alt')).eql('Iceland')
    await t.expect(getInput('Iceland').exists).ok()
    // Step 1: change universe via universe selector in the mapper settings
    await replaceInput(t, 'Iceland', 'Denmark')
    await waitForLoading()
    await screencap(t, { removeEntireMap: false })
    await downloadImage(t)
    await t.expect(universeSelector.getAttribute('alt')).eql('Denmark') // change reflected in universe selector
    await t.expect(getInput('Denmark').exists).ok() // change reflected in mapper settings
    // Step 2: change universe via header universe selector
    await t.click(universeSelector)
    await t.click(Selector('div').withExactText('Ireland').nth(0))
    await waitForLoading()
    await screencap(t, { removeEntireMap: false })
    await downloadImage(t)
    await t.expect(universeSelector.getAttribute('alt')).eql('Ireland') // change reflected in universe selector
    await t.expect(getInput('Ireland').exists).ok() // change reflected in mapper settings
})

mapper(() => test)('add custom elements to vector', { code: 'pMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (t) => {
    await toggleCustomScript(t)
    await checkTextboxesDirect(t, ['Insets'])
    await replaceInput(t, 'Iceland', 'Custom Expression', 1)
    await t.click(Selector('button[data-test-id="test-add-vector-element-button"]:not([inert] *)'))
})

mapper(() => test)('add non-custom elements to vector', { code: 'pMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (t) => {
    await toggleCustomScript(t)
    await checkTextboxesDirect(t, ['Insets'])
    await replaceInput(t, 'Iceland', 'Custom Inset', 1)
    await t.click(Selector('button[data-test-id="test-add-vector-element-button"]:not([inert] *)'))
})

mapper(() => test)('label resize sync', { code: `cMap(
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
)` }, async (t) => {
    await t.resizeWindow(400, 800)
    await toggleCustomScript(t)
    await t.eval(() => {
        const textArea: HTMLTextAreaElement = document.querySelector('textarea:not([inert] *)')!
        textArea.style.height = '200px'
    })
    await t.expect(ClientFunction(() => {
        const addElementButton = Array.from(document.querySelectorAll('[data-test-id="test-add-vector-element-button"]:not([inert] *)')).pop()!
        const exportPngButton = Array.from(document.querySelectorAll('button:not([inert] *)')).find(button => button.textContent === 'Export as PNG')!
        return addElementButton.getBoundingClientRect().bottom < exportPngButton.getBoundingClientRect().top
    })()).ok()
})

// Tests for Convert to Table button
mapper(() => test)('preamble checkbox stays checked when preamble is cleared', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (t) => {
    const preamble = checkSelector(/^Preamble/)
    await t.expect(preamble.checked).notOk()
    await t.click(preamble)
    await t.expect(preamble.checked).ok()
    // Past undo's chunking, so the undo below doesn't take the click with it
    await t.wait(testUndoChunking + 100)

    // Type some preamble code
    await typeInEditor(t, 0, 'myVar = 42', true)
    await t.expect(preamble.checked).ok()

    // Clear the preamble via backspace (ctrl+a backspace in helper)
    await typeInEditor(t, 0, '', true)
    await t.expect(preamble.checked).ok()

    // Undo should not unexpectedly uncheck the preamble
    await t.pressKey('ctrl+z')
    await t.expect(preamble.checked).ok()
})
