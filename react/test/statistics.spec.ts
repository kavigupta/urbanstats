import { expect, Locator, Page } from '@playwright/test'
import { parse } from 'csv-parse/sync'

import { testUndoChunking } from '../src/utils/undo-chunking'

import { downloadCSV, downloadImage, saveSnapshot, screencap, target, test, urbanstatsFixture, waitForLoading, waitForSelectedSearchResult } from './playwright_utils'

const loaded = { beforeEach: waitForLoading }

function button(page: Page, testId: string): Locator {
    return page.locator(`button[data-test-id="${testId}"]`)
}

function amountSelector(page: Page): Locator {
    return page.locator('select[data-test-id="amount-selector"]')
}

async function selectAmount(page: Page, amount: string): Promise<void> {
    // `selectOption` doesn't focus the select, and its focus ring is in the screenshots
    await amountSelector(page).focus()
    await amountSelector(page).selectOption(amount)
}

function ordinalCells(page: Page): Locator {
    return page.locator('[data-test-id="statistic-ordinal"]')
}

function longnames(page: Page): Locator {
    return page.locator('a[data-test-id="statistic-panel-longname-link"]')
}

function dataValues(page: Page): Locator {
    return page.locator('span[class*=testing-statistic-value]')
}

function splitLeft(page: Page): Locator {
    return page.locator('[data-test=split-left]')
}

async function expectLongnames(page: Page, expected: string[]): Promise<void> {
    await expect.poll(() => longnames(page).allInnerTexts()).toEqual(expected)
}

async function expectDataValues(page: Page, expected: string[]): Promise<void> {
    await expect.poll(() => dataValues(page).allInnerTexts()).toEqual(expected)
}

async function expectURLContains(page: Page, expected: string): Promise<void> {
    await expect.poll(() => page.url()).toContain(expected)
}

async function expectParamsWithoutUSS(page: Page, expected: Record<string, string>): Promise<void> {
    await expect.poll(() => {
        const params = new URL(page.url()).searchParams
        params.delete('uss')
        return Object.fromEntries(params)
    }).toEqual(expected)
}

async function openUniverseSelector(page: Page): Promise<void> {
    await page.locator('img.universe-selector').click()
    await expect(page.locator('img.universe-selector-option').first()).toBeVisible()
}

function universeOption(page: Page, universe: string): Locator {
    return page.getByRole('button', { name: universe, exact: true })
}

async function addColumn(page: Page, query: string): Promise<void> {
    await page.getByPlaceholder('Add column...').fill(query)
    // Focusing the field lists every column, and Enter would add the first of them
    await expect(page.locator('[data-test-id=selected-search-result]')).toContainText(query, { ignoreCase: true })
    await page.keyboard.press('Enter')
    await waitForLoading(page)
}

function errors(page: Page): Locator {
    return page.locator('#test-editor-result:not([inert] *)')
}

function getInput(page: Page, value: string, nth = 0): Locator {
    return page.locator(`input[value="${value}"]:not([inert] *)`).nth(nth)
}

async function replaceInput(page: Page, original: string, replacement: string, nth = 0): Promise<void> {
    const input = getInput(page, original, nth)
    // `fill` alone would leave the mouse where it was, and the options menu highlights the option it opens under
    await input.click()
    await input.fill(replacement)
    // Not `input.press`, since the input no longer has the original value
    await page.keyboard.press('Enter')
}

async function checkTextboxesDirect(page: Page, names: string[], nth = 0): Promise<void> {
    for (const name of names) {
        const checkbox = page.locator('div.checkbox-setting:not([inert] *)').getByRole('checkbox', { name, exact: true }).nth(nth)
        const wasChecked = await checkbox.isChecked()
        await checkbox.click()
        await expect(checkbox, `Clicking ${name} did not toggle it`).toBeChecked({ checked: !wasChecked })
    }
}

async function toggleCustomScript(page: Page): Promise<void> {
    await page.locator('label:not([inert] *)', { hasText: /^Enable custom script/ }).click()
}

async function addVectorElement(page: Page): Promise<void> {
    await page.locator('button[data-test-id="test-add-vector-element-button"]:not([inert] *)').click()
}

function nthEditor(page: Page, n: number): Locator {
    return page.locator('pre[contenteditable="plaintext-only"]:not([inert] *)').nth(n)
}

/** Unlike `toHaveText`, this compares whitespace too. */
async function expectCode(page: Page, expected: string): Promise<void> {
    await expect.poll(() => nthEditor(page, 0).textContent()).toBe(expected)
}

/**
 * The editor learns of a new selection from an event that arrives after the key press or click.
 * Playwright can act before that, and the editor then restores its old selection.
 */
async function waitForSelectionChange(page: Page): Promise<void> {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
    // Goes around the event loop enough times for React to render the new selection
    await waitForLoading(page)
}

async function typeInEditor(page: Page, n: number, text: string, { clear = false } = {}): Promise<void> {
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
async function expectSelection(page: Page, expected: { anchor: number, focus: number }): Promise<void> {
    await expect(nthEditor(page, 0)).toBeFocused()
    await expect.poll(() => page.evaluate(() => {
        const selection = window.getSelection()
        return { anchor: selection?.anchorOffset, focus: selection?.focusOffset }
    })).toEqual(expected)
}

urbanstatsFixture('statistic page title', `${target}/statistic.html?uss=${encodeURIComponent('customNode(""); condition (true); table(columns=[column(values=density_pw_1km)])')}&article_type=County&start=1&amount=5&universe=California%2C+USA&edit=true`, loaded, () => {
    test('title follows the table', async ({ page }) => {
        await expect(page).toHaveTitle('PW Density (r=1km)')
        // The title is read out of the script, so an edit that never navigates still has to move it.
        await replaceInput(page, 'PW Density (r=1km)', 'Population [National Census]')
        await waitForLoading(page)
        await expect(page).toHaveTitle('Population [National Census]')
    })
})

urbanstatsFixture('statistic.html default page', `${target}/statistic.html`, loaded, () => {
    test('statistic.html-default-page', async ({ page }, testInfo) => {
        // Check that it redirected to the default Custom Table page
        await expectURLContains(page, '/statistic.html?')
        await expectURLContains(page, 'article_type=Subnational+Region')
        await expectURLContains(page, 'uss=')
        await expectURLContains(page, 'start=1')
        await expectURLContains(page, 'amount=20')
        await expectURLContains(page, 'universe=USA')
        await expectURLContains(page, 'edit=true')
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('statistics', `${target}/article.html?longname=Indianapolis+IN+HRR%2C+USA`, loaded, () => {
    test('statistics-page', async ({ page }, testInfo) => {
        // click the link labeled "Population"
        await page.locator('a', { hasText: /^Population$/ }).click()
        // assert url is https://urbanstats.org/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=21&amount=20
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=21&amount=20&universe=USA`)
        await screencap(page, testInfo)
        const highlighted = page.locator('div[style*="background-color: rgb(212, 181, 226);"], div[style*="background-color: rgb(59, 29, 73);"]', { hasText: 'Indianapolis IN HRR, USA' })
        await expect(highlighted.first(), 'Need highlighting').toBeVisible()
        // The link has target=_blank
        const newTab = page.waitForEvent('popup')
        await page.getByRole('link', { name: 'What is Population [National Census]?', exact: true }).click()
        await expect(await newTab).toHaveURL(`${target}/data-credit.html#explanation_population`)
    })
})

urbanstatsFixture('statistics-navigation', `${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=21&amount=20`, loaded, () => {
    test('statistics-navigation-left', async ({ page }) => {
        await button(page, '-1').click()
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=1&amount=20`)
        // going left again is not an option
        await expect(button(page, '-1')).toBeDisabled()
    })

    test('statistics-navigation-right', async ({ page }) => {
        await button(page, '1').click()
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=41&amount=20`)
    })

    test('statistics-navigation-amount', async ({ page }, testInfo) => {
        // take the select field that currently says 20 and make it say 50
        await selectAmount(page, '50')
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=1&amount=50`)
        await screencap(page, testInfo)
        // set to All
        await selectAmount(page, 'All')
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=1&amount=All`)
        await screencap(page, testInfo)
    })

    test('statistics-navigation-last-page', async ({ page }, testInfo) => {
        // find input with value 2, then replace it with 15
        await page.locator('input[value="2"]').fill('15')
        await page.keyboard.press('Enter')
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Population&article_type=Hospital+Referral+Region&start=281&amount=20`)
        await screencap(page, testInfo)
        // going right again is not available
        await expect(button(page, '1')).toBeDisabled()
    })

    test('statistics-csv-export', async ({ page }, testInfo) => {
        saveSnapshot(testInfo, 'csv-export-population-statistics.csv', await downloadCSV(page))
    })
})

urbanstatsFixture('statistic universe selector test', `${target}/statistic.html?statname=Population&article_type=City&start=3461&amount=20`, loaded, () => {
    test('statistic-universe-selector-test', async ({ page }, testInfo) => {
        await openUniverseSelector(page)
        await screencap(page, testInfo)
        await universeOption(page, 'Puerto Rico, USA').click()
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Population&article_type=City&start=261&amount=20&universe=Puerto+Rico%2C+USA`)
        await screencap(page, testInfo)
    })

    test('universe search field', async ({ page }, testInfo) => {
        await openUniverseSelector(page)
        await page.locator('[data-test-id=universe-search]').fill('new')
        await screencap(page, testInfo)
        await universeOption(page, 'New Mexico, USA').click()
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Population&article_type=City&start=501&amount=20&universe=New+Mexico%2C+USA`)
    })

    test('universe keyboard navigation', async ({ page }) => {
        // no click on the search field: opening the dropdown should focus it
        await openUniverseSelector(page)
        await expect(page.locator('[data-test-id=universe-search]')).toBeFocused()
        await page.keyboard.type('new')
        await expect(page.locator('img.universe-selector-option')).toHaveCount(4)
        for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'Enter']) {
            await page.keyboard.press(key)
        }
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Population&article_type=City&start=501&amount=20&universe=New+Mexico%2C+USA`)
    })
})

urbanstatsFixture('statistic with a legacy name', `${target}/statistic.html?statname=Population+%5BStatCan%5D&article_type=Subnational+Region&start=1&amount=20&universe=Canada`, loaded, () => {
    test('statistic-legacy-name', async ({ page }) => {
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Population&article_type=Subnational+Region&start=1&amount=20&universe=Canada`)
        await expect(page.getByText('Ontario, Canada', { exact: true })).toBeVisible()
    })
})

urbanstatsFixture('statistic universe availability test', `${target}/statistic.html?statname=Commute+Car+__PCT__&article_type=Subnational+Region&start=21&amount=20&universe=USA`, loaded, () => {
    test('statistic-universe availability test', async ({ page }) => {
        await openUniverseSelector(page)
        const options = page.locator('img.universe-selector-option')
        await expect(options).toHaveCount(70)
        // take the first 10 options and get the flag
        const flags = await options.evaluateAll(images => images.map(image => image.getAttribute('src')))
        expect(flags.slice(0, 10)).toEqual([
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
})

urbanstatsFixture('statistic ascending descending', `${target}/statistic.html?statname=Population&article_type=Subnational+Region&start=1&amount=10`, loaded, () => {
    test('statistic-ascending-descending-check-descending', async ({ page }) => {
        // ensure the div with California and ensure 1 is in the div
        await expectLongnames(page, [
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

    test('statistic-ascending-descending-check-click', async ({ page }) => {
        // click the button
        // check that button "testing-order-swap" has downwards arrow image
        await expect(page.locator('.testing-order-swap')).toHaveAttribute('src', '/sort-down.png')
        await page.locator('.testing-order-swap').click()
        // ensure the button is now up arrow
        await expect(page.locator('.testing-order-swap')).toHaveAttribute('src', '/sort-up.png')
        await waitForLoading(page)
        // check the url
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Population&article_type=Subnational+Region&start=1&amount=10&order=ascending`)

        await expectLongnames(page, [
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
        await page.locator('.testing-order-swap').click()
        // check the url again
        await expect(page).toHaveURL(`${target}/statistic.html?statname=Population&article_type=Subnational+Region&start=1&amount=10`)
        await expect(page.locator('.testing-order-swap')).toBeVisible()
    })
})

urbanstatsFixture('statistic ascending', `${target}/statistic.html?statname=Households+With+no+Vehicle+%25&article_type=Subnational+Region&start=21&amount=20&order=ascending&universe=USA`, loaded, () => {
    test('statistic-ascending-page', async ({ page }) => {
        // We should see the state with the least vehicles, which is DC
        await expect(ordinalCells(page).filter({ hasText: /^1$/ })).toBeVisible()
        await expect(page.getByText('District of Columbia, USA', { exact: true })).toBeVisible()
    })
})

urbanstatsFixture('stats page without enough geos to fill', `${target}/statistic.html?statname=Population&article_type=County&start=1&amount=20&universe=Arizona%2C+USA`, loaded, () => {
    test('displays without error', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('40 Mass state senate districts', `${target}/statistic.html?statname=Population&article_type=State+Senate+District&start=1&amount=20&universe=Massachusetts%2C+USA`, loaded, () => {
    test('shows correct number of rows when count is multiple of amount', async ({ page }) => {
        await expect(ordinalCells(page).filter({ hasText: /^20$/ })).toBeVisible()
        await expect(ordinalCells(page).filter({ hasText: /^21$/ })).toHaveCount(0)
    })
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

urbanstatsFixture('Basic USS statistics page with named column', createUSSStatisticsPage(basicPage), loaded, () => {
    test('USS statistics page displays correctly', async ({ page }, testInfo) => {
        await expect(page.locator('[data-test-id="statistic-link"]', { hasText: /^Density Ratio$/ })).toBeVisible()
        await screencap(page, testInfo)
    })

    test('navigation on USS statistics page works', async ({ page }) => {
        const first = 'Sierra County, California, USA'
        const twentyFirst = 'San Luis Obispo County, California, USA'
        const last = 'Santa Clara County, California, USA'
        await expect(page.getByText(first, { exact: true })).toBeVisible()
        await expect(page.getByText(twentyFirst, { exact: true })).toHaveCount(0)
        await expect(page.getByText(last, { exact: true })).toHaveCount(0)
        // second page (21-58)
        await button(page, '1').click()
        await waitForLoading(page)
        await expectParamsWithoutUSS(page, {
            article_type: 'County',
            start: '21',
            amount: '20',
            universe: 'California, USA',
        })
        await expect(page.getByText(first, { exact: true })).toHaveCount(0)
        await expect(page.getByText(twentyFirst, { exact: true })).toBeVisible()
        await expect(page.getByText(last, { exact: true })).toBeVisible()
        // swap order to ascending (58-39)
        await page.locator('.testing-order-swap').click()
        await waitForLoading(page)
        await expectParamsWithoutUSS(page, {
            article_type: 'County',
            start: '1',
            amount: '20',
            universe: 'California, USA',
            order: 'ascending',
        })
        await expect(page.getByText(first, { exact: true })).toHaveCount(0)
        await expect(page.getByText(twentyFirst, { exact: true })).toHaveCount(0)
        await expect(page.getByText(last, { exact: true })).toBeVisible()
        // swap universe to Texas
        await openUniverseSelector(page)
        await universeOption(page, 'Texas, USA').click()
        await waitForLoading(page)
        await expectParamsWithoutUSS(page, {
            article_type: 'County',
            start: '1',
            amount: '20',
            universe: 'Texas, USA',
            order: 'ascending',
        })
        await expect(page.getByText(', California, USA')).toHaveCount(0)
        await expect(page.getByText('Fort Bend County, Texas, USA', { exact: true })).toBeVisible()
        // switch to edit mode
        await button(page, 'edit').click()
        await waitForLoading(page)
        // switch back to California via universe selector
        await openUniverseSelector(page)
        await universeOption(page, 'California, USA').click()
        await waitForLoading(page)
        // check that we are still in edit mode
        await expect(button(page, 'view')).toBeVisible()
    })

    test('universe/geography have no overlap', async ({ page }) => {
        // change universe to Europe (no US counties should appear)
        await openUniverseSelector(page)
        await universeOption(page, 'Europe').click()
        await waitForLoading(page)
        await expect(errors(page)).toHaveText([`There are no Counties in Europe. Either adjust your universe or geography kind.`])
        await expect(page.getByText(', USA')).toHaveCount(0)
    })
})

// a ratio of two densities is of no kind, so it is written to three figures rather than a density's two
const densityRatio = ['3.03', '2.49', '2.28', '2.28', '2.10']
const densityRatioPage2 = ['1.97', '1.96', '1.90', '1.89', '1.81']

urbanstatsFixture('edit starting from a statname page', `${target}/statistic.html?statname=Population&article_type=County&start=1&amount=5&universe=California%2C+USA`, loaded, () => {
    test('edit starting from a statname page works', async ({ page }, testInfo) => {
        await button(page, 'edit').click()
        await waitForLoading(page)
        const populations = [
            '10.0', '3.30', '3.19', '2.42', '2.18',
        ]
        const hispanic = ['85.16', '65.50', '61.83', '61.71', '61.11']
        await expectDataValues(page, populations)
        // should not yet be a uss page
        await expect(page).not.toHaveURL(/uss=/)
        await expectDataValues(page, populations)
        // replace Population with White %
        await replaceInput(page, 'Population [National Census]', 'Hispanic %')
        await waitForLoading(page)
        // should be uss now that we've made a change
        await expectURLContains(page, 'uss=')
        await expectDataValues(page, hispanic)
        // switch to custom expression
        await replaceInput(page, 'Hispanic %', 'Custom Expression')
        await waitForLoading(page)
        await expectDataValues(page, hispanic)
        await expectCode(page, 'hispanic\n')
        await typeInEditor(page, 0, 'density_pw_1km/density_pw_2km', { clear: true })
        await waitForLoading(page)
        await expectDataValues(page, densityRatio)
        await expect(page.locator('#test-editor-result')).toHaveCount(0) // no error box
        await screencap(page, testInfo)
        // set the name
        await checkTextboxesDirect(page, ['Name', 'Unit'])
        await page.locator('textarea:not([inert] *)').first().fill('Density Ratio')
        await expect(page.locator('#test-editor-result')).toHaveCount(0) // still no error box
        await screencap(page, testInfo)
        // next page
        await button(page, '1').click()
        await waitForLoading(page)
        await expectDataValues(page, densityRatioPage2)
        await screencap(page, testInfo)
        // switch to view mode
        await button(page, 'view').click()
        await waitForLoading(page)
        await expectDataValues(page, densityRatioPage2)
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('edit mode layout', createUSSStatisticsPage(basicPage, 1, 5), loaded, () => {
    test('editing on desktop puts the settings beside the table', async ({ page }, testInfo) => {
        await expect(splitLeft(page)).toHaveCount(0)
        await expect(page.locator('.hamburgermenu')).toHaveCount(0)

        await button(page, 'edit').click()
        await waitForLoading(page)

        await expect(splitLeft(page)).toBeVisible()
        await expect(page.locator('.hamburgermenu')).toBeVisible()
        // the title, the buttons, and the table are all on the table side of the split
        await expect(page.locator('.headertext')).toBeVisible()
        await expect(splitLeft(page).locator('.headertext')).toHaveCount(0)
        await expect(splitLeft(page).locator('button[data-test-id="view"]')).toHaveCount(0)
        await expect(splitLeft(page).locator('[data-test-id="statistic-panel-longname-link"]')).toHaveCount(0)
        await screencap(page, testInfo)

        await button(page, 'view').click()
        await waitForLoading(page)

        await expect(splitLeft(page)).toHaveCount(0)
        await expect(page.locator('.hamburgermenu')).toHaveCount(0)
    })

    test('editing on mobile stacks the settings above the table', async ({ page }, testInfo) => {
        await page.setViewportSize({ width: 400, height: 800 })
        await button(page, 'edit').click()
        await waitForLoading(page)

        await expect(splitLeft(page)).toHaveCount(0)
        await expectDataValues(page, densityRatio)
        await screencap(page, testInfo)
    })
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

urbanstatsFixture('statistic page uss navigation tests', `${target}/statistic.html?uss=customNode%28%22%22%29%3B%0Acondition+%28true%29%0Atable%28%0A++++columns%3D%5B%0A++++++++column%28%0A++++++++++++values%3DcustomNode%28%22density_pw_1km+%2F+density_pw_2km%22%29%2C%0A++++++++++++name%3D%22Density+Ratio%22%2C%0A++++++++++++unit%3DunitNumber%0A++++++++%29%0A++++%5D%0A%29&article_type=County&start=6&amount=5&universe=California%2C+USA&edit=true`, loaded, () => {
    test('uss statistics page regression', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })

    test('convert table to custom expression and back', async ({ page }) => {
        const url = page.url()
        await replaceInput(page, 'Table', 'Custom Expression')
        await waitForLoading(page)
        // get code
        await expectCode(page, `table(
    columns=[
        column(
            values=density_pw_1km / density_pw_2km,
            name="Density Ratio",
            unit=unitNumber
        )
    ]
)
`)
        await expectDataValues(page, densityRatioPage2)
        await replaceInput(page, 'Custom Expression', 'Table')
        await expect(getInput(page, 'Table')).toBeVisible()
        await expect(page).toHaveURL(url)
    })

    test('undo redo', async ({ page }) => {
        // Initially in Table mode
        await expect(getInput(page, 'Table')).toBeVisible()
        await waitForLoading(page)
        await expectDataValues(page, densityRatioPage2)

        // Step 1: Switch to Custom Expression mode
        await replaceInput(page, 'Table', 'Custom Expression')
        await page.waitForTimeout(testUndoChunking)
        await expectCode(page, tableExpression)
        await expectDataValues(page, densityRatioPage2)
        await expect(errors(page)).toHaveCount(0)

        // Step 2: Replace the code
        await typeInEditor(page, 0, 'density_pw_1km ', { clear: true })
        await waitForLoading(page)
        await page.waitForTimeout(testUndoChunking)
        await expectCode(page, 'density_pw_1km \n')
        await expectDataValues(page, densityRatioPage2)
        await expect(errors(page)).toHaveText(['Custom expression expected to return type table, but got [number] at 1:1-0'])

        // Undo step 2: code reverts to table expression
        await page.keyboard.press('Control+z')
        await expectCode(page, tableExpression)
        await waitForLoading(page)
        await expectDataValues(page, densityRatioPage2)
        await expect(errors(page)).toHaveCount(0)

        // Undo step 1: back to Table mode
        await page.keyboard.press('Control+z')
        await expect(getInput(page, 'Table')).toBeVisible()
        await waitForLoading(page)
        await expectDataValues(page, densityRatioPage2)
        await expect(errors(page)).toHaveCount(0)

        // Redo step 1: Custom Expression mode with table expression
        await page.keyboard.press('Control+y')
        await expectCode(page, tableExpression)
        await waitForLoading(page)
        await expectDataValues(page, densityRatioPage2)
        await expect(errors(page)).toHaveCount(0)

        // Redo step 2: code restored
        await page.keyboard.press('Control+y')
        await expectCode(page, 'density_pw_1km \n')
        await waitForLoading(page)
        await expectDataValues(page, densityRatioPage2)
        await expect(errors(page)).toHaveText(['Custom expression expected to return type table, but got [number] at 1:1-0'])
    })
})

urbanstatsFixture('counties living with parents', `${target}/statistic.html?uss=customNode%28""%29%3B%0Acondition+%28true%29%0Atable%28columns%3D%5Bcolumn%28values%3Dliving_with_parents%29%5D%29&article_type=County&start=21&amount=20&edit=true`, loaded, () => {
    test('selection is preserved across undo redo', async ({ page }) => {
        await addVectorElement(page)
        await replaceInput(page, 'Living With Parents %', 'Custom Expression', 1)
        // move selection an arbitrary location in the custom editor
        await nthEditor(page, 0).click()
        await waitForSelectionChange(page)
        for (const key of ['ArrowLeft', 'ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft', 'Shift+ArrowLeft']) {
            await page.keyboard.press(key)
            await waitForSelectionChange(page)
        }
        await expectSelection(page, { anchor: 17, focus: 14 })

        await page.keyboard.press('Control+z')
        await expect(nthEditor(page, 0)).toHaveCount(0)

        await page.keyboard.press('Control+y')
        await expectSelection(page, { anchor: 14, focus: 17 })
    })
})

urbanstatsFixture('undo redo page navigation', createUSSStatisticsPage(basicPage, 1, 10), loaded, () => {
    test('page navigation and amount changes in edit mode: undoable and do not add to browser history', async ({ page }) => {
        // Start in view mode at page 1, amount=10
        await waitForLoading(page)
        await expect(dataValues(page)).toHaveCount(10)
        const initialValues = await dataValues(page).allInnerTexts()
        await expect(button(page, 'edit')).toBeVisible()

        // In VIEW mode, page navigation uses pushState → goBack/goForward work
        await button(page, '1').click()
        await waitForLoading(page)
        await expect.poll(() => dataValues(page).allInnerTexts()).not.toEqual(initialValues)
        const page2Values = await dataValues(page).allInnerTexts()

        // Control z should do nothing here
        await page.keyboard.press('Control+z')
        await waitForLoading(page)
        await expectDataValues(page, page2Values)

        await page.goBack()
        await waitForLoading(page)
        await expectDataValues(page, initialValues)
        await expect(button(page, 'edit')).toBeVisible() // still in view mode

        await page.goForward()
        await waitForLoading(page)
        await expectDataValues(page, page2Values)
        await expect(button(page, 'edit')).toBeVisible() // still in view mode

        // Return to page 1 before switching to edit mode
        await page.goBack()
        await waitForLoading(page)
        await expectDataValues(page, initialValues)

        // Switch to edit mode — this is a pushState and DOES add to browser history
        await button(page, 'edit').click()
        await waitForLoading(page)
        await expect(button(page, 'view')).toBeVisible()
        await expectDataValues(page, initialValues)

        // Navigate to page 2 in edit mode — should be replaceState, not pushState
        await button(page, '1').click()
        await waitForLoading(page)
        await expectDataValues(page, page2Values)
        await page.waitForTimeout(testUndoChunking)

        // Change amount to 20 in edit mode — should also be replaceState
        await selectAmount(page, '20')
        await waitForLoading(page)
        await expect(dataValues(page)).toHaveCount(20)
        await page.waitForTimeout(testUndoChunking)

        // Undo amount change → back to page 2, amount=10
        await page.keyboard.press('Control+z')
        await waitForLoading(page)
        await expectDataValues(page, page2Values)

        // We should not be able to control z back to view mode
        await page.keyboard.press('Control+z')
        await waitForLoading(page)
        await expect(button(page, 'view')).toBeVisible()

        // goBack() should take us to VIEW mode (the edit click was the only pushState after
        // returning to page 1); the page navigation and amount change were replaceState,
        // so they are not in browser history
        await page.goBack()
        await waitForLoading(page)
        await expectDataValues(page, initialValues)
        await expect(button(page, 'edit')).toBeVisible() // back in view mode
    })
})

urbanstatsFixture('statistic page uss navigation tests', `${target}/statistic.html?uss=customNode%28%22%22%29%3B%0Acondition+%28true%29%0Atable%28%0A++++columns%3D%5B%0A++++++++column%28%0A++++++++++++values%3DcustomNode%28%22density_pw_1km+%2F+density_pw_2km%22%29%2C%0A++++++++++++name%3D%22Density+Ratio%22%2C%0A++++++++++++unit%3DunitNumber%0A++++++++%29%0A++++%5D%0A%29&article_type=County&start=6&amount=5&universe=California%2C+USA&edit=true`, loaded, () => {
    test('parse error', async ({ page }, testInfo) => {
        await typeInEditor(page, 0, '+')
        await waitForLoading(page)
        await expect(errors(page)).toHaveText(['Parse error: Unexpected end of input at 1:32'])
        await screencap(page, testInfo)
    })

    test('type error', async ({ page }, testInfo) => {
        await typeInEditor(page, 0, '+"a"')
        await waitForLoading(page)
        await expect(errors(page)).toHaveText(['Invalid types for operator +: number and string at 1:1-35'])
        await screencap(page, testInfo)
        await button(page, 'view').click()
        await waitForLoading(page)
        await expect(errors(page)).toHaveText(['Invalid types for operator +: number and string'])
        await screencap(page, testInfo)
    })

    test('error display on correct field -- first', async ({ page }, testInfo) => {
        await replaceInput(page, 'Constant', 'Custom Expression')
        await typeInEditor(page, 0, '+')
        await waitForLoading(page)
        await expect(errors(page)).toHaveText(['Parse error: Unexpected end of input at 1:32'])
        await screencap(page, testInfo)
    })

    test('error display on correct field -- second', async ({ page }, testInfo) => {
        await replaceInput(page, 'Constant', 'Custom Expression')
        await typeInEditor(page, 1, '+')
        await waitForLoading(page)
        await expect(errors(page)).toHaveText(['Parse error: Unexpected end of input at 1:16'])
        await screencap(page, testInfo, { scrollPaneTo: errors(page) })
    })

    test('add filter', async ({ page }, testInfo) => {
        await checkTextboxesDirect(page, ['Filter?'])
        await replaceInput(page, 'Comparison', 'Custom Expression')
        await typeInEditor(page, 0, 'population>1m', { clear: true })
        await waitForLoading(page)
        await expectDataValues(page, ['1.16', '1.14', '1.13', '1.13', '1.13'])
        await screencap(page, testInfo)
    })

    test('add filter that kicks you to an earlier page', async ({ page }, testInfo) => {
        await checkTextboxesDirect(page, ['Filter?'])
        await replaceInput(page, 'Comparison', 'Custom Expression')
        await typeInEditor(page, 0, 'population>6m', { clear: true }) // only one county matches
        await waitForLoading(page)
        await expect(page).toHaveURL(/[?&]start=1&/)
        await expectDataValues(page, ['1.13'])
        await screencap(page, testInfo)
    })

    test('sorting by columns', async ({ page }, testInfo) => {
        await setUpSecondColumn(page)
        const secondPageByRatio = addCaCounty(['Inyo', 'Mariposa', 'Mono', 'Siskiyou', 'Plumas'])
        const firstPageByDensity = addCaCounty(['San Francisco', 'Los Angeles', 'Alameda', 'Santa Clara', 'San Mateo'])
        // eslint-disable-next-line no-restricted-syntax -- the county, not the color
        const secondPageByDensity = addCaCounty(['Orange', 'San Diego', 'Monterey', 'Santa Barbara', 'Sacramento'])
        // Alpine, Mariposa, Sierra, Trinity, Modoc
        const firstPageByAscDensity = addCaCounty(['Alpine', 'Mariposa', 'Sierra', 'Trinity', 'Modoc'])
        await expectLongnames(page, secondPageByRatio)
        await screencap(page, testInfo)
        // click second testing-order-swap to sort by second column
        await page.locator('.testing-order-swap').nth(1).click()
        await waitForLoading(page)
        await expectLongnames(page, firstPageByDensity)
        await screencap(page, testInfo)
        // next page
        await button(page, '1').click()
        await waitForLoading(page)
        await expectLongnames(page, secondPageByDensity)
        await screencap(page, testInfo)
        // flip to ascending
        await page.locator('.testing-order-swap').nth(1).click()
        await waitForLoading(page)
        await expectLongnames(page, firstPageByAscDensity)
        await screencap(page, testInfo)
    })

    test('disable ordinals/percentiles and verify CSV export', async ({ page }, testInfo) => {
        await setUpSecondColumn(page)

        const csvBefore = await downloadCSV(page)
        const parsedBefore: Record<string, string>[] = parse(csvBefore, {
            columns: true,
            skip_empty_lines: true,
        })

        await checkTextboxesDirect(page, ['Hide Ordinals/Percentiles'])

        await waitForLoading(page)

        const csvAfter = await downloadCSV(page)
        const parsedAfter: Record<string, string>[] = parse(csvAfter, {
            columns: true,
            skip_empty_lines: true,
        })

        const headersAfter = Object.keys(parsedAfter[0] || {})
        expect(headersAfter.some(h => h.includes('Ord')), 'CSV should not contain Ordinal columns').toBe(false)
        expect(headersAfter.some(h => h.includes('percentile')), 'CSV should not contain Percentile columns').toBe(false)

        expect(parsedBefore.length, 'CSV should have same number of rows').toEqual(parsedAfter.length)

        const headersBefore = Object.keys(parsedBefore[0] || {})
        const dataHeadersBefore = headersBefore.filter(h => !h.includes('Ord') && !h.includes('percentile'))

        expect(headersAfter, 'CSV headers should match (excluding ordinal/percentile columns)').toEqual(dataHeadersBefore)

        for (let i = 0; i < parsedBefore.length; i++) {
            const rowBefore = parsedBefore[i]
            const rowAfter = parsedAfter[i]
            expect(rowAfter.Name, `Row ${i} Name should match`).toEqual(rowBefore.Name)
            for (const header of dataHeadersBefore) {
                expect(rowAfter[header], `Row ${i} column ${header} should match`).toEqual(rowBefore[header])
            }
        }
        await screencap(page, testInfo)
        await downloadImage(page, testInfo)
    })
})

function addCaCounty(county: string[]): string[] {
    return county.map(c => `${c} County, California, USA`)
}

async function setUpSecondColumn(page: Page): Promise<void> {
    await addVectorElement(page)
    // Inyo, Mariposa, Mono, Siskiyou, Trinity
    await waitForLoading(page)
    await typeInEditor(page, 1, 'density_pw_1km', { clear: true })
    await checkTextboxesDirect(page, ['Name', 'Unit'], 1)
    await waitForLoading(page)
}

interface CSVRow {
    name: string
    values: number[]
    percentiles: number[]
    ordinals: number[]
}

async function getParsedCsv(page: Page): Promise<CSVRow[]> {
    const csvContent = await downloadCSV(page)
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

urbanstatsFixture('render many columns', `${target}/statistic.html?uss=customNode%28%22%22%29%3B%0Acondition+%28true%29%0Atable%28%0A++++columns%3D%5B%0A++++++++column%28values%3Ddensity_pw_1km%2C+name%3D%22C1%22%2C+unit%3DunitDensity%29%2C%0A++++++++column%28values%3Dcommute_transit%2C+name%3D%22C2%22%2C+unit%3DunitPercentage%29%2C%0A++++++++column%28%0A++++++++++++values%3Dtraffic_fatalities_per_capita%2C%0A++++++++++++name%3D%22C3%22%2C%0A++++++++++++unit%3DunitFatalitiesPerCapita%0A++++++++%29%2C%0A++++++++column%28values%3Dbinge_drinking%2C+name%3D%22C4%22%2C+unit%3DunitPercentage%29%2C%0A++++++++column%28values%3Dmedian_household_income_usd%2C+name%3D%22C5%22%2C+unit%3DunitUsd%29%2C%0A++++++++column%28values%3Dindustry_manufacturing%2C+name%3D%22C6%22%2C+unit%3DunitPercentage%29%2C%0A++++++++column%28values%3Dracial_homogeneity_2010%2C+name%3D%22C7%22%2C+unit%3DunitPercentage%29%2C%0A++++++++column%28values%3Duninsured%2C+name%3D%22C8%22%2C+unit%3DunitPercentage%29%0A++++%5D%0A%29&article_type=County&start=1&amount=10&universe=California%2C+USA`, loaded, () => {
    test('render many columns', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
        const parsedCsv = await getParsedCsv(page)
        await page.locator('.testing-order-swap').nth(0).click()
        for (let col = 0; col < 8; col++) {
            for (const isAscending of [false, true]) {
                await page.locator('.testing-order-swap').nth(col).click()
                await waitForLoading(page)
                const expectedNames = inOrder(parsedCsv, col, isAscending)
                await expectLongnames(page, expectedNames.slice(0, 10))
                // next page
                await button(page, '1').click()
                await waitForLoading(page)
                await expectLongnames(page, expectedNames.slice(10, 20))
            }
        }
        await waitForLoading(page)
        await screencap(page, testInfo)
        await downloadImage(page, testInfo)
    })

    test('change title', async ({ page }, testInfo) => {
        await button(page, 'edit').click()
        await waitForLoading(page)
        await checkTextboxesDirect(page, ['Title'])
        await page.locator('textarea[placeholder="Enter string"]').last().fill('Custom Title')
        await waitForLoading(page)
        await screencap(page, testInfo)
    })

    test('add columns starting from uss page', async ({ page }) => {
        await addColumn(page, 'binge')
        await button(page, 'edit').click()
        await waitForLoading(page)
        await toggleCustomScript(page)
        // check the custom script
        await expectCode(page, `table(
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
})

function inOrder(data: CSVRow[], colIndex: number, ascending: boolean): string[] {
    data.sort((a, b) => {
        if (a.values[colIndex] < b.values[colIndex]) return ascending ? -1 : 1
        if (a.values[colIndex] > b.values[colIndex]) return ascending ? 1 : -1
        return 0
    })
    return data.map(d => d.name)
}

urbanstatsFixture('start from a statname', `${target}/statistic.html?statname=White+__PCT__&article_type=County&start=1&amount=20&universe=California%2C+USA`, loaded, () => {
    test('add columns starting from a statname', async ({ page }, testInfo) => {
        await addColumn(page, 'binge')
        await addColumn(page, 'natura')
        await addColumn(page, 'z %')
        await screencap(page, testInfo)
        await button(page, 'edit').click()
        await waitForLoading(page)
        await screencap(page, testInfo)
        await toggleCustomScript(page)
        await expectCode(page, `table(
    columns=[
        column(values=white),
        column(values=binge_drinking),
        column(values=naturalized_citizen),
        column(values=gen_z)
    ]
)
`)
    })

    test('column click off', async ({ page }) => {
        await page.getByPlaceholder('Add column...').click()
        const searchResult = page.locator('.searchbox-dropdown-item', { hasText: /^Population$/ })
        await expect(searchResult).toBeVisible()
        // click off, on a header that the results don't cover
        await page.getByText('Name', { exact: true }).click()
        await expect(searchResult).toHaveCount(0)
        // clicking a result would have closed them too, but added a column
        await expect(page).not.toHaveURL(/uss=/)
    })

    test('column click on element', async ({ page }) => {
        await page.getByPlaceholder('Add column...').click()
        const searchResult = page.locator('.searchbox-dropdown-item', { hasText: /^Population$/ })
        await expect(searchResult).toBeVisible()
        await searchResult.click()
        await waitForLoading(page)
        await button(page, 'edit').click()
        await waitForLoading(page)
        await toggleCustomScript(page)
        await expectCode(page, 'table(columns=[column(values=white), column(values=population)])\n')
    })
})

const transit = `condition (population > 500k)
table(
    columns=[column(values=commute_transit)],
    title="Transit % among metropolitan clusters over 500k people"
)`

urbanstatsFixture('page with nans', createUSSStatisticsPage(transit, 1, 20, 'USA', 'Metropolitan Cluster'), loaded, () => {
    test('page with nans', async ({ page }, testInfo) => {
        await expect(ordinalCells(page)).toHaveText(Array.from({ length: 20 }, (_, i) => (i + 1).toString()))
        await screencap(page, testInfo)
    })
})

// Tests for Convert to Map button
const simpleTableCode = 'customNode(""); condition(true); table(columns=[column(values=density_pw_1km)])'
const expectedSimpleMapCode = `cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)
`

urbanstatsFixture('convert table to map', createUSSStatisticsPage(simpleTableCode, 1, 20, 'California, USA', 'County'), loaded, () => {
    test('convert-table-to-map', async ({ page }) => {
        // Click the Convert to Map button
        await button(page, 'convert-to-map').click()
        await waitForLoading(page)
        // Should be on the mapper page
        await expectURLContains(page, '/mapper.html')
        await expectURLContains(page, 'settings=')
        // make sure autoux is fully expanded
        await expect(getInput(page, 'PW Density (r=1km)')).toBeVisible()
        await toggleCustomScript(page)
        await expectCode(page, expectedSimpleMapCode)
    })
})

// Test that AST structure is preserved with conditions
const tableWithCondition = `customNode("")
condition (population > 100000)
table(columns=[column(values=density_pw_1km)])`
const expectedMapWithCondition = `condition (population > 100000)
cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)
`

urbanstatsFixture('convert table to map preserves condition', createUSSStatisticsPage(tableWithCondition, 1, 20, 'California, USA', 'County'), loaded, () => {
    test('convert-table-to-map-preserves-condition', async ({ page }) => {
        // Click the Convert to Map button
        await button(page, 'convert-to-map').click()
        await waitForLoading(page)
        // make sure autoux is fully expanded
        await expect(getInput(page, 'PW Density (r=1km)')).toBeVisible()
        await toggleCustomScript(page)
        await expectCode(page, expectedMapWithCondition)
    })
})

// Tests for when Convert to Map button should be hidden
urbanstatsFixture('convert table to map button hidden - empty columns', createUSSStatisticsPage('table(columns=[])', 1, 20, 'California, USA', 'County'), loaded, () => {
    test('convert-table-to-map-button-hidden-for-empty-columns', async ({ page }) => {
        await expect(button(page, 'edit')).toBeVisible()
        await expect(button(page, 'convert-to-map')).toHaveCount(0)
    })
})

urbanstatsFixture('convert table to map button hidden - column without values', createUSSStatisticsPage('table(columns=[column()])', 1, 20, 'California, USA', 'County'), loaded, () => {
    test('convert-table-to-map-button-hidden-for-column-without-values', async ({ page }) => {
        await expect(button(page, 'edit')).toBeVisible()
        await expect(button(page, 'convert-to-map')).toHaveCount(0)
    })
})

urbanstatsFixture('convert table to map button hidden - not a table', createUSSStatisticsPage('density_pw_1km', 1, 20, 'California, USA', 'County'), loaded, () => {
    test('convert-table-to-map-button-hidden-for-non-table', async ({ page }) => {
        await expect(button(page, 'edit')).toBeVisible()
        await expect(button(page, 'convert-to-map')).toHaveCount(0)
    })
})

const tableWithLabelAndUnit = `customNode("");\ncondition (true)\ntable(\n    columns=[column(values=density_pw_1km, name="Population Density", unit=unitDensity)]\n)`

urbanstatsFixture('convert table to map with label and unit', createUSSStatisticsPage(tableWithLabelAndUnit, 1, 20, 'California, USA', 'County'), loaded, () => {
    test('convert-table-to-map-with-label-and-unit', async ({ page }) => {
        // Click the Convert to Map button
        await button(page, 'convert-to-map').click()
        await waitForLoading(page)
        // make sure autoux is fully expanded
        await expect(getInput(page, 'PW Density (r=1km)')).toBeVisible()
        // Verify the mapper code has the label and unit transferred
        await toggleCustomScript(page)
        const expectedCode = `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    label="Population Density",
    unit=unitDensity
)
`
        await expectCode(page, expectedCode)
    })
})

urbanstatsFixture('convert table to map and back preserves fields', createUSSStatisticsPage(tableWithLabelAndUnit, 1, 20, 'California, USA', 'County'), loaded, () => {
    test('convert-table-to-map-and-back-preserves-fields', async ({ page }) => {
        // switch to edit mode to see the custom script toggle
        await button(page, 'edit').click()
        await waitForLoading(page)
        const url = page.url()
        // Convert to mapper
        await button(page, 'convert-to-map').click()
        await waitForLoading(page)
        // Convert back to table
        await button(page, 'convert-to-table').click()
        await waitForLoading(page)
        await expect(page).toHaveURL(url)
        // Toggle custom script to verify the converted code
        await toggleCustomScript(page)
        const expectedCode = `table(
    columns=[column(values=density_pw_1km, name="Population Density", unit=unitDensity)]
)
`
        await expectCode(page, expectedCode)
    })
})

urbanstatsFixture('states', `${target}/statistic.html?statname=Area&article_type=Subnational+Region&start=21&amount=20&universe=USA`, loaded, () => {
    test('forward back navigation works', async ({ page }) => {
        async function assertStates(): Promise<void> {
            await expect(page.locator('.headertext')).toHaveText('States')
            await expect(page.locator('.subheadertext')).toHaveText('Area')
            await waitForLoading(page)
            await expectLongnames(page, [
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
            await expectDataValues(page, [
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
            await expect(page.locator('.headertext')).toHaveText('Counties')
            await expect(page.locator('.subheadertext')).toHaveText('Population [National Census]')
            await waitForLoading(page)
            await expectLongnames(page, [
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
            await expectDataValues(page, [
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

        await page.getByPlaceholder('Search Urban Stats').fill('county population')
        await waitForSelectedSearchResult(page)
        await page.keyboard.press('Enter')
        await waitForLoading(page)

        await assertCounties()

        await page.goBack()
        await waitForLoading(page)

        await assertStates()

        await page.goForward()
        await waitForLoading(page)

        await assertCounties()
    })
})

urbanstatsFixture('filter', `${target}/statistic.html?uss=customNode%28%22%22%29%3B%0Acondition+%28customNode%28%22true%22%29%29%0Atable%28columns%3D%5Bcolumn%28values%3Darea%29%5D%29&article_type=Subnational+Region&start=1&amount=20&universe=USA&edit=true`, loaded, () => {
    test('type in filter should preserve spaces', async ({ page }) => {
        await checkTextboxesDirect(page, ['Filter?'])
        await replaceInput(page, 'Comparison', 'Custom Expression')
        await typeInEditor(page, 0, 'population > 10m', { clear: true })
        await expectCode(page, 'population > 10m\n')
    })
})

urbanstatsFixture('population by county 100 count', `${target}/statistic.html?statname=Population&article_type=County&start=1&amount=100&universe=USA`, loaded, () => {
    test('count selector updates when navigating', async ({ page }) => {
        await expect(amountSelector(page)).toHaveValue('100')
        await selectAmount(page, '50')
        await expect(amountSelector(page)).toHaveValue('50')
        await page.goBack()
        await expect(amountSelector(page)).toHaveValue('100')
    })

    test('numeric amount preserved when searching to new stat page', async ({ page }) => {
        await page.getByPlaceholder('Search Urban Stats').fill('county pw density')
        await waitForSelectedSearchResult(page)
        await page.keyboard.press('Enter')
        await waitForLoading(page)
        await expect(page.locator('.subheadertext')).toContainText('PW Density')
        await expectURLContains(page, 'amount=100')
        await expect(amountSelector(page)).toHaveValue('100')
        await expect(longnames(page)).toHaveCount(100)
    })

    test('add column then navigate', async ({ page }) => {
        await addColumn(page, 'density')
        await page.goBack()
        await waitForLoading(page)
        await expect(page.locator('.subheadertext')).toHaveText('Population [National Census]')
        await page.goForward()
        await waitForLoading(page)
        await expect(page.locator('.subheadertext')).toHaveText('Population [National Census], PW Density (r=1km)')
    })
})

urbanstatsFixture('custom node, x = 1', `${target}/statistic.html?uss=customNode%28%22x+%3D+1%5Cn%22%29&article_type=Subnational+Region&start=1&amount=20&universe=USA&edit=true`, loaded, () => {
    test('assignments displayed on error result', async ({ page }) => {
        await nthEditor(page, 0).locator('span', { hasText: /^x/ }).first().hover()
        await expect(page.locator('pre', { hasText: /^1$/ })).toHaveCount(1)
    })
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

urbanstatsFixture('table with subscript/superscript syntax', createUSSStatisticsPage(humanReadableTable), loaded, () => {
    test('table title and column name render subscript and superscript', async ({ page }, testInfo) => {
        const title = page.locator('.subheadertext')
        await expect(title.locator('> sup', { hasText: /^2$/ })).toBeVisible()
        await expect(title.locator('> sub', { hasText: /^Test$/ })).toBeVisible()
        const columnHeader = page.locator('[data-test-id="statistic-link"]', { hasText: 'Density' })
        await expect(columnHeader.locator('sub', { hasText: /^ratio$/ })).toBeVisible()
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('table with warning', `${target}/statistic.html?uss=customNode%28""%29%3B%0Acondition+%28true%29%0Atable%28%0A++++columns%3D%5Bcolumn%28values%3DcustomNode%28"x+%3D+density_pw_1km+%2F+density_pw_2km%5Cnx%5Cn"%29%29%5D%0A%29&article_type=County&start=6&amount=5&universe=California%2C+USA&edit=true`, loaded, () => {
    test('warning', async ({ page }, testInfo) => {
        await expect(errors(page)).toHaveText(['Name could not be derived for column 0, please pass name="<your name here>" to column(...)'])
        await screencap(page, testInfo, { scrollPaneTo: errors(page) })
        // switch to view mode
        await button(page, 'view').click()
        await waitForLoading(page)
        await expect(errors(page)).toHaveCount(0)
        await screencap(page, testInfo)
    })
})

const textColumnTable = `table(
    columns=[
        column(values=geoName, name="Name"),
        column(values=startsWith(geoName, "A"), name="Starts with A"),
        column(values=density_pw_1km, name="Density", unit=unitDensity)
    ]
)`

urbanstatsFixture('table with string and boolean columns', createUSSStatisticsPage(textColumnTable, 1, 3), loaded, () => {
    test('string and boolean columns render as text', async ({ page }, testInfo) => {
        await expect(dataValues(page)).toHaveCount(9)
        const values = await dataValues(page).allInnerTexts()
        const rows = [0, 1, 2].map(row => values.slice(row * 3, row * 3 + 3))
        const names = rows.map(row => row[0])
        // The same collator the table pins, rather than this runner's locale.
        const collator = new Intl.Collator('en')
        expect(names).toEqual([...names].sort((a, b) => collator.compare(b, a)))
        for (const [name, startsWithA] of rows) {
            expect(startsWithA).toBe(name.toLowerCase().startsWith('a') ? '\u2705' : '\u274c')
        }
        await screencap(page, testInfo)
    })
})
