import { expect, Locator, Page } from '@playwright/test'

import { checkTextboxes, comparisonPage, dataValues, screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const sanMarinoArticle = `${target}/article.html?longname=San+Marino+city%2C+California%2C+USA`

function longnamesFromComparisonUrl(href: string): string[] {
    const url = new URL(href)
    const raw = url.searchParams.get('longnames')
    if (raw === null) {
        return []
    }
    return JSON.parse(raw) as string[]
}

function statisticLink(page: Page, name: string): Locator {
    return page.locator('a[data-test-id=statistic-link]', { hasText: new RegExp(`^${name}$`) })
}

async function checkSortControl(page: Page, name: string): Promise<void> {
    await statisticLink(page, name).locator('xpath=..').locator('img.testing-order-swap').click()
}

async function expectOrder(page: Page, longnames: string[], values: string[]): Promise<void> {
    await expect.poll(() => longnamesFromComparisonUrl(page.url())).toEqual(longnames)
    await expect.poll(() => dataValues(page)).toEqual(values)
}

urbanstatsFixture('metadata article display', sanMarinoArticle, {}, () => {
    test('metadata-article-fips-visible-screenshot', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Main', 'Geographic Identifiers'])
        await waitForLoading(page)
        await expect(statisticLink(page, 'FIPS')).toBeVisible()
        await expect.poll(() => dataValues(page)).toEqual(['0668224'])
        await screencap(page, testInfo)
    })

    test('metadata-article-fips-header-navigates-to-data-credit-geoid-section', async ({ page }) => {
        await checkTextboxes(page, ['Main', 'Geographic Identifiers'])
        await waitForLoading(page)
        const newTab = page.waitForEvent('popup')
        await statisticLink(page, 'FIPS').click()
        await expect(await newTab).toHaveURL(`${target}/data-credit.html#explanation_geoid`)
    })
})

const pas = 'Pasadena city, California, USA'
const sm = 'San Marino city, California, USA'
const van = 'Greater Vancouver Regional district, British Columbia, Canada'
const fv = 'Fraser Valley Regional district, British Columbia, Canada'
const california = 'California, USA'
const ontario = 'Ontario, Canada'
const mexico = 'Mexico'

urbanstatsFixture('metadata comparison (both us cities)', comparisonPage([pas, sm]), {}, () => {
    test('us-cities-sort-by-fips', async ({ page }) => {
        await checkTextboxes(page, ['Main', 'Geographic Identifiers'])
        await waitForLoading(page)
        await expectOrder(page, [pas, sm], ['0656000', '0668224'])
        await checkSortControl(page, 'FIPS')
        await waitForLoading(page)
        await expectOrder(page, [sm, pas], ['0668224', '0656000'])
        await checkSortControl(page, 'FIPS')
        await waitForLoading(page)
        await expectOrder(page, [pas, sm], ['0656000', '0668224'])
    })
})

urbanstatsFixture(
    'metadata comparison (us cities + canadian municipalities) -- only two metadata rows should be shown',
    comparisonPage([pas, sm, van, fv]),
    {},
    () => {
        test('us-can-cities-can-sort-various', async ({ page }) => {
            await checkTextboxes(page, ['Main', 'Geographic Identifiers'])
            await waitForLoading(page)
            await expectOrder(page, [pas, sm, van, fv], ['0656000', '0668224', '', '', '', '', '5915', '5909'])
            await checkSortControl(page, 'FIPS')
            await expectOrder(page, [sm, pas, van, fv], ['0668224', '0656000', '', '', '', '', '5915', '5909'])
            await checkSortControl(page, 'StatCan GeoCode')
            await expectOrder(page, [van, fv, sm, pas], ['', '', '0668224', '0656000', '5915', '5909', '', ''])
            await checkSortControl(page, 'StatCan GeoCode')
            await expectOrder(page, [fv, van, sm, pas], ['', '', '0668224', '0656000', '5909', '5915', '', ''])
        })
    },
)

urbanstatsFixture('all 3 metadata types', comparisonPage([sm, pas, van, fv, california, ontario, mexico]), {}, () => {
    test('metadata-comparison-mixed-countries-has-empty-metadata-value-cells', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Main', 'Geographic Identifiers'])
        await waitForLoading(page)
        await screencap(page, testInfo)
    })
})
