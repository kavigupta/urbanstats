import { expect, Locator, Page, TestInfo } from '@playwright/test'

import { urlFromCode } from './mapper_test_shared'
import { checkSelector, downloadCSV, drag, errors, expectCode, expectNoErrors, getInput, mainCode, nthEditor, replaceInput, saveSnapshot, screencap, test, toggleCustomScript, urbanstatsFixture, waitForLoading } from './playwright_utils'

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
        const checkbox = page.locator('div.checkbox-setting:not([inert] *)').getByRole('checkbox', { name, exact: true }).first()
        const wasChecked = await checkbox.isChecked()
        await checkbox.click()
        await expect(checkbox, `Clicking ${name} did not toggle it`).toBeChecked({ checked: !wasChecked })
    }
}

/** Unlike `toHaveText`, this compares whitespace too. */
async function expectMainCode(page: Page, expected: string): Promise<void> {
    await expect.poll(() => mainCode(page).textContent()).toBe(expected)
}

async function expectMainCodeContains(page: Page, expected: string): Promise<void> {
    await expect.poll(() => mainCode(page).textContent()).toContain(expected)
}

function rampVectorEditor(page: Page): Locator {
    return page.locator('#auto-ux-editor-ro_ramp_pos_0:not([inert] *)')
}

function convertToTableButton(page: Page): Locator {
    return page.locator('button[data-test-id="convert-to-table"]')
}

const dragHandle = (page: Page, nth: number): Locator => page.locator('button[aria-roledescription="sortable"]:not([inert] *)').nth(nth)

mapper(test, 'custom ramp can be rebuilt after deleting all elements', { code: 'cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await page.setViewportSize({ width: 2200, height: 1600 })
    await waitForLoading(page)
    await toggleCustomScript(page)
    await replaceInput(page, 'Uridis', 'Custom Ramp')

    const removeElementButton = rampVectorEditor(page).locator('button[title="Remove element"]')
    await expect(removeElementButton.first()).toBeVisible()
    for (let count = await removeElementButton.count(); count > 0; count--) {
        await removeElementButton.nth(count - 1).click()
        await expect(removeElementButton).toHaveCount(count - 1)
    }

    const addElementButton = rampVectorEditor(page).locator('button[data-test-id="test-add-vector-element-button"]')
    const valueInputs = rampVectorEditor(page).locator('input[placeholder="Enter number"]')
    await addElementButton.click()
    await expect(valueInputs).toHaveCount(1)
    await addElementButton.click()
    await expect(valueInputs).toHaveCount(2)
    await valueInputs.nth(1).click()
    await valueInputs.nth(1).fill('1')
    await page.keyboard.press('Enter')

    await toggleCustomScript(page)
    await expectMainCodeContains(page, 'constructRamp([')
    await expectMainCodeContains(page, '{value: 0, color: colorBlack}')
    await expectMainCodeContains(page, '{value: 1, color: colorBlack}')
    await expectNoErrors(page)
})

mapper(test, 'custom ramp intermediate deletions keep code valid', { code: 'cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await page.setViewportSize({ width: 2200, height: 1600 })
    await waitForLoading(page)
    const customScript = checkSelector(page, /^Enable custom script/)
    await expect(customScript).toBeVisible()
    if (await customScript.isChecked()) {
        await toggleCustomScript(page)
    }
    await replaceInput(page, 'Uridis', 'Custom Ramp')

    const removeElementButton = rampVectorEditor(page).locator('button[title="Remove element"]')
    await expect(removeElementButton).toHaveCount(5)

    for (let i = 0; i < 3; i++) {
        await removeElementButton.nth(1).click()
        await expect(removeElementButton).toHaveCount(4 - i)
    }

    await toggleCustomScript(page)
    await expectMainCode(page, `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=constructRamp([
        {value: 0, color: rgb(0.592, 0.353, 0.765)},
        {value: 1, color: rgb(0.722, 0.639, 0.184)}
    ])
)
`)
    await expectNoErrors(page)
})

const simpleMapCodeForConvert = `cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, basemap=noBasemap())`
const expectedSimpleTableCode = `table(columns=[column(values=density_pw_1km)])
`

urbanstatsFixture('convert-map-to-table', urlFromCode('County', 'California, USA', simpleMapCodeForConvert), { beforeEach: waitForLoading }, () => {
    test('convert-map-to-table', async ({ page }) => {
        // The mapper starts in custom mode
        await toggleCustomScript(page)
        await convertToTableButton(page).click()
        await expect(page).toHaveURL(/\/statistic\.html/)
        await waitForLoading(page)
        const location = page.url()
        expect(location).toContain('uss=')
        expect(location).toContain('article_type=County')
        expect(location).toContain('universe=California')
        // make sure autoux is fully expanded
        await expect(getInput(page, 'PW Density (r=1km)')).toBeVisible()
        await toggleCustomScript(page)
        await expectCode(page, expectedSimpleTableCode)
    })
})

// Test that AST structure is preserved with conditions
const mapWithConditionForConvert = `condition (population > 100000)
cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, basemap=noBasemap())`
const expectedTableWithCondition = `condition (population > 100000)
table(columns=[column(values=density_pw_1km)])
`

urbanstatsFixture('convert-map-to-table-preserves-condition', urlFromCode('County', 'California, USA', mapWithConditionForConvert), { beforeEach: waitForLoading }, () => {
    test('convert-map-to-table-preserves-condition', async ({ page }) => {
        // The mapper starts in custom mode
        await toggleCustomScript(page)
        await convertToTableButton(page).click()
        await waitForLoading(page)
        // make sure autoux is fully expanded
        await expect(getInput(page, 'PW Density (r=1km)')).toBeVisible()
        await toggleCustomScript(page)
        await expectCode(page, expectedTableWithCondition)
    })
})

// The mapper has loaded once the custom script checkbox shows, so the button's absence means something
async function expectNoConvertToTableButton(page: Page): Promise<void> {
    await expect(checkSelector(page, /^Enable custom script/)).toBeVisible()
    await expect(convertToTableButton(page)).toHaveCount(0)
}

urbanstatsFixture('convert-map-to-table-button-hidden - not a map', urlFromCode('County', 'California, USA', 'linearScale()'), { beforeEach: waitForLoading }, () => {
    test('convert-map-to-table-button-hidden-for-non-map', async ({ page }) => {
        await expectNoConvertToTableButton(page)
    })
})

urbanstatsFixture('convert-map-to-table-button-hidden - cMap without data', urlFromCode('County', 'California, USA', 'cMap(scale=linearScale())'), { beforeEach: waitForLoading }, () => {
    test('convert-map-to-table-button-hidden-for-cmap-without-data', async ({ page }) => {
        await expectNoConvertToTableButton(page)
    })
})

urbanstatsFixture('convert-map-to-table-button-hidden - identifier', urlFromCode('County', 'California, USA', 'density_pw_1km'), { beforeEach: waitForLoading }, () => {
    test('convert-map-to-table-button-hidden-for-identifier', async ({ page }) => {
        await expectNoConvertToTableButton(page)
    })
})

mapper(test, 'convert mapper to table', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, label="Population Density", unit=unitDensity)' }, async (page) => {
    await convertToTableButton(page).click()
    await waitForLoading(page)
    // make sure autoux is fully expanded
    await expect(getInput(page, 'PW Density (r=1km)')).toBeVisible()
    await toggleCustomScript(page)
    await expectMainCode(page, `table(
    columns=[column(values=density_pw_1km, name="Population Density", unit=unitDensity)]
)
`)
})

mapper(test, 'convert mapper to table with custom', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km + 2, scale=linearScale(), ramp=rampUridis, label="Population Density", unit=unitDensity)' }, async (page) => {
    await convertToTableButton(page).click()
    await waitForLoading(page)
    await expect(nthEditor(page, 0)).toContainText('density_pw_1km + 2')
    await toggleCustomScript(page)
    await expectMainCode(page, `table(
    columns=[
        column(
            values=density_pw_1km + 2,
            name="Population Density",
            unit=unitDensity
        )
    ]
)
`)
})

mapper(test, 'convert mapper to table preserves preamble', { code: 'customNode("let x = 5");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await convertToTableButton(page).click()
    await waitForLoading(page)
    // make sure autoux is fully expanded
    await expect(getInput(page, 'PW Density (r=1km)')).toBeVisible()
    await toggleCustomScript(page)
    await expectMainCode(page, `let x = 5;
table(columns=[column(values=density_pw_1km)])
`)
})

mapper(test, 'convert mapper to table and back preserves fields', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, label="Test Label", unit=unitDensity)' }, async (page) => {
    await convertToTableButton(page).click()
    await waitForLoading(page)
    // make sure autoux is fully expanded
    await expect(getInput(page, 'PW Density (r=1km)')).toBeVisible()
    await page.locator('button[data-test-id="view"]').click()
    await page.locator('button[data-test-id="convert-to-map"]').click()
    await waitForLoading(page)
    await toggleCustomScript(page)
    await expectMainCode(page, `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    label="Test Label",
    unit=unitDensity
)
`)
})

mapper(test, 'deprecation warning for deprecated transportation statistic', { code: 'pMap(data=commute_walk_incl_wfh, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    const warning = 'Deprecated: Use commute_walk (Commute Walk %) instead, which excludes work-from-home from the denominator and is more accurate for comparisons'
    await expect(errors(page)).toHaveText([`${warning} at 1:11-31`])
    await toggleCustomScript(page)
    await waitForLoading(page)
    await expect(errors(page)).toHaveText([warning])
})

mapper(test, 'deprecation warning for deprecated weather statistic', { code: 'pMap(data=high_temp_fall, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    const warning = 'Deprecated: Use high_temp_son (Mean high temperature in Sep/Oct/Nov) instead, which uses month-based seasons instead and is valid in the southern hemisphere'
    await toggleCustomScript(page)
    await expect(errors(page)).toHaveText([warning])
})

mapper(test, 'deprecation warning is placed in the editor when a custom script is loaded from a link', { code: 'customNode("pMap(data=high_temp_fall, scale=linearScale(), ramp=rampUridis)")' }, async (page) => {
    const warning = 'Deprecated: Use high_temp_son (Mean high temperature in Sep/Oct/Nov) instead, which uses month-based seasons instead and is valid in the southern hemisphere'
    await expect(errors(page)).toHaveText([`${warning} at 1:11-24`])
})

mapper(test, 'warning when map label cannot be derived', { code: 'cMap(data=[1], scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    const warning = 'Label could not be derived for map, please pass label="<your label here>" to cMap(...)'
    await expect(errors(page)).toHaveText([warning])
    await toggleCustomScript(page)
    await waitForLoading(page)
    await expect(errors(page)).toHaveText([warning])
})

mapper(test, 'autoux reorder insets', { universe: 'USA', code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (page) => {
    await checkSelector(page, /Insets/).click()
    await dragHandle(page, 4).scrollIntoViewIfNeeded()
    await drag(page, dragHandle(page, 0), dragHandle(page, 4))
    const insets = (): Promise<string[]> => page.locator('[id^="auto-ux-editor-ro_insets_pos_0_el_"]:not([inert] *) input[type="text"]').evaluateAll((inputs: HTMLInputElement[]) => inputs.map(input => input.value))
    await expect.poll(insets).toEqual(['Guam', 'Puerto Rico + USVI', 'Hawaii', 'Alaska', 'Continental USA'])
    await drag(page, dragHandle(page, 3), dragHandle(page, 2))
    await expect.poll(insets).toEqual(['Guam', 'Puerto Rico + USVI', 'Alaska', 'Hawaii', 'Continental USA'])
})

mapper(test, 'assignments displayed on error result', { code: 'x=1' }, async (page) => {
    await page.locator('span', { hasText: /^x/ }).first().hover()
    await expect(page.locator('pre', { hasText: /^1$/ })).toHaveCount(1)
})

urbanstatsFixture('mapper-csv-export', urlFromCode('County', 'USA', 'condition(population > 100000); cMap(data=density_pw_1km / population, scale=logScale(), ramp=rampUridis, basemap=noBasemap())'), { beforeEach: waitForLoading }, () => {
    test('mapper-csv-export', async ({ page }, testInfo) => {
        saveSnapshot(testInfo, 'csv-export-mapper.csv', await downloadCSV(page))
    })
})

const clusterMapPopulationFilterBase = `
clusterMap(
    data=commute_transit,
    scale=linearScale(max=0.25),
    ramp=rampUridis,
    maxRadius=60,
    relativeArea=population,
    basemap=noBasemap()
)
`

urbanstatsFixture('cluster-map-population-filter-steps', urlFromCode('County', 'USA', clusterMapPopulationFilterBase), { beforeEach: waitForLoading }, () => {
    test('cluster-map-population-filter-steps', async ({ page }, testInfo) => {
        await expectNoErrors(page)
        await toggleCustomScript(page) // switch to Auto UX (custom unchecked)
        await checkTextboxesDirect(page, ['Filter?'])
        await replaceInput(page, 'PW Density (r=1km)', 'Population')
        await replaceInput(page, '>', '<')

        const thresholds = [1000000, 100000, 10000, 1000, 100]
        let previous = '0'
        for (const threshold of thresholds) {
            await replaceInput(page, previous, `${threshold}`)
            previous = `${threshold}`
            await expectNoErrors(page)
            await screencap(page, testInfo, { removeEntireMap: false })
        }
    })
})
