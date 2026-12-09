import { ClientFunction, Selector } from 'testcafe'

import { nthEditor } from './editor_test_utils'
import { checkSelector, getCodeFromMainField, getErrors, getInput, replaceInput, toggleCustomScript, urlFromCode } from './mapper-utils'
import { checkTextboxesDirect, downloadCSV, saveString, dragHandle, getLocation, mapper, screencap, urbanstatsFixture, waitForLoading } from './test_utils'

mapper(() => test)('custom ramp can be rebuilt after deleting all elements', { code: 'cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (t) => {
    await t.resizeWindow(2200, 1600)
    await waitForLoading()
    await toggleCustomScript(t)
    await replaceInput(t, 'Uridis', 'Custom Ramp')

    const rampVectorEditor = Selector('#auto-ux-editor-ro_ramp_pos_0:not([inert] *)')
    const removeElementButton = rampVectorEditor.find('button[title="Remove element"]')
    while (await removeElementButton.count > 0) {
        const button = removeElementButton.nth((await removeElementButton.count) - 1)
        await t.scrollIntoView(button)
        await t.click(button)
    }
    await t.expect(removeElementButton.count).eql(0)
    await t.wait(250)

    const addElementButton = rampVectorEditor.find('button[data-test-id="test-add-vector-element-button"]')
    await t.expect(addElementButton.exists).ok()
    await t.scrollIntoView(addElementButton)
    await t.click(addElementButton)
    await t.wait(250)
    await t.scrollIntoView(addElementButton)
    await t.click(addElementButton)

    const valueInputs = rampVectorEditor.find('input[placeholder="Enter number"]')
    await t.expect(valueInputs.count).eql(2)
    await t.click(valueInputs.nth(1))
    await t.selectText(valueInputs.nth(1))
    await t.typeText(valueInputs.nth(1), '1')
    await t.pressKey('enter')

    await toggleCustomScript(t)
    const code = await getCodeFromMainField()
    await t.expect(code).contains('constructRamp([')
    await t.expect(code).contains('{value: 0, color: colorBlack}')
    await t.expect(code).contains('{value: 1, color: colorBlack}')
    await t.expect(getErrors()).eql([])
})

mapper(() => test)('custom ramp intermediate deletions keep code valid', { code: 'cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (t) => {
    await t.resizeWindow(2200, 1600)
    await waitForLoading()
    if (await checkSelector(/^Enable custom script/).checked) {
        await toggleCustomScript(t)
    }
    await replaceInput(t, 'Uridis', 'Custom Ramp')

    const rampVectorEditor = Selector('#auto-ux-editor-ro_ramp_pos_0:not([inert] *)')
    const removeElementButton = rampVectorEditor.find('button[title="Remove element"]')
    await t.expect(removeElementButton.count).eql(5)

    for (let i = 0; i < 3; i++) {
        const middleButton = removeElementButton.nth(1)
        await t.scrollIntoView(middleButton)
        await t.click(middleButton)
    }

    await toggleCustomScript(t)
    const code = await getCodeFromMainField()
    await t.expect(code).eql(`cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=constructRamp([
        {value: 0, color: rgb(0.592, 0.353, 0.765)},
        {value: 1, color: rgb(0.722, 0.639, 0.184)}
    ])
)
`)
    await t.expect(getErrors()).eql([])
})

const simpleMapCodeForConvert = `cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, basemap=noBasemap())`
const expectedSimpleTableCode = `table(columns=[column(values=density_pw_1km)])
`

urbanstatsFixture('convert-map-to-table', urlFromCode('County', 'California, USA', simpleMapCodeForConvert))

test('convert-map-to-table', async (t) => {
    await t.wait(1000)
    // Disable custom mode first (mapper starts in custom mode)
    await toggleCustomScript(t)
    // Click the Convert to Table button
    await t.click(Selector('button[data-test-id="convert-to-table"]'))
    await waitForLoading()
    // Should be on the statistic page
    const location = await getLocation()
    await t.expect(location).contains('/statistic.html')
    await t.expect(location).contains('uss=')
    await t.expect(location).contains('article_type=County')
    await t.expect(location).contains('universe=California')
    // make sure autoux is fully expanded
    await t.expect(getInput('PW Density (r=1km)').exists).ok()
    // Toggle custom script to view the code
    await toggleCustomScript(t)
    const code = await nthEditor(0).textContent
    await t.expect(code).eql(expectedSimpleTableCode)
})

// Test that AST structure is preserved with conditions
const mapWithConditionForConvert = `condition (population > 100000)
cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, basemap=noBasemap())`
const expectedTableWithCondition = `condition (population > 100000)
table(columns=[column(values=density_pw_1km)])
`

urbanstatsFixture('convert-map-to-table-preserves-condition', urlFromCode('County', 'California, USA', mapWithConditionForConvert))

test('convert-map-to-table-preserves-condition', async (t) => {
    await t.wait(1000)
    // Disable custom mode first (mapper starts in custom mode)
    await toggleCustomScript(t)
    // Click the Convert to Table button
    await t.click(Selector('button[data-test-id="convert-to-table"]'))
    await waitForLoading()
    // make sure autoux is fully expanded
    await t.expect(getInput('PW Density (r=1km)').exists).ok()
    // Toggle custom script to view the code
    await toggleCustomScript(t)
    const code = await nthEditor(0).textContent
    await t.expect(code).eql(expectedTableWithCondition)
})

// Tests for when Convert to Table button should be hidden
const convertToTableButtonSelector = Selector('button[data-test-id="convert-to-table"]')

urbanstatsFixture('convert-map-to-table-button-hidden - not a map', urlFromCode('County', 'California, USA', 'linearScale()'))

test('convert-map-to-table-button-hidden-for-non-map', async (t) => {
    await t.wait(1000)
    await t.expect(convertToTableButtonSelector.exists).notOk()
})

urbanstatsFixture('convert-map-to-table-button-hidden - cMap without data', urlFromCode('County', 'California, USA', 'cMap(scale=linearScale())'))

test('convert-map-to-table-button-hidden-for-cmap-without-data', async (t) => {
    await t.wait(1000)
    await t.expect(convertToTableButtonSelector.exists).notOk()
})

urbanstatsFixture('convert-map-to-table-button-hidden - identifier', urlFromCode('County', 'California, USA', 'density_pw_1km'))

test('convert-map-to-table-button-hidden-for-identifier', async (t) => {
    await t.wait(1000)
    await t.expect(convertToTableButtonSelector.exists).notOk()
})

mapper(() => test)('convert mapper to table', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, label="Population Density", unit=unitDensity)' }, async (t) => {
    await waitForLoading()
    // Click the "Convert to Table" button
    await t.click(Selector('button[data-test-id="convert-to-table"]'))
    await waitForLoading()
    // make sure autoux is fully expanded
    await t.expect(getInput('PW Density (r=1km)').exists).ok()
    // Toggle custom script to verify the converted code
    await toggleCustomScript(t)
    const code = await getCodeFromMainField()
    const expectedCode = `table(
    columns=[column(values=density_pw_1km, name="Population Density", unit=unitDensity)]
)
`
    await t.expect(code).eql(expectedCode)
})

mapper(() => test)('convert mapper to table with custom', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km + 2, scale=linearScale(), ramp=rampUridis, label="Population Density", unit=unitDensity)' }, async (t) => {
    await waitForLoading()
    // Click the "Convert to Table" button
    await t.click(Selector('button[data-test-id="convert-to-table"]'))
    await waitForLoading()
    // make sure a field with density_pw_1km + 2 exists
    await t.expect(nthEditor(0).textContent).contains('density_pw_1km + 2')
    // Toggle custom script to verify the converted code
    await toggleCustomScript(t)
    const code = await getCodeFromMainField()
    const expectedCode = `table(
    columns=[
        column(
            values=density_pw_1km + 2,
            name="Population Density",
            unit=unitDensity
        )
    ]
)
`
    await t.expect(code).eql(expectedCode)
})

mapper(() => test)('convert mapper to table preserves preamble', { code: 'customNode("let x = 5");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (t) => {
    await waitForLoading()
    await t.click(Selector('button[data-test-id="convert-to-table"]'))
    await waitForLoading()
    // make sure autoux is fully expanded
    await t.expect(getInput('PW Density (r=1km)').exists).ok()
    // Toggle custom script to verify the converted code
    await toggleCustomScript(t)
    const code = await getCodeFromMainField()
    const expectedCode = `let x = 5;
table(columns=[column(values=density_pw_1km)])
`
    await t.expect(code).eql(expectedCode)
})

mapper(() => test)('convert mapper to table and back preserves fields', { code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, label="Test Label", unit=unitDensity)' }, async (t) => {
    await waitForLoading()
    // Convert to table
    await t.click(Selector('button[data-test-id="convert-to-table"]'))
    await waitForLoading()
    // make sure autoux is fully expanded
    await t.expect(getInput('PW Density (r=1km)').exists).ok()
    await t.click(Selector('button[data-test-id="view"]'))
    // Convert back to mapper
    await t.click(Selector('button[data-test-id="convert-to-map"]'))
    await waitForLoading()
    // Verify the mapper code has the label and unit preserved
    await toggleCustomScript(t)
    const code = await getCodeFromMainField()
    const expectedCode = `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    label="Test Label",
    unit=unitDensity
)
`
    await t.expect(code).eql(expectedCode)
})

mapper(() => test)('deprecation warning for deprecated transportation statistic', { code: 'pMap(data=commute_walk_incl_wfh, scale=linearScale(), ramp=rampUridis)' }, async (t) => {
    const warning = 'Deprecated: Use commute_walk (Commute Walk %) instead, which excludes work-from-home from the denominator and is more accurate for comparisons'
    await waitForLoading()
    await t.expect(getErrors()).eql([`${warning} at 1:11-31`])
    await toggleCustomScript(t)
    await waitForLoading()
    await t.expect(getErrors()).eql([warning])
})

mapper(() => test)('deprecation warning for deprecated weather statistic', { code: 'pMap(data=high_temp_fall, scale=linearScale(), ramp=rampUridis)' }, async (t) => {
    const warning = 'Deprecated: Use high_temp_son (Mean high temperature in Sep/Oct/Nov) instead, which uses month-based seasons instead and is valid in the southern hemisphere'
    await toggleCustomScript(t)
    await t.expect(getErrors()).eql([warning])
})

mapper(() => test)('deprecation warning is placed in the editor when a custom script is loaded from a link', { code: 'customNode("pMap(data=high_temp_fall, scale=linearScale(), ramp=rampUridis)")' }, async (t) => {
    const warning = 'Deprecated: Use high_temp_son (Mean high temperature in Sep/Oct/Nov) instead, which uses month-based seasons instead and is valid in the southern hemisphere'
    await waitForLoading()
    await t.expect(getErrors()).eql([`${warning} at 1:11-24`])
})

mapper(() => test)('warning when map label cannot be derived', { code: 'cMap(data=[1], scale=linearScale(), ramp=rampUridis)' }, async (t) => {
    const warning = 'Label could not be derived for map, please pass label="<your label here>" to cMap(...)'
    await waitForLoading()
    await t.expect(getErrors()).eql([warning])
    await toggleCustomScript(t)
    await waitForLoading()
    await t.expect(getErrors()).eql([warning])
})

mapper(() => test)('warning when map unit cannot be derived', { code: 'm = cMap(data=population, scale=linearScale(), ramp=rampUridis, label="Population")\nm' }, async (t) => {
    await waitForLoading()
    await t.expect(getErrors()).eql(['Unit could not be derived for map, please pass unit=<a unit, such as unitNumber> to cMap(...)'])
})

mapper(() => test)('no unit warning when the unit is passed', { code: 'm = cMap(data=population, scale=linearScale(), ramp=rampUridis, label="Population", unit=unitNumber)\nm' }, async (t) => {
    await waitForLoading()
    await t.expect(getErrors()).eql([])
})

mapper(() => test)('autoux reorder insets', { universe: 'USA', code: 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)' }, async (t) => {
    await t.click(checkSelector(/Insets/))
    await t.scrollIntoView(dragHandle(4))
    await t.dragToElement(dragHandle(0), dragHandle(4))
    const insets = ClientFunction(() => Array.from(document.querySelectorAll('[id^="auto-ux-editor-ro_insets_pos_0_el_"]:not([inert] *) input[type="text"]')).map(input => (input as HTMLInputElement).value))
    await t.expect(insets()).eql(['Guam', 'Puerto Rico + USVI', 'Hawaii', 'Alaska', 'Continental USA'])
    await t.dragToElement(dragHandle(3), dragHandle(2))
    await t.expect(insets()).eql(['Guam', 'Puerto Rico + USVI', 'Alaska', 'Hawaii', 'Continental USA'])
})

mapper(() => test)('assignments displayed on error result', { code: 'x=1' }, async (t) => {
    await waitForLoading()
    await t.hover(Selector('span').withText(/^x/))
    await t.wait(1000)
    await t.expect(Selector('pre').withExactText('1').count).eql(1)
})

// CSV Export Test
urbanstatsFixture('mapper-csv-export', urlFromCode('County', 'USA', 'condition(population > 100000); cMap(data=density_pw_1km / population, scale=logScale(), ramp=rampUridis, basemap=noBasemap())'))

test('mapper-csv-export', async (t) => {
    const csvContent = await downloadCSV(t)
    saveString(t, csvContent, 'csv-export-mapper', 'csv', false)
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

urbanstatsFixture(
    'cluster-map-population-filter-steps',
    urlFromCode('County', 'USA', clusterMapPopulationFilterBase),
)

test('cluster-map-population-filter-steps', async (t) => {
    await t.expect(getErrors()).eql([])
    await toggleCustomScript(t) // switch to Auto UX (custom unchecked)
    await checkTextboxesDirect(t, ['Filter?'])
    await replaceInput(t, 'PW Density (r=1km)', 'Population')
    await replaceInput(t, '>', '<')

    const thresholds = [1000000, 100000, 10000, 1000, 100]
    let previous = '0'
    for (const threshold of thresholds) {
        await replaceInput(t, previous, `${threshold}`)
        previous = `${threshold}`
        await t.expect(getErrors()).eql([])
        await screencap(t, { removeEntireMap: false })
    }
})
