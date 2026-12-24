import fs from 'fs'
import { gunzipSync } from 'zlib'

import { expect, Page, TestInfo } from '@playwright/test'

import { urlFromCode } from './mapper_test_shared'
import { checkSelector, download, downloadPNG, errors, expectCode, getInput, mainCode, nthEditor, replaceInput, screencap, test, toggleCustomScript, typeInEditor, urbanstatsFixture, waitForLoading } from './playwright_utils'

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

function settingsFromURL(url: string): unknown {
    const encodedSettings = new URL(url).searchParams.get('settings') ?? (() => { throw new Error('no settings') })()
    return JSON.parse(gunzipSync(Buffer.from(encodedSettings, 'base64')).toString())
}

async function expectMainCode(page: Page, code: string): Promise<void> {
    await expect.poll(async () => (await mainCode(page).textContent())?.trim()).toBe(code)
}

// The map keeps the last value that parsed, so the screenshots depend on each prefix of the typed value
async function typeIntoInput(page: Page, original: string, replacement: string): Promise<void> {
    const input = getInput(page, original)
    await input.click()
    await input.selectText()
    await page.keyboard.type(replacement)
    await page.keyboard.press('Enter')
}

async function reload(page: Page): Promise<void> {
    // The settings reach the URL asynchronously, after compression
    await waitForLoading(page)
    await page.reload()
    await waitForLoading(page)
}

// Until the mapper finishes loading, its maps all have the same label, which fails the end-of-test accessibility check
test.afterEach(async ({ page }) => {
    await waitForLoading(page)
})

mapper(test, 'custom ramp', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page, testInfo) => {
    await replaceInput(page, 'Uridis', 'Custom Ramp')
    // eslint-disable-next-line no-restricted-syntax -- Test color
    await page.locator('input[type="color"]:not([inert] *)').first().fill('#ff0000')
    await replaceInput(page, '0.353', '1')
    await screencap(page, testInfo, { locator: page.locator('#auto-ux-editor-ro_ramp'), removeEntireMap: false })
    await replaceInput(page, 'Custom Ramp', 'Custom Expression')
    await expectCode(page, `constructRamp([
    {value: 0, color: rgb(1, 0, 0)},
    {value: 0.25, color: rgb(1, 0.49, 0.765)},
    {value: 0.5, color: rgb(0.027, 0.647, 0.686)},
    {value: 0.75, color: rgb(0.541, 0.765, 0.353)},
    {value: 1, color: rgb(0.722, 0.639, 0.184)}
])\n`)
})

mapper(test, 'able to reload in invalid state', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await replaceInput(page, 'Uridis', 'Custom Ramp')
    await replaceInput(page, '0.353', ' ')
    await reload(page)
    await expect(page.locator('#pageState_kind')).toHaveValue('loaded')
    await expect(page.locator('#pageState_current_descriptor_kind')).toHaveValue('mapper')
})

mapper(test, 'correct errors on initial', { code: 'customNode("");\ncondition (true)\ncMap(data=customNode("\\""), scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await expect(errors(page)).toHaveText(['Unrecognized token: Unterminated string at 1:1']) // Error message has the 1:1 if on an editor
})

mapper(test, 'do not re quote when selecting custom expression again', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await replaceInput(page, 'Uridis', 'Custom Expression')
    await expectCode(page, 'rampUridis\n')
    await replaceInput(page, 'Custom Expression', 'Custom Expression')
    await expectCode(page, 'rampUridis\n')

    // Selecting again did not add a state
    await page.keyboard.press('Control+z')
    await expect(getInput(page, 'Uridis')).toBeVisible()
})

for (const [typedValue, errorCase, inCode, simplifiedValue] of [['0.001', false, '0.001', '0.001'], ['23.000', false, '23', '23'], ['23a', true, 'toNumber("23a")', '23a']] as const) {
    mapper(test, `${typedValue} through custom expression toggle to ${simplifiedValue}`, { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page, testInfo) => {
        const messages = errorCase ? ['Expected a number or a string that can be converted to a number, got 23a'] : []
        await checkSelector(page, /^max/).click()
        await typeIntoInput(page, '0', typedValue)
        await expect(errors(page)).toHaveText(messages)
        if (errorCase) {
            await screencap(page, testInfo, { removeEntireMap: false })
        }
        await toggleCustomScript(page)
        await expect(nthEditor(page, 0)).toContainText(inCode)
        await toggleCustomScript(page)
        if (errorCase) {
            await screencap(page, testInfo, { removeEntireMap: false })
        }
        await expect(errors(page)).toHaveText(messages)
        await expect(getInput(page, simplifiedValue)).toBeVisible()
    })
}

mapper(test, 'selection preserved on reload', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=constructRamp([{value: 0, color: rgb(customNode("\\"abc\\""), 0.353, 0.765)}, {value: 0.25, color: rgb(0.353, 0.49, 0.765)}, {value: 0.5, color: rgb(0.027, 0.647, 0.686)}, {value: 0.75, color: rgb(0.541, 0.765, 0.353)}, {value: 1, color: rgb(0.722, 0.639, 0.184)}]))' }, async (page) => {
    async function checkErrors(): Promise<void> {
        await waitForLoading(page)
        await expect(errors(page)).toHaveText(['Custom expression expected to return type number, but got string at 1:1-0'])
    }
    await checkErrors()
    await toggleCustomScript(page)
    const code = `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=constructRamp([
        {value: 0, color: rgb("abc", 0.353, 0.765)},
        {value: 0.25, color: rgb(0.353, 0.49, 0.765)},
        {value: 0.5, color: rgb(0.027, 0.647, 0.686)},
        {value: 0.75, color: rgb(0.541, 0.765, 0.353)},
        {value: 1, color: rgb(0.722, 0.639, 0.184)}
    ])
)`
    await expectMainCode(page, code)
    await toggleCustomScript(page)
    await reload(page)
    await checkErrors()
    await toggleCustomScript(page)
    await expectMainCode(page, code)
})

mapper(test, 'custom expression preference saved across reload even if expression is compatible with autoux', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await replaceInput(page, 'Uridis', 'Custom Ramp')
    await replaceInput(page, 'Custom Ramp', 'Custom Expression')
    await expectCode(page, `constructRamp([
    {value: 0, color: rgb(0.592, 0.353, 0.765)},
    {value: 0.25, color: rgb(0.353, 0.49, 0.765)},
    {value: 0.5, color: rgb(0.027, 0.647, 0.686)},
    {value: 0.75, color: rgb(0.541, 0.765, 0.353)},
    {value: 1, color: rgb(0.722, 0.639, 0.184)}
])\n`)
    await reload(page)
    await expectCode(page, `constructRamp([
    {value: 0, color: rgb(0.592, 0.353, 0.765)},
    {value: 0.25, color: rgb(0.353, 0.49, 0.765)},
    {value: 0.5, color: rgb(0.027, 0.647, 0.686)},
    {value: 0.75, color: rgb(0.541, 0.765, 0.353)},
    {value: 1, color: rgb(0.722, 0.639, 0.184)}
])\n`)
})

mapper(test, 'common non-optional named arguments saved when switching functions', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await replaceInput(page, 'PW Density (r=1km)', 'Population')
    await replaceInput(page, 'Uridis', 'Hot')
    await replaceInput(page, 'Linear Scale', 'Custom Expression')
    await typeInEditor(page, 0, 'linearScale(min=10000000)', { clear: true })
    await replaceInput(page, 'Choropleth Map', 'Point Map')
    await expect(getInput(page, 'Population')).toBeVisible()
    await expect(getInput(page, 'Hot')).toBeVisible()
    await expectCode(page, 'linearScale(min=10000000)\n')
    await checkSelector(page, /Max Radius/).click()
    await replaceInput(page, 'Point Map', 'Choropleth Map')
    await expect(getInput(page, 'Population')).toBeVisible()
    await expect(getInput(page, 'Hot')).toBeVisible()
    await expectCode(page, 'linearScale(min=10000000)\n')
})

mapper(test, 'ticking an argument with an overridden default fills in that default', { code: 'customNode("");\ncondition (true)\npMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await checkSelector(page, /^Relative Area/).click()
    await expect(getInput(page, 'Population')).toBeVisible()
    await toggleCustomScript(page)
    await expect(mainCode(page)).toContainText('relativeArea=population')
})

mapper(test, 'common optional named arguments saved when switching functions', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await checkSelector(page, /min/).click()
    await checkSelector(page, /center/).click()
    await checkSelector(page, /max/).click()
    await replaceInput(page, 'Linear Scale', 'Logarithmic Scale')
    await expect(getInput(page, '0', 0)).toBeVisible()
    await expect(getInput(page, '0', 1)).toBeVisible()
    await expect(getInput(page, '0', 2)).toBeVisible()
})

mapper(test, 'custom rendering for selector options', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page, testInfo) => {
    const input = getInput(page, 'Uridis')
    await input.click()
    await input.selectText()
    await page.keyboard.type('Custom')
    await page.locator('div', { hasText: /^Autumn$/ }).first().hover()
    await screencap(page, testInfo, { fullPage: false, locator: page.locator('#auto-ux-editor-ro_ramp:not([inert] *)'), removeEntireMap: false })
})

const expectedExportOutput = `meta(kind="mapper", universe="USA", geographyKind="Urban Area")
customNode("regr = regression(y=traffic_fatalities_per_capita, x1=ln(density_pw_1km), x2=commute_car, weight=population);\\ny = (regr.residuals) * 100000");
condition (population > 10000)
pMap(
    data=customNode("y"),
    scale=linearScale(center=0, min=customNode("percentile(y, 1)")),
    ramp=divergingRamp(first=colorBlue, last=colorYellow),
    label="Pedestrian fatalities per 100k (controlled for car commute % and density)",
    unit=unitNumber,
    maxRadius=20,
    relativeArea=population
)`

const userCode = `customNode("regr = regression(y=traffic_fatalities_per_capita, x1=ln(density_pw_1km), x2=commute_car, weight=population);\\ny = (regr.residuals) * 100000");
condition (population > 10000)
pMap(
    data=customNode("y"),
    scale=linearScale(center=0, min=customNode("percentile(y, 1)")),
    ramp=divergingRamp(first=colorBlue, last=colorYellow),
    label="Pedestrian fatalities per 100k (controlled for car commute % and density)",
    unit=unitNumber,
    maxRadius=20,
    relativeArea=population
)`

mapper(test, 'export', { code: userCode, universe: 'USA', geo: 'Urban Area' }, async (page) => {
    const exported = await download(page, page.locator('button', { hasText: /^Export Script$/ }))
    expect(fs.readFileSync(exported, 'utf-8')).toBe(expectedExportOutput)
})

mapper(test, 'import', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    const fileChooser = page.waitForEvent('filechooser')
    await page.locator('button', { hasText: /^Import Script$/ }).click()
    await (await fileChooser).setFiles({ name: 'script.uss', mimeType: 'text/plain', buffer: Buffer.from(expectedExportOutput) })
    await expect.poll(() => settingsFromURL(page.url())).toEqual({
        geographies: [{ universe: 'USA', geographyKind: 'Urban Area' }],
        script: {
            uss: userCode,
        },
    })
})

mapper(test, 'disable basemap', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, basemap=osmBasemap())', universe: 'USA', geo: 'Subnational Region' }, async (page, testInfo) => {
    await replaceInput(page, 'OSM Basemap', 'No Basemap')
    await downloadPNG(page, testInfo)
})

mapper(test, 'disable basemap labels', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, basemap=osmBasemap())', universe: 'USA', geo: 'Subnational Region' }, async (page) => {
    await checkSelector(page, /Disable Basemap Labels/).click()
    await expect(page.locator('#auto-ux-editor-ro_basemap_noLabels input')).toHaveValue('true')
})

mapper(test, 'preamble checkbox syncs with undo/redo operations', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    const preamble = checkSelector(page, /^Preamble/)
    await expect(preamble).not.toBeChecked()
    await preamble.click()
    await expect(preamble).toBeChecked()
    await typeInEditor(page, 0, 'myVar = 42', { clear: true })
    await expect(preamble).toBeChecked()
    // Undoing past the first state does nothing, so reading the checkbox before it updates is harmless
    while (await preamble.isChecked()) {
        await page.keyboard.press('Control+z')
    }
    await expect(preamble).not.toBeChecked()
    await page.keyboard.press('Control+y')
    await expect(preamble).toBeChecked()
    await page.keyboard.press('Control+z')
    await expect(preamble).not.toBeChecked()
})
