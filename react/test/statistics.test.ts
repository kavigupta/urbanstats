import { parse } from 'csv-parse/sync'
import { ClientFunction, Selector } from 'testcafe'

import { colorThemes } from '../src/page_template/color-themes'

import { getSelectionAnchor, getSelectionFocus, nthEditor, selectionIsNthEditor, typeInEditor, typeTextWithKeys } from './editor_test_utils'
import { getCodeFromMainField, getErrors, getInput, replaceInput, toggleCustomScript } from './mapper-utils'
import { target, getLocation, screencap, urbanstatsFixture, clickUniverseFlag, saveString, waitForLoading, dataValues, checkTextboxesDirect, downloadCSV, downloadImage, resizeForPlatform, searchField, waitForSelectedSearchResult, goBack, goForward, hamburgerMenu } from './test_utils'

// eslint-disable-next-line no-restricted-syntax -- Reading the title the router set, not setting one.
const documentTitle = ClientFunction(() => document.title)

urbanstatsFixture('statistic page title', `${target}/statistic.html?uss=${encodeURIComponent('customNode(""); condition (true); table(columns=[column(values=density_pw_1km)])')}&article_type=County&start=1&amount=5&universe=California%2C+USA&edit=true`)

test('title follows the table', async (t) => {
    await t.expect(documentTitle()).eql('PW Density (r=1km)')
    // The title is read out of the script, so an edit that never navigates still has to move it.
    await replaceInput(t, 'PW Density (r=1km)', 'Population [National Census]')
    await waitForLoading()
    await t.expect(documentTitle()).eql('Population [National Census]')
})

urbanstatsFixture('statistic.html default page', `${target}/statistic.html`)

test('statistic.html-default-page', async (t) => {
    await t.resizeWindow(1400, 800)
    await waitForLoading()
    const location = await getLocation()
    // Check that it redirected to the default Custom Table page
    await t.expect(location).contains('/statistic.html?')
    await t.expect(location).contains('article_type=Subnational+Region')
    await t.expect(location).contains('uss=')
    await t.expect(location).contains('start=1')
    await t.expect(location).contains('amount=20')
    await t.expect(location).contains('universe=USA')
    await t.expect(location).contains('edit=true')
    await screencap(t)
})

urbanstatsFixture('statistics', `${target}/article.html?longname=Indianapolis+IN+HRR%2C+USA`)

test('statistics-page', async (t) => {
    await t.resizeWindow(1400, 800)
    // click the link labeled "Population"
    await t
        .click(Selector('a').withText(/^Population$/))
    // assert url is https://urbanstats.org/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=21&amount=20
    await t.expect(getLocation())
        .eql(`${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=21&amount=20&universe=USA`)
    await screencap(t)
    const highlights = Object.values(colorThemes).map(({ highlight }) => [1, 3, 5].map(index => parseInt(highlight.slice(index, index + 2), 16)).join(', '))
    const count = Selector('div').withAttribute('style', new RegExp(`background-color: rgb\\((${highlights.join('|')})\\);`))
        .withText(/Indianapolis IN HRR, USA/)
    await t.expect(count.count).gte(1, 'Need highlighting')
    await t
        .click(Selector('a').withText(/^What is Population \[National Census\]\?$/))
    await t.expect(getLocation())
        .eql(`${target}/data-credit.html#explanation_population`)
})

urbanstatsFixture('statistics-navigation', `${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=21&amount=20`)

test('statistics-navigation-left', async (t) => {
    await t
        .click(Selector('button[data-test-id="-1"]'))
    const url = `${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=1&amount=20`
    await t.expect(getLocation())
        .eql(url)
    // going left again is not an option
    await t.expect(Selector('button[data-test-id="-1"][disabled]').exists).ok()
})

test('statistics-navigation-right', async (t) => {
    await t
        .click(Selector('button[data-test-id="1"]'))
    await t.expect(getLocation())
        .eql(`${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=41&amount=20`)
})

const amountSelector = Selector('select[data-test-id="amount-selector"]')

test('statistics-navigation-amount', async (t) => {
    // take the select field that currently says 20 and make it say 50
    await t
        .click(amountSelector)
        .click(Selector('option').withText(/50/))
    await t.expect(getLocation())
        .eql(`${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=1&amount=50`)
    await screencap(t)
    // set to All
    await t
        .click(amountSelector)
        .click(Selector('option').withText(/All/))
    await t.expect(getLocation())
        .eql(`${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=1&amount=All`)
    await screencap(t)
})

test('statistics-navigation-last-page', async (t) => {
    // find input with value 2, then replace it with 15
    const page = Selector('input').withAttribute('value', '2')
    await t
        .click(page)
        .pressKey('ctrl+a')
        .typeText(page, '15')
        .pressKey('enter')

    const url = `${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=281&amount=20`

    await t.expect(getLocation())
        .eql(url)

    await screencap(t)
    // going right again is not available
    await t.expect(Selector('button[data-test-id="1"][disabled]').exists).ok()
})

test('statistics-csv-export', async (t) => {
    const csvContent = await downloadCSV(t)
    saveString(t, csvContent, 'csv-export-population-statistics', 'csv', false)
})

urbanstatsFixture('statistic universe selector test', `${target}/statistic.html?statname=Population&article_type=City&start=3461&amount=20`)

const universeSelector = 'img.universe-selector'

test('statistic-universe-selector-test', async (t) => {
    await t.click(universeSelector)
    await screencap(t)
    await clickUniverseFlag(t, 'Puerto Rico, USA')
    await t.expect(getLocation())
        .eql(`${target}/statistic.html?statname=Population&article_type=City&start=261&amount=20&universe=Puerto+Rico%2C+USA`)
    await screencap(t)
})

test('universe search field', async (t) => {
    await t.click(universeSelector).typeText('[data-test-id=universe-search]', 'new')
    await screencap(t)
    await t.click(Selector('div').withExactText('New Mexico, USA'))
    await t.expect(getLocation()).eql(`${target}/statistic.html?statname=Population&article_type=City&start=501&amount=20&universe=New+Mexico%2C+USA`)
})

test('universe keyboard navigation', async (t) => {
    // no click on the search field: opening the dropdown should focus it
    await t.click(universeSelector).pressKey('n e w')
    await t.expect(Selector('img.universe-selector-option').count).eql(4)
    await t.pressKey('down down down up enter')
    await t.expect(getLocation()).eql(`${target}/statistic.html?statname=Population&article_type=City&start=501&amount=20&universe=New+Mexico%2C+USA`)
})

urbanstatsFixture('statistic with a legacy name', `${target}/statistic.html?statname=Population+%5BStatCan%5D&article_type=Subnational+Region&start=1&amount=20&universe=Canada`)

test('statistic-legacy-name', async (t) => {
    await waitForLoading()
    await t.expect(getLocation())
        .eql(`${target}/statistic.html?statname=Population&article_type=Subnational+Region&start=1&amount=20&universe=Canada`)
    await t.expect(Selector('div').withExactText('Ontario, Canada').exists).ok()
})

urbanstatsFixture('statistic universe availability test', `${target}/statistic.html?statname=Commute+Car+__PCT__&article_type=Subnational+Region&start=21&amount=20&universe=USA`)

test('statistic-universe availability test', async (t) => {
    await t
        .click(Selector('img').withAttribute('class', 'universe-selector'))
    const options = Selector('img').withAttribute('class', 'universe-selector-option')
    await t.expect(options.count).eql(70)
    // take the first 10 options and get the flag
    const firstTen: (string | null)[] = []
    for (let i = 0; i < 10; i++) {
        firstTen.push(await options.nth(i).getAttribute('src'))
    }
    await t.expect(firstTen).eql([
        'world',
        'North America',
        'Oceania',
        'Canada',
        'USA',
        'Alabama, USA',
        'Alaska, USA',
        'Arizona, USA',
        'Arkansas, USA',
        'California, USA',
    ].map(universe => `/icons/flags/${encodeURIComponent(universe)}.png`))
})

urbanstatsFixture('statistic ascending descending', `${target}/statistic.html?statname=Population&article_type=Subnational+Region&start=1&amount=10`)

// get elements on page

async function getElements(): Promise<string[]> {
    const elements = Selector('div').withText(/, (USA|Canada|Australia)$/)
    const texts: string[] = []
    for (let i = 0; i < (await elements.count); i++) {
        texts.push(await elements.nth(i).innerText)
    }
    return texts
}

test('statistic-ascending-descending-check-descending', async (t) => {
    await waitForLoading()
    // ensure the div with California and ensure 1 is in the div
    await t.expect(await getElements()).eql([
        'California, USA',
        'Texas, USA',
        'Florida, USA',
        'New York, USA',
        'Ontario, Canada',
        'Pennsylvania, USA',
        'Illinois, USA',
        'Ohio, USA',
        'Georgia, USA',
        'North Carolina, USA',
    ])
})

test('statistic-ascending-descending-check-click', async (t) => {
    // click the button
    // check that button "testing-order-swap" has downwards arrow image
    await t.expect(Selector('.testing-order-swap').getAttribute('src')).eql('/sort-down.png')
    await t.click(Selector('.testing-order-swap'))
    // ensure the button is now up arrow
    await t.expect(Selector('.testing-order-swap').getAttribute('src')).eql('/sort-up.png')
    await waitForLoading()
    // check the url
    await t.expect(getLocation())
        .eql(`${target}/statistic.html?statname=Population&article_type=Subnational+Region&start=1&amount=10&order=ascending`)

    await t.expect(await getElements()).eql([
        'Nunavut, Canada',
        'Yukon, Canada',
        'Northwest Territories, Canada',
        'Prince Edward Island, Canada',
        'Northern Territory, Australia',
        'Australian Capital Territory, Australia',
        'Newfoundland and Labrador, Canada',
        'Tasmania, Australia',
        'Wyoming, USA',
        'Vermont, USA',
    ])
    // click the button again
    await t.click(Selector('.testing-order-swap'))
    // check the url again
    await t.expect(getLocation())
        .eql(`${target}/statistic.html?statname=Population&article_type=Subnational+Region&start=1&amount=10`)
    await t.expect(Selector('.testing-order-swap').exists).ok()
})

urbanstatsFixture('statistic ascending', `${target}/statistic.html?statname=Households+With+no+Vehicle+%25&article_type=Subnational+Region&start=21&amount=20&order=ascending&universe=USA`)

test('statistic-ascending-page', async (t) => {
    // We should see the state with the least vehicles, which is DC
    await t.expect(Selector('div').withExactText('1').exists).ok()
    await t.expect(Selector('div').withExactText('District of Columbia, USA').exists).ok()
})

urbanstatsFixture('stats page without enough geos to fill', `${target}/statistic.html?statname=Population&article_type=County&start=1&amount=20&universe=Arizona%2C+USA`)

test('displays without error', async (t) => {
    await screencap(t)
})

urbanstatsFixture('40 Mass state senate districts', `${target}/statistic.html?statname=Population&article_type=State+Senate+District&start=1&amount=20&universe=Massachusetts%2C+USA`)

test('shows correct number of rows when count is multiple of amount', async (t) => {
    await t.expect(Selector('div').withExactText('20').exists).ok()
    await t.expect(Selector('div').withExactText('21').exists).notOk()
})

function createUSSStatisticsPage(uss: string, start = 1, amount = 20, universe = 'California, USA', articleType = 'County'): string {
    return `${target}/statistic.html?uss=${encodeURIComponent(uss)}&article_type=${encodeURIComponent(articleType)}&start=${start}&amount=${amount}&universe=${encodeURIComponent(universe)}`
}

const basicPage = `table(
    columns=[
        column(
            values=(density_pw_1km / density_pw_2km),
            name="Density Ratio",
            unit=unitNumber
        )
    ]
)`

function extractComponents(url: string, exclude: string[]): Record<string, string> {
    const params = new URL(url).searchParams
    const result: Record<string, string> = {}
    params.forEach((value, key) => {
        if (exclude.includes(key)) return
        result[key] = value
    })
    return result
}

urbanstatsFixture('Basic USS statistics page with named column', createUSSStatisticsPage(basicPage))

test('USS statistics page displays correctly', async (t) => {
    await t.expect(Selector('div').withExactText('Density Ratio').exists).ok()
    await screencap(t)
})

test('navigation on USS statistics page works', async (t) => {
    const first = 'Sierra County, California, USA'
    const twentyFirst = 'San Luis Obispo County, California, USA'
    const last = 'Santa Clara County, California, USA'
    await t.expect(Selector('div').withExactText(first).exists).ok()
    await t.expect(Selector('div').withExactText(twentyFirst).exists).notOk()
    await t.expect(Selector('div').withExactText(last).exists).notOk()
    // second page (21-58)
    await t.click(Selector('button[data-test-id="1"]'))
    await waitForLoading()
    await t.expect(extractComponents(await getLocation(), ['uss'])).eql({
        article_type: 'County',
        start: '21',
        amount: '20',
        universe: 'California, USA',
    })
    await t.expect(Selector('div').withExactText(first).exists).notOk()
    await t.expect(Selector('div').withExactText(twentyFirst).exists).ok()
    await t.expect(Selector('div').withExactText(last).exists).ok()
    // swap order to ascending (58-39)
    await t.click(Selector('.testing-order-swap'))
    await waitForLoading()
    await t.expect(extractComponents(await getLocation(), ['uss'])).eql({
        article_type: 'County',
        start: '1',
        amount: '20',
        universe: 'California, USA',
        order: 'ascending',
    })
    await t.expect(Selector('div').withExactText(first).exists).notOk()
    await t.expect(Selector('div').withExactText(twentyFirst).exists).notOk()
    await t.expect(Selector('div').withExactText(last).exists).ok()
    // swap universe to Texas
    await t.click(Selector(universeSelector))
    await t.click(Selector('div').withExactText('Texas, USA'))
    await waitForLoading()
    await t.expect(extractComponents(await getLocation(), ['uss'])).eql({
        article_type: 'County',
        start: '1',
        amount: '20',
        universe: 'Texas, USA',
        order: 'ascending',
    })
    await t.expect(Selector('div').withText(/, California, USA/).exists).notOk()
    await t.expect(Selector('div').withExactText('Fort Bend County, Texas, USA').exists).ok()
    // switch to edit mode
    await t.click(Selector('button[data-test-id="edit"]'))
    await waitForLoading()
    // switch back to California via universe selector
    await t.click(Selector(universeSelector))
    await t.click(Selector('div').withExactText('California, USA'))
    await waitForLoading()
    // check that we are still in edit mode
    await t.expect(Selector('button[data-test-id="view"]').exists).ok()
})

test('universe/geography have no overlap', async (t) => {
    // change universe to Europe (no US counties should appear)
    await t.click(Selector(universeSelector))
    await t.click(Selector('div').withExactText('Europe'))
    await waitForLoading()
    await t.expect(Selector('div').withText(/, USA/).exists).notOk()
    await t.expect(await getErrors()).eql([`There are no Counties in Europe. Either adjust your universe or geography kind.`])
})

urbanstatsFixture('edit starting from a statname page', `${target}/statistic.html?statname=Population&article_type=County&start=1&amount=5&universe=California%2C+USA`)

// a ratio of two densities is of no kind, so it is written to three figures rather than a density's two
const densityRatio = ['3.03', '2.49', '2.28', '2.28', '2.10']
const densityRatioPage2 = ['1.97', '1.96', '1.90', '1.89', '1.81']

test('edit starting from a statname page works', async (t) => {
    await t.click(Selector('button[data-test-id="edit"]'))
    await waitForLoading()
    const populations = [
        '10.0', '3.30', '3.19', '2.42', '2.18',
    ]
    const hispanic = ['85.16', '65.50', '61.83', '61.71', '61.11']
    await t.expect(await dataValues()).eql(populations)
    // should not yet be a uss page
    await t.expect(getLocation()).notContains('uss=')
    await t.expect(await dataValues()).eql(populations)
    // replace Population with White %
    await replaceInput(t, 'Population [National Census]', 'Hispanic %')
    await waitForLoading()
    // should be uss now that we've made a change
    await t.expect(getLocation()).contains('uss=')
    await t.expect(await dataValues()).eql(hispanic)
    // switch to custom expression
    await replaceInput(t, 'Hispanic %', 'Custom Expression')
    await waitForLoading()
    await t.expect(await dataValues()).eql(hispanic)
    await t.expect(nthEditor(0).exists).ok()
    await t.expect(nthEditor(0).textContent).eql('hispanic\n')
    await t.click(nthEditor(0))
    await t.pressKey('ctrl+a backspace')
    await typeTextWithKeys(t, 'density_pw_1km/density_pw_2km')
    await waitForLoading()
    await t.expect(await dataValues()).eql(densityRatio)
    const text = Selector('div').withAttribute('id', 'test-editor-result')
    await t.expect(text.exists).notOk() // no error box
    await screencap(t)
    // set the name
    await checkTextboxesDirect(t, ['Name', 'Unit'])
    await t.click(Selector('textarea:not([inert] *)'))
    await typeTextWithKeys(t, 'Density Ratio')
    await t.expect(text.exists).notOk() // still no error box
    await screencap(t)
    // next page
    await t.click(Selector('button[data-test-id="1"]'))
    await waitForLoading()
    await t.expect(await dataValues()).eql(densityRatioPage2)
    await screencap(t)
    // switch to view mode
    await t.click(Selector('button[data-test-id="view"]'))
    await waitForLoading()
    await t.expect(await dataValues()).eql(densityRatioPage2)
    await screencap(t)
})

urbanstatsFixture('edit mode layout', createUSSStatisticsPage(basicPage, 1, 5))

const splitLeft = Selector('[data-test=split-left]')

test('editing on desktop puts the settings beside the table', async (t) => {
    await t.expect(splitLeft.exists).notOk()
    await t.expect(hamburgerMenu.exists).notOk()

    await t.click(Selector('button[data-test-id="edit"]'))
    await waitForLoading()

    await t.expect(splitLeft.exists).ok()
    await t.expect(hamburgerMenu.exists).ok()
    // the title, the buttons, and the table are all on the table side of the split
    await t.expect(Selector('.headertext').exists).ok()
    await t.expect(splitLeft.find('.headertext').exists).notOk()
    await t.expect(splitLeft.find('button[data-test-id="view"]').exists).notOk()
    await t.expect(splitLeft.find('[data-test-id="statistic-panel-longname-link"]').exists).notOk()
    await screencap(t)

    await t.click(Selector('button[data-test-id="view"]'))
    await waitForLoading()

    await t.expect(splitLeft.exists).notOk()
    await t.expect(hamburgerMenu.exists).notOk()
})

test('editing on mobile stacks the settings above the table', async (t) => {
    await resizeForPlatform(t, 'mobile')
    await t.click(Selector('button[data-test-id="edit"]'))
    await waitForLoading()

    await t.expect(splitLeft.exists).notOk()
    await t.expect(await dataValues()).eql(densityRatio)
    await screencap(t)
})

urbanstatsFixture('statistic page uss navigation tests', `${target}/statistic.html?uss=customNode%28%22%22%29%3B%0Acondition+%28true%29%0Atable%28%0A++++columns%3D%5B%0A++++++++column%28%0A++++++++++++values%3DcustomNode%28%22density_pw_1km+%2F+density_pw_2km%22%29%2C%0A++++++++++++name%3D%22Density+Ratio%22%2C%0A++++++++++++unit%3DunitNumber%0A++++++++%29%0A++++%5D%0A%29&article_type=County&start=6&amount=5&universe=California%2C+USA&edit=true`)

test('uss statistics page regression', async (t) => {
    await screencap(t)
})

test('convert table to custom expression and back', async (t) => {
    const url = await getLocation()
    await replaceInput(t, 'Table', 'Custom Expression')
    await waitForLoading()
    // get code
    await t.expect(nthEditor(0).exists).ok()
    await t.expect(nthEditor(0).textContent).eql(`table(
    columns=[
        column(
            values=density_pw_1km / density_pw_2km,
            name="Density Ratio",
            unit=unitNumber
        )
    ]
)
`)
    await t.expect(await dataValues()).eql(densityRatioPage2)
    await replaceInput(t, 'Custom Expression', 'Table')
    await t.expect(await getLocation()).eql(url)
})

const tableExpression = `table(
    columns=[
        column(
            values=density_pw_1km / density_pw_2km,
            name="Density Ratio",
            unit=unitNumber
        )
    ]
)
`

test('undo redo', async (t) => {
    // Initially in Table mode
    await t.expect(getInput('Table').exists).ok()
    await waitForLoading()
    await t.expect(await dataValues()).eql(densityRatioPage2)

    // Step 1: Switch to Custom Expression mode
    await replaceInput(t, 'Table', 'Custom Expression')
    await t.wait(2000)
    await t.expect(nthEditor(0).textContent).eql(tableExpression)
    await t.expect(await dataValues()).eql(densityRatioPage2)
    await t.expect(getErrors()).eql([])

    // Step 2: Replace the code
    await typeInEditor(t, 0, 'density_pw_1km ', true)
    await waitForLoading()
    await t.wait(2000)
    await t.expect(nthEditor(0).textContent).eql('density_pw_1km \n')
    await t.expect(await dataValues()).eql(densityRatioPage2)
    await t.expect(getErrors()).eql(['Custom expression expected to return type table, but got [number] at 1:1-0'])

    // Undo step 2: code reverts to table expression
    await t.pressKey('ctrl+z')
    await t.expect(nthEditor(0).textContent).eql(tableExpression)
    await waitForLoading()
    await t.expect(await dataValues()).eql(densityRatioPage2)
    await t.expect(getErrors()).eql([])

    // Undo step 1: back to Table mode
    await t.pressKey('ctrl+z')
    await t.expect(getInput('Table').exists).ok()
    await waitForLoading()
    await t.expect(await dataValues()).eql(densityRatioPage2)
    await t.expect(getErrors()).eql([])

    // Redo step 1: Custom Expression mode with table expression
    await t.pressKey('ctrl+y')
    await t.expect(nthEditor(0).textContent).eql(tableExpression)
    await waitForLoading()
    await t.expect(await dataValues()).eql(densityRatioPage2)
    await t.expect(getErrors()).eql([])

    // Redo step 2: code restored
    await t.pressKey('ctrl+y')
    await t.expect(nthEditor(0).textContent).eql('density_pw_1km \n')
    await waitForLoading()
    await t.expect(await dataValues()).eql(densityRatioPage2)
    await t.expect(getErrors()).eql(['Custom expression expected to return type table, but got [number] at 1:1-0'])
})

urbanstatsFixture('counties living with parents', `${target}/statistic.html?uss=customNode%28""%29%3B%0Acondition+%28true%29%0Atable%28columns%3D%5Bcolumn%28values%3Dliving_with_parents%29%5D%29&article_type=County&start=21&amount=20&edit=true`)

test('selection is preserved across undo redo', async (t) => {
    await t.click('[data-test-id=test-add-vector-element-button]')
    await replaceInput(t, 'Living With Parents %', 'Custom Expression', 1)
    // move selection an arbitrary location in the custom editor
    await t.click(nthEditor(0))
    await t.pressKey('left left shift+left shift+left shift+left')
    await t.expect(selectionIsNthEditor(0)).ok()
    await t.expect(getSelectionAnchor()).eql(17)
    await t.expect(getSelectionFocus()).eql(14)

    await t.pressKey('ctrl+z')
    await t.expect(selectionIsNthEditor(0)).notOk()

    await t.pressKey('ctrl+y')
    await t.expect(selectionIsNthEditor(0)).ok()
    await t.expect(getSelectionAnchor()).eql(14)
    await t.expect(getSelectionFocus()).eql(17)
})

urbanstatsFixture('undo redo page navigation', createUSSStatisticsPage(basicPage, 1, 10))

test('page navigation and amount changes in edit mode: undoable and do not add to browser history', async (t) => {
    // Start in view mode at page 1, amount=10
    await waitForLoading()
    const initialValues = await dataValues()
    await t.expect(Selector('button[data-test-id="edit"]').exists).ok()

    // In VIEW mode, page navigation uses pushState → goBack/goForward work
    await t.click(Selector('button[data-test-id="1"]'))
    await waitForLoading()
    const page2Values = await dataValues()
    await t.expect(page2Values).notEql(initialValues)

    // Control z should do nothing here
    await t.pressKey('ctrl+z')
    await waitForLoading()
    await t.expect(await dataValues()).eql(page2Values)

    await goBack()
    await waitForLoading()
    await t.expect(await dataValues()).eql(initialValues)
    await t.expect(Selector('button[data-test-id="edit"]').exists).ok() // still in view mode

    await goForward()
    await waitForLoading()
    await t.expect(await dataValues()).eql(page2Values)
    await t.expect(Selector('button[data-test-id="edit"]').exists).ok() // still in view mode

    // Return to page 1 before switching to edit mode
    await goBack()
    await waitForLoading()
    await t.expect(await dataValues()).eql(initialValues)

    // Switch to edit mode — this is a pushState and DOES add to browser history
    await t.click(Selector('button[data-test-id="edit"]'))
    await waitForLoading()
    await t.expect(Selector('button[data-test-id="view"]').exists).ok()
    await t.expect(await dataValues()).eql(initialValues)

    // Navigate to page 2 in edit mode — should be replaceState, not pushState
    await t.click(Selector('button[data-test-id="1"]'))
    await waitForLoading()
    await t.expect(await dataValues()).eql(page2Values)
    await t.wait(2000)

    // Change amount to 20 in edit mode — should also be replaceState
    await t.click(amountSelector).click(Selector('option').withExactText('20'))
    await waitForLoading()
    const amount20Values = await dataValues()
    await t.expect(amount20Values).notEql(page2Values)
    await t.wait(2000)

    // Undo amount change → back to page 2, amount=10
    await t.pressKey('ctrl+z')
    await waitForLoading()
    await t.expect(await dataValues()).eql(page2Values)

    // We should not be able to control z back to view mode
    await t.pressKey('ctrl+z')
    await waitForLoading()
    await t.expect(Selector('button[data-test-id="view"]').exists).ok()

    // goBack() should take us to VIEW mode (the edit click was the only pushState after
    // returning to page 1); the page navigation and amount change were replaceState,
    // so they are not in browser history
    await goBack()
    await waitForLoading()
    await t.expect(await dataValues()).eql(initialValues)
    await t.expect(Selector('button[data-test-id="edit"]').exists).ok() // back in view mode
})

urbanstatsFixture('statistic page uss navigation tests', `${target}/statistic.html?uss=customNode%28%22%22%29%3B%0Acondition+%28true%29%0Atable%28%0A++++columns%3D%5B%0A++++++++column%28%0A++++++++++++values%3DcustomNode%28%22density_pw_1km+%2F+density_pw_2km%22%29%2C%0A++++++++++++name%3D%22Density+Ratio%22%2C%0A++++++++++++unit%3DunitNumber%0A++++++++%29%0A++++%5D%0A%29&article_type=County&start=6&amount=5&universe=California%2C+USA&edit=true`)

test('parse error', async (t) => {
    await typeInEditor(t, 0, '+')
    await waitForLoading()
    await t.expect(await getErrors()).eql(['Parse error: Unexpected end of input at 1:32'])
    await screencap(t)
})

test('type error', async (t) => {
    await typeInEditor(t, 0, '+"a"')
    await waitForLoading()
    await t.expect(await getErrors()).eql(['Invalid types for operator +: number and string at 1:1-35'])
    await screencap(t)
    await t.click(Selector('button[data-test-id="view"]'))
    await waitForLoading()
    await t.expect(await getErrors()).eql(['Invalid types for operator +: number and string'])
    await screencap(t)
})

test('error display on correct field -- first', async (t) => {
    await replaceInput(t, 'Constant', 'Custom Expression')
    await typeInEditor(t, 0, '+')
    await waitForLoading()
    await t.expect(await getErrors()).eql(['Parse error: Unexpected end of input at 1:32'])
    await screencap(t)
})

test('error display on correct field -- second', async (t) => {
    await replaceInput(t, 'Constant', 'Custom Expression')
    await typeInEditor(t, 1, '+')
    await waitForLoading()
    await t.expect(await getErrors()).eql(['Parse error: Unexpected end of input at 1:16'])
    await screencap(t, { scrollPaneTo: Selector('#test-editor-result:not([inert] *)') })
})

test('add filter', async (t) => {
    await checkTextboxesDirect(t, ['Filter?'])
    await replaceInput(t, 'Comparison', 'Custom Expression')
    await typeInEditor(t, 0, 'population>1m', true)
    await waitForLoading()
    await t.expect(await dataValues()).eql(['1.16', '1.14', '1.13', '1.13', '1.13'])
    await screencap(t)
})

test('add filter that kicks you to an earlier page', async (t) => {
    await checkTextboxesDirect(t, ['Filter?'])
    await replaceInput(t, 'Comparison', 'Custom Expression')
    await typeInEditor(t, 0, 'population>6m', true) // only one county matches
    await waitForLoading()
    await t.expect(await getLocation()).contains('start=1')
    await t.expect(await dataValues()).eql(['1.13'])
    await screencap(t)
})

function addCaCounty(county: string[]): string[] {
    return county.map(c => `${c} County, California, USA`)
}

async function getAllLongnames(): Promise<string[]> {
    const elements = Selector('a').withAttribute('data-test-id', 'statistic-panel-longname-link')
    const texts: string[] = []
    for (let i = 0; i < (await elements.count); i++) {
        texts.push(await elements.nth(i).innerText)
    }
    return texts
}

async function setUpSecondColumn(t: TestController): Promise<void> {
    await t.click(Selector('button[data-test-id="test-add-vector-element-button"]:not([inert] *)'))
    // Inyo, Mariposa, Mono, Siskiyou, Trinity
    await waitForLoading()
    await typeInEditor(t, 1, 'density_pw_1km', true)
    await checkTextboxesDirect(t, ['Name', 'Unit'], 1)
    await waitForLoading()
}

test('sorting by columns', async (t) => {
    await setUpSecondColumn(t)
    const secondPageByRatio = addCaCounty(['Inyo', 'Mariposa', 'Mono', 'Siskiyou', 'Plumas'])
    const firstPageByDensity = addCaCounty(['San Francisco', 'Los Angeles', 'Alameda', 'Santa Clara', 'San Mateo'])
    // eslint-disable-next-line no-restricted-syntax -- the county, not the color
    const secondPageByDensity = addCaCounty(['Orange', 'San Diego', 'Monterey', 'Santa Barbara', 'Sacramento'])
    // Alpine, Mariposa, Sierra, Trinity, Modoc
    const firstPageByAscDensity = addCaCounty(['Alpine', 'Mariposa', 'Sierra', 'Trinity', 'Modoc'])
    await t.expect(await getAllLongnames()).eql(secondPageByRatio)
    await screencap(t)
    // click second testing-order-swap to sort by second column
    await t.click(Selector('.testing-order-swap').nth(1))
    await waitForLoading()
    await t.expect(await getAllLongnames()).eql(firstPageByDensity)
    await screencap(t)
    // next page
    await t.click(Selector('button[data-test-id="1"]'))
    await waitForLoading()
    await t.expect(await getAllLongnames()).eql(secondPageByDensity)
    await screencap(t)
    // flip to ascending
    await t.click(Selector('.testing-order-swap').nth(1))
    await waitForLoading()
    await t.expect(await getAllLongnames()).eql(firstPageByAscDensity)
    await screencap(t)
})

test('disable ordinals/percentiles and verify CSV export', async (t) => {
    await setUpSecondColumn(t)

    const csvBefore = await downloadCSV(t)
    const parsedBefore: Record<string, string>[] = parse(csvBefore, {
        columns: true,
        skip_empty_lines: true,
    })

    await checkTextboxesDirect(t, ['Hide Ordinals/Percentiles'])

    await waitForLoading()

    const csvAfter = await downloadCSV(t)
    const parsedAfter: Record<string, string>[] = parse(csvAfter, {
        columns: true,
        skip_empty_lines: true,
    })

    const headersAfter = Object.keys(parsedAfter[0] || {})
    await t.expect(headersAfter.some(h => h.includes('Ord'))).notOk('CSV should not contain Ordinal columns')
    await t.expect(headersAfter.some(h => h.includes('percentile'))).notOk('CSV should not contain Percentile columns')

    await t.expect(parsedBefore.length).eql(parsedAfter.length, 'CSV should have same number of rows')

    const headersBefore = Object.keys(parsedBefore[0] || {})
    const dataHeadersBefore = headersBefore.filter(h => !h.includes('Ord') && !h.includes('percentile'))

    await t.expect(headersAfter).eql(dataHeadersBefore, 'CSV headers should match (excluding ordinal/percentile columns)')

    for (let i = 0; i < parsedBefore.length; i++) {
        const rowBefore = parsedBefore[i]
        const rowAfter = parsedAfter[i]
        await t.expect(rowAfter.Name).eql(rowBefore.Name, `Row ${i} Name should match`)
        for (const header of dataHeadersBefore) {
            await t.expect(rowAfter[header]).eql(rowBefore[header], `Row ${i} column ${header} should match`)
        }
    }
    await screencap(t)
    await downloadImage(t)
})

interface CSVRow {
    name: string
    values: number[]
    percentiles: number[]
    ordinals: number[]
}

async function getParsedCsv(t: TestController): Promise<CSVRow[]> {
    const csvContent = await downloadCSV(t)
    const parsed: Record<string, string>[] = parse(csvContent, {
        columns: true,
        skip_empty_lines: true,
    })
    return parsed.map((row) => {
        const values: number[] = []
        const percentiles: number[] = []
        const ordinals: number[] = []
        for (let i = 0; true; i++) {
            const name = `C${i + 1}`
            if (!row[name]) break
            values.push(parseFloat(row[name].replace(/,/g, '')))
            percentiles.push(parseFloat(row[`${name} percentile`]))
            ordinals.push(parseInt(row[`${name} Ord`], 10))
        }
        return {
            name: row.Name,
            values,
            percentiles,
            ordinals,
        }
    })
}

urbanstatsFixture('render many columns', `${target}/statistic.html?uss=customNode%28%22%22%29%3B%0Acondition+%28true%29%0Atable%28%0A++++columns%3D%5B%0A++++++++column%28values%3Ddensity_pw_1km%2C+name%3D%22C1%22%2C+unit%3DunitDensity%29%2C%0A++++++++column%28values%3Dcommute_transit%2C+name%3D%22C2%22%2C+unit%3DunitPercentage%29%2C%0A++++++++column%28%0A++++++++++++values%3Dtraffic_fatalities_per_capita%2C%0A++++++++++++name%3D%22C3%22%2C%0A++++++++++++unit%3DunitFatalitiesPerCapita%0A++++++++%29%2C%0A++++++++column%28values%3Dbinge_drinking%2C+name%3D%22C4%22%2C+unit%3DunitPercentage%29%2C%0A++++++++column%28values%3Dmedian_household_income_usd%2C+name%3D%22C5%22%2C+unit%3DunitUsd%29%2C%0A++++++++column%28values%3Dindustry_manufacturing%2C+name%3D%22C6%22%2C+unit%3DunitPercentage%29%2C%0A++++++++column%28values%3Dracial_homogeneity_2010%2C+name%3D%22C7%22%2C+unit%3DunitPercentage%29%2C%0A++++++++column%28values%3Duninsured%2C+name%3D%22C8%22%2C+unit%3DunitPercentage%29%0A++++%5D%0A%29&article_type=County&start=1&amount=10&universe=California%2C+USA`)

function inOrder(data: CSVRow[], colIndex: number, ascending: boolean): string[] {
    data.sort((a, b) => {
        if (a.values[colIndex] < b.values[colIndex]) return ascending ? -1 : 1
        if (a.values[colIndex] > b.values[colIndex]) return ascending ? 1 : -1
        return 0
    })
    return data.map(d => d.name)
}

test('render many columns', async (t) => {
    await waitForLoading()
    await screencap(t)
    const parsedCsv = await getParsedCsv(t)
    await t.click(Selector('.testing-order-swap').nth(0))
    for (let col = 0; col < 8; col++) {
        for (const isAscending of [false, true]) {
            await t.click(Selector('.testing-order-swap').nth(col))
            await waitForLoading()
            const names = await getAllLongnames()
            const expectedNames = inOrder(parsedCsv, col, isAscending)
            await t.expect(names).eql(expectedNames.slice(0, 10))
            // next page
            await t.click(Selector('button[data-test-id="1"]'))
            await waitForLoading()
            const namesPage2 = await getAllLongnames()
            await t.expect(namesPage2).eql(expectedNames.slice(10, 20))
        }
    }
    await waitForLoading()
    await screencap(t)
    await downloadImage(t)
})

test('change title', async (t) => {
    await t.click(Selector('button[data-test-id="edit"]'))
    await waitForLoading()
    await checkTextboxesDirect(t, ['Title'])
    const titleArea = Selector('textarea').withAttribute('placeholder', 'Enter string').nth(-1)
    await t.click(titleArea)
    await t.typeText(titleArea, 'Custom Title')
    await waitForLoading()
    await screencap(t)
})

async function addColumn(t: TestController, string: string): Promise<void> {
    await t.click(Selector('input').withAttribute('placeholder', 'Add column...'))
    await t.typeText(Selector('input').withAttribute('placeholder', 'Add column...'), string)
    await t.pressKey('enter')
    await waitForLoading()
}

test('add columns starting from uss page', async (t) => {
    await addColumn(t, 'binge')
    await t.click(Selector('button[data-test-id="edit"]'))
    await waitForLoading()
    await toggleCustomScript(t)
    // check the custom script
    await t.expect(nthEditor(0).textContent).eql(`table(
    columns=[
        column(values=density_pw_1km, name="C1", unit=unitDensity),
        column(values=commute_transit, name="C2", unit=unitPercentage),
        column(
            values=traffic_fatalities_per_capita,
            name="C3",
            unit=unitFatalitiesPerCapita
        ),
        column(values=binge_drinking, name="C4", unit=unitPercentage),
        column(values=median_household_income_usd, name="C5", unit=unitUsd),
        column(values=industry_manufacturing, name="C6", unit=unitPercentage),
        column(values=racial_homogeneity_2010, name="C7", unit=unitPercentage),
        column(values=uninsured, name="C8", unit=unitPercentage),
        column(values=binge_drinking)
    ]
)
`)
})

urbanstatsFixture('start from a statname', `${target}/statistic.html?statname=White+__PCT__&article_type=County&start=1&amount=20&universe=California%2C+USA`)

test('add columns starting from a statname', async (t) => {
    await addColumn(t, 'binge')
    await addColumn(t, 'natura')
    await addColumn(t, 'z %')
    await screencap(t)
    await t.click(Selector('button[data-test-id="edit"]'))
    await waitForLoading()
    await screencap(t)
    await toggleCustomScript(t)
    await t.expect(nthEditor(0).textContent).eql(`table(
    columns=[
        column(values=white),
        column(values=binge_drinking),
        column(values=naturalized_citizen),
        column(values=gen_z)
    ]
)
`)
})

test('column click off', async (t) => {
    await t.click(Selector('input').withAttribute('placeholder', 'Add column...'))
    const searchResult = Selector('.searchbox-dropdown-item').withExactText('Population')
    await t.expect(searchResult.exists).ok()
    // click off
    await t.click(Selector('div').withExactText('Value'))
    await t.expect(searchResult.exists).notOk()
})

test('column click on element', async (t) => {
    await t.click(Selector('input').withAttribute('placeholder', 'Add column...'))
    const searchResult = Selector('.searchbox-dropdown-item').withExactText('Population')
    await t.expect(searchResult.exists).ok()
    await t.click(searchResult)
    await waitForLoading()
    await t.click(Selector('button[data-test-id="edit"]'))
    await waitForLoading()
    await toggleCustomScript(t)
    await t.expect(nthEditor(0).textContent).eql('table(columns=[column(values=white), column(values=population)])\n')
})

const transit = `condition (population > 500k)
table(
    columns=[column(values=commute_transit)],
    title="Transit % among metropolitan clusters over 500k people"
)`

urbanstatsFixture('page with nans', createUSSStatisticsPage(transit, 1, 20, 'USA', 'Metropolitan Cluster'))

test('page with nans', async (t) => {
    await waitForLoading()
    const ordinal = Selector('div').withAttribute('data-test-id', 'statistic-ordinal')
    await t.expect(ordinal.count).eql(20)
    for (let i = 0; i < 20; i++) {
        const text = await ordinal.nth(i).innerText
        await t.expect(text).eql((i + 1).toString())
    }
    await screencap(t)
})

// Tests for Convert to Map button
const simpleTableCode = 'customNode(""); condition(true); table(columns=[column(values=density_pw_1km)])'
const expectedSimpleMapCode = `cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)
`

urbanstatsFixture('convert table to map', createUSSStatisticsPage(simpleTableCode, 1, 20, 'California, USA', 'County'))

test('convert-table-to-map', async (t) => {
    await waitForLoading()
    // Click the Convert to Map button
    await t.click(Selector('button[data-test-id="convert-to-map"]'))
    await waitForLoading()
    // Should be on the mapper page
    const location = await getLocation()
    await t.expect(location).contains('/mapper.html')
    await t.expect(location).contains('settings=')
    // make sure autoux is fully expanded
    await t.expect(getInput('PW Density (r=1km)').exists).ok()
    await toggleCustomScript(t)
    const code = await getCodeFromMainField()
    await t.expect(code).eql(expectedSimpleMapCode)
})

// Test that AST structure is preserved with conditions
const tableWithCondition = `customNode("")
condition (population > 100000)
table(columns=[column(values=density_pw_1km)])`
const expectedMapWithCondition = `condition (population > 100000)
cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)
`

urbanstatsFixture('convert table to map preserves condition', createUSSStatisticsPage(tableWithCondition, 1, 20, 'California, USA', 'County'))

test('convert-table-to-map-preserves-condition', async (t) => {
    await waitForLoading()
    // Click the Convert to Map button
    await t.click(Selector('button[data-test-id="convert-to-map"]'))
    await waitForLoading()
    // make sure autoux is fully expanded
    await t.expect(getInput('PW Density (r=1km)').exists).ok()
    await toggleCustomScript(t)
    const code = await getCodeFromMainField()
    await t.expect(code).eql(expectedMapWithCondition)
})

// Tests for when Convert to Map button should be hidden
const convertToMapButtonSelector = Selector('button[data-test-id="convert-to-map"]')

urbanstatsFixture('convert table to map button hidden - empty columns', createUSSStatisticsPage('table(columns=[])', 1, 20, 'California, USA', 'County'))

test('convert-table-to-map-button-hidden-for-empty-columns', async (t) => {
    await waitForLoading()
    await t.expect(convertToMapButtonSelector.exists).notOk()
})

urbanstatsFixture('convert table to map button hidden - column without values', createUSSStatisticsPage('table(columns=[column()])', 1, 20, 'California, USA', 'County'))

test('convert-table-to-map-button-hidden-for-column-without-values', async (t) => {
    await waitForLoading()
    await t.expect(convertToMapButtonSelector.exists).notOk()
})

urbanstatsFixture('convert table to map button hidden - not a table', createUSSStatisticsPage('density_pw_1km', 1, 20, 'California, USA', 'County'))

test('convert-table-to-map-button-hidden-for-non-table', async (t) => {
    await waitForLoading()
    await t.expect(convertToMapButtonSelector.exists).notOk()
})

const tableWithLabelAndUnit = `customNode("");\ncondition (true)\ntable(\n    columns=[column(values=density_pw_1km, name="Population Density", unit=unitDensity)]\n)`

urbanstatsFixture('convert table to map with label and unit', createUSSStatisticsPage(tableWithLabelAndUnit, 1, 20, 'California, USA', 'County'))

test('convert-table-to-map-with-label-and-unit', async (t) => {
    await waitForLoading()
    // Click the Convert to Map button
    await t.click(Selector('button[data-test-id="convert-to-map"]'))
    await waitForLoading()
    // make sure autoux is fully expanded
    await t.expect(getInput('PW Density (r=1km)').exists).ok()
    // Verify the mapper code has the label and unit transferred
    await toggleCustomScript(t)
    const code = await getCodeFromMainField()
    const expectedCode = `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    label="Population Density",
    unit=unitDensity
)
`
    await t.expect(code).eql(expectedCode)
})

urbanstatsFixture('convert table to map and back preserves fields', createUSSStatisticsPage(tableWithLabelAndUnit, 1, 20, 'California, USA', 'County'))

test('convert-table-to-map-and-back-preserves-fields', async (t) => {
    // switch to edit mode to see the custom script toggle
    await t.click(Selector('button[data-test-id="edit"]'))
    // await toggleCustomScript(t)
    await waitForLoading()
    const url = await getLocation()
    // Convert to mapper
    await t.click(Selector('button[data-test-id="convert-to-map"]'))
    await waitForLoading()
    // Convert back to table
    await t.click(Selector('button[data-test-id="convert-to-table"]'))
    await waitForLoading()
    // Toggle custom script to verify the converted code
    const finalUrl = await getLocation()
    await toggleCustomScript(t)
    const code = await getCodeFromMainField()
    const expectedCode = `table(
    columns=[column(values=density_pw_1km, name="Population Density", unit=unitDensity)]
)
`
    await t.expect(code).eql(expectedCode)
    await t.expect(new URL(finalUrl).searchParams.get('uss')).eql(new URL(url).searchParams.get('uss'))
    await t.expect(finalUrl).eql(url)
})

urbanstatsFixture('states', `${target}/statistic.html?statname=Area&article_type=Subnational+Region&start=21&amount=20&universe=USA`)

test('forward back navigation works', async (t) => {
    async function assertStates(): Promise<void> {
        await t.expect(Selector('.headertext').textContent).eql('States')
        await t.expect(Selector('.subheadertext').textContent).eql('Area')
        await waitForLoading()
        await t.expect(await getElements()).eql([
            'Georgia, USA',
            'Michigan, USA',
            'Florida, USA',
            'Illinois, USA',
            'Iowa, USA',
            'Wisconsin, USA',
            'Arkansas, USA',
            'Alabama, USA',
            'North Carolina, USA',
            'New York, USA',
            'Mississippi, USA',
            'Louisiana, USA',
            'Pennsylvania, USA',
            'Tennessee, USA',
            'Ohio, USA',
            'Virginia, USA',
            'Kentucky, USA',
            'Indiana, USA',
            'Maine, USA',
            'South Carolina, USA',
            'West Virginia, USA',
            'Maryland, USA',
            'Vermont, USA',
            'New Hampshire, USA',
            'Massachusetts, USA',
            'New Jersey, USA',
            'Hawaii, USA',
            'Connecticut, USA',
            'Puerto Rico, USA',
            'Delaware, USA',
            'Rhode Island, USA',
            'Guam, USA',
            'Northern Mariana Islands, USA',
            'US Virgin Islands, USA',
            'American Samoa, USA',
            'District of Columbia, USA',
        ])
        await t.expect(await dataValues()).eql([
            '152 571',
            '150 911',
            '150 866',
            '145 916',
            '145 745',
            '145 337',
            '137 782',
            '133 893',
            '128 544',
            '126 944',
            '123 472',
            '122 007',
            '117 340',
            '109 112',
            '106 858',
            '104 803',
            '104 652',
            '93 724',
            '84 886',
            '80 575',
            '62 756',
            '26 646',
            '24 903',
            '24 038',
            '21 209',
            '20 114',
            '16 728',
            '12 924',
            '8 928',
            '5 207',
            '2 843',
            '559',
            '469',
            '347',
            '202',
            '177',
        ])
    }

    async function assertCounties(): Promise<void> {
        await t.expect(Selector('.headertext').textContent).eql('Counties')
        await t.expect(Selector('.subheadertext').textContent).eql('Population [National Census]')
        await waitForLoading()
        await t.expect(await getElements()).eql([
            'Los Angeles County, California, USA',
            'Cook County, Illinois, USA',
            'Harris County, Texas, USA',
            'Maricopa County, Arizona, USA',
            'San Diego County, California, USA',
            'Orange County, California, USA',
            'Kings County, New York, USA',
            'Miami-Dade County, Florida, USA',
            'Dallas County, Texas, USA',
            'Riverside County, California, USA',
            'Queens County, New York, USA',
            'King County, Washington, USA',
            'Clark County, Nevada, USA',
            'San Bernardino County, California, USA',
            'Tarrant County, Texas, USA',
            'Bexar County, Texas, USA',
            'Broward County, Florida, USA',
            'Santa Clara County, California, USA',
            'Wayne County, Michigan, USA',
            'New York County, New York, USA',
        ])
        await t.expect(await dataValues()).eql([
            '10.0',
            '5.27',
            '4.73',
            '4.42',
            '3.30',
            '3.19',
            '2.74',
            '2.70',
            '2.61',
            '2.42',
            '2.41',
            '2.27',
            '2.27',
            '2.18',
            '2.11',
            '2.01',
            '1.94',
            '1.94',
            '1.79',
            '1.69',
        ])
    }

    await assertStates()

    await t.click(searchField).typeText(searchField, 'county population')
    await waitForSelectedSearchResult(t)
    await t.pressKey('enter')
    await waitForLoading()

    await assertCounties()

    await goBack()
    await waitForLoading()

    await assertStates()

    await goForward()
    await waitForLoading()

    await assertCounties()
})

urbanstatsFixture('filter', `${target}/statistic.html?uss=customNode%28%22%22%29%3B%0Acondition+%28customNode%28%22true%22%29%29%0Atable%28columns%3D%5Bcolumn%28values%3Darea%29%5D%29&article_type=Subnational+Region&start=1&amount=20&universe=USA&edit=true`)

test('type in filter should preserve spaces', async (t) => {
    await checkTextboxesDirect(t, ['Filter?'])
    await replaceInput(t, 'Comparison', 'Custom Expression')
    await typeInEditor(t, 0, 'population > 10m', true)
    await t.expect(nthEditor(0).textContent).eql('population > 10m\n')
})

urbanstatsFixture('population by county 100 count', `${target}/statistic.html?statname=Population&article_type=County&start=1&amount=100&universe=USA`)

test('count selector updates when navigating', async (t) => {
    await t.expect(amountSelector.value).eql('100')
    await t.click(amountSelector).click(Selector('option').withText(/50/))
    await t.expect(amountSelector.value).eql('50')
    await goBack()
    await t.expect(amountSelector.value).eql('100')
})

test('numeric amount preserved when searching to new stat page', async (t) => {
    await t.click(searchField).typeText(searchField, 'county pw density')
    await waitForSelectedSearchResult(t)
    await t.pressKey('enter')
    await waitForLoading()
    await t.expect(getLocation()).contains('amount=100')
    await t.expect(amountSelector.value).eql('100')
    await t.expect((await getAllLongnames()).length).eql(100)
})

test('add column then navigate', async (t) => {
    await addColumn(t, 'density')
    await goBack()
    await waitForLoading()
    await t.expect(Selector('.subheadertext').textContent).eql('Population [National Census]')
    await goForward()
    await waitForLoading()
    await t.expect(Selector('.subheadertext').textContent).eql('Population [National Census], PW Density (r=1km)')
})

urbanstatsFixture('custom node, x = 1', `${target}/statistic.html?uss=customNode%28%22x+%3D+1%5Cn%22%29&article_type=Subnational+Region&start=1&amount=20&universe=USA&edit=true`)

test('assignments displayed on error result', async (t) => {
    await t.hover(Selector('span').withText(/^x/))
    await t.wait(1000)
    await t.expect(Selector('pre').withExactText('1').count).eql(1)
})

const humanReadableTable = `table(
    columns=[
        column(
            values=(density_pw_1km / density_pw_2km),
            name="Density_{ratio}",
            unit=unitNumber
        )
    ],
    title="Density^{2}_{Test}"
)`

urbanstatsFixture('table with subscript/superscript syntax', createUSSStatisticsPage(humanReadableTable))

test('table title and column name render subscript and superscript', async (t) => {
    await waitForLoading()
    const title = Selector('.subheadertext')
    await t.expect(title.child('sup').withExactText('2').exists).ok()
    await t.expect(title.child('sub').withExactText('Test').exists).ok()
    const columnHeader = Selector('[data-test-id="statistic-link"]').withText(/Density/)
    await t.expect(columnHeader.find('sub').withExactText('ratio').exists).ok()
    await screencap(t)
})

urbanstatsFixture('table with warning', `${target}/statistic.html?uss=customNode%28""%29%3B%0Acondition+%28true%29%0Atable%28%0A++++columns%3D%5Bcolumn%28values%3DcustomNode%28"x+%3D+density_pw_1km+%2F+density_pw_2km%5Cnx%5Cn"%29%29%5D%0A%29&article_type=County&start=6&amount=5&universe=California%2C+USA&edit=true`)

test('warning', async (t) => {
    await waitForLoading()
    await t.expect(await getErrors()).eql(['Name could not be derived for column 0, please pass name="<your name here>" to column(...)'])
    await screencap(t, { scrollPaneTo: Selector('#test-editor-result:not([inert] *)') })
    // switch to view mode
    await t.click(Selector('button[data-test-id="view"]'))
    await waitForLoading()
    await t.expect(await getErrors()).eql([])
    await screencap(t)
})

const textColumnTable = `table(
    columns=[
        column(values=geoName, name="Name"),
        column(values=startsWith(geoName, "A"), name="Starts with A"),
        column(values=density_pw_1km, name="Density", unit=unitDensity)
    ]
)`

urbanstatsFixture('table with string and boolean columns', createUSSStatisticsPage(textColumnTable, 1, 3))

test('string and boolean columns render as text', async (t) => {
    await waitForLoading()
    const values = await dataValues()
    const rows = [0, 1, 2].map(row => values.slice(row * 3, row * 3 + 3))
    const names = rows.map(row => row[0])
    // The same collator the table pins, rather than this runner's locale.
    const collator = new Intl.Collator('en')
    await t.expect(names).eql([...names].sort((a, b) => collator.compare(b, a)))
    for (const [name, startsWithA] of rows) {
        await t.expect(startsWithA).eql(name.toLowerCase().startsWith('a') ? '\u2705' : '\u274c')
    }
    await screencap(t)
})
