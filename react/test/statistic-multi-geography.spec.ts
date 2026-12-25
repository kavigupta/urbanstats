import { expect, Locator, Page } from '@playwright/test'

import { screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'
import { errors } from './uss_editor_playwright_utils'

const loaded = { beforeEach: waitForLoading }

const uss = 'customNode(""); condition (true); table(columns=[column(values=population)])'

function url(over: { universe: string, geographyKind: string }[]): string {
    const params = new URLSearchParams({
        uss,
        geographies: JSON.stringify(over),
        start: '1',
        amount: '5',
        edit: 'true',
    })
    return `${target}/statistic.html?${params.toString()}`
}

function geographies(...universes: string[]): { universe: string, geographyKind: string }[] {
    return universes.map(universe => ({ universe, geographyKind: 'Subnational Region' }))
}

function geographyRows(page: Page): Locator {
    return page.locator('[data-test-id=test-geography-row]')
}

function rowInput(page: Page, row: number, which: 0 | 1): Locator {
    return geographyRows(page).nth(row).locator('input').nth(which)
}

function locationGeographies(page: Page): unknown {
    const param = new URL(page.url()).searchParams.get('geographies')
    return param === null ? undefined : JSON.parse(param)
}

urbanstatsFixture('a table over two universes', url(geographies('USA', 'Canada')), loaded, () => {
    test('rows come from both universes', async ({ page }, testInfo) => {
        await expect(errors(page)).toHaveCount(0)
        await expect(page.locator('div', { hasText: /, USA$/ }).first()).toBeVisible()
        await expect(page.locator('div', { hasText: /, Canada$/ }).first()).toBeVisible()
        await screencap(page, testInfo)
    })

    // Each row's article is in the universe its geography came from, not the page's default.
    test('a row links to its own universe', async ({ page }) => {
        const canadian = page.locator('[data-test-id=statistic-panel-longname-link]', { hasText: /, Canada$/ }).first()
        await expect(canadian).toHaveAttribute('href', /universe=Canada/)
    })

    test('the header keeps a universe only while there is one', async ({ page }) => {
        const universeFlag = page.locator('button[aria-label="Switch Universes"]')
        await expect(universeFlag).toHaveCount(0)
        await page.locator('[data-test-id=test-remove-geography-button]').nth(1).click()
        await waitForLoading(page)
        await expect(universeFlag).toBeVisible()
    })
})

urbanstatsFixture('a table over one universe', url(geographies('USA')), loaded, () => {
    test('adding a geography moves the link to the list form', async ({ page }) => {
        expect(locationGeographies(page)).toEqual(undefined)
        await expect(page).toHaveURL(/article_type=Subnational\+Region/)

        await page.locator('[data-test-id=test-add-geography-button]').click()
        const universe = rowInput(page, 1, 0)
        await universe.click()
        await universe.fill('Canada')
        await universe.press('Enter')
        await waitForLoading(page)

        await expect.poll(() => locationGeographies(page)).toEqual(geographies('USA', 'Canada'))
        await expect(page).not.toHaveURL(/article_type=/)
        await expect(errors(page)).toHaveCount(0)
    })

    test('removing every geography says so rather than showing an empty table', async ({ page }) => {
        await page.locator('[data-test-id=test-remove-geography-button]').nth(0).click()
        await waitForLoading(page)
        await expect(errors(page)).toHaveText(['There are no geographies to tabulate. Add one to the list above.'])
    })
})

urbanstatsFixture('a link whose geographies are malformed', `${target}/statistic.html?uss=${encodeURIComponent(uss)}&article_type=County&universe=USA&start=1&amount=5&edit=true&geographies=not-json`, loaded, () => {
    test('a link whose geographies are malformed falls back to the scalars', async ({ page }) => {
        await expect(rowInput(page, 0, 0)).toHaveValue('USA')
        await expect(rowInput(page, 0, 1)).toHaveValue('County')
        await expect(errors(page)).toHaveCount(0)
    })
})

urbanstatsFixture('a link naming a universe that no longer exists', `${target}/statistic.html?uss=${encodeURIComponent(uss)}&start=1&amount=5&edit=true&geographies=${encodeURIComponent(JSON.stringify([{ universe: 'USA', geographyKind: 'Subnational Region' }, { universe: 'Cascadia', geographyKind: 'Subnational Region' }]))}`, loaded, () => {
    test('a geography that no longer exists is dropped rather than failing the link', async ({ page }) => {
        await expect(geographyRows(page)).toHaveCount(1)
        await expect(rowInput(page, 0, 0)).toHaveValue('USA')
        await expect(errors(page)).toHaveCount(0)
    })
})

// Backwards compatibility test
urbanstatsFixture('a link naming its geography as scalars', `${target}/statistic.html?uss=${encodeURIComponent(uss)}&article_type=County&universe=USA&start=1&amount=5&edit=true`, loaded, () => {
    test('a link naming its geography as scalars', async ({ page }) => {
        await expect(geographyRows(page)).toHaveCount(1)
        await expect(rowInput(page, 0, 0)).toHaveValue('USA')
        await expect(rowInput(page, 0, 1)).toHaveValue('County')
        await expect(errors(page)).toHaveCount(0)
    })
})

urbanstatsFixture('converting a multi-geography table to a map', url(geographies('USA', 'Canada')), loaded, () => {
    test('converting a multi-geography table to a map keeps both', async ({ page }) => {
        await page.locator('[data-test-id=convert-to-map]').click()
        await waitForLoading(page)
        await expect(page).toHaveURL(/\/mapper\.html/)
        await expect(geographyRows(page)).toHaveCount(2)
        await expect(errors(page)).toHaveCount(0)
    })
})
