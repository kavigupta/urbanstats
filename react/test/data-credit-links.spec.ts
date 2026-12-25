import { expect, Page } from '@playwright/test'

import { colorThemes } from '../src/page_template/color-themes'

import { linkWithExactText, screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

// A space in the type name is what exercises the percent-encoding round trip between href and element id
const typeWithSpace = 'Urban Center'

const highlight = colorThemes('Light Mode', false).highlight

async function shapefileRow(page: Page, name: string): Promise<{ viewportTop: number, background: string } | null> {
    return await page.evaluate((rowName) => {
        const row = document.getElementById(`shapefile_${rowName}`)?.parentElement
        if (row === null || row === undefined) {
            return null
        }
        const [r, g, b] = getComputedStyle(row).backgroundColor.match(/\d+/g)!.map(Number)
        return {
            // `+ 0` turns -0 into 0, which TestCafe's serialization did and Playwright's doesn't
            viewportTop: Math.round(row.getBoundingClientRect().top) + 0,
            background: `#${[r, g, b].map(c => c.toString(16).padStart(2, '0')).join('')}`,
        }
    }, name)
}

urbanstatsFixture('article map attribution', `${target}/article.html?longname=Boston+Urban+Center%2C+USA`, { beforeEach: waitForLoading }, () => {
    test('map attribution links to the shapefile row', async ({ page }, testInfo) => {
        const link = linkWithExactText(page, `What is an ${typeWithSpace}?`)
        await expect(link).toHaveAttribute('href', `${target}/data-credit.html#shapefile_Urban%20Center`)
        await expect(link).toHaveAttribute('target', '_blank')
        // TestCafe opened the target=_blank link in the same tab
        const newTab = page.waitForEvent('popup')
        await link.click()
        const dataCredit = await newTab
        await dataCredit.waitForLoadState()
        await waitForLoading(dataCredit)
        await expect(dataCredit).toHaveURL(`${target}/data-credit.html#shapefile_Urban%20Center`)
        await expect.poll(() => shapefileRow(dataCredit, typeWithSpace)).toEqual({ viewportTop: 0, background: highlight })
        await screencap(dataCredit, testInfo, { fullPage: false })
    })
})

urbanstatsFixture('shapefile anchor', `${target}/data-credit.html`, { beforeEach: waitForLoading }, () => {
    test('an unanchored shapefile row is not highlighted', async ({ page }) => {
        await expect(page.locator(`[id="shapefile_${typeWithSpace}"]`)).toBeAttached()
        expect((await shapefileRow(page, typeWithSpace))!.background).not.toEqual(highlight)
    })
})
