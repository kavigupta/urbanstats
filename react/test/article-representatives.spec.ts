import { expect, Locator } from '@playwright/test'

import { checkTextboxes, downloadImage, expectLocationWithoutSettings, screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

// TestCafe's scrollIntoView leaves 50px between the element and the pane's edge, which the references show
async function scrollIntoPane(element: Locator): Promise<void> {
    await element.evaluate((span) => {
        const pane = document.getElementById('congressional-representatives-scroll-view')!
        const margin = 50
        const paneRect = pane.getBoundingClientRect()
        const spanRect = span.getBoundingClientRect()
        if (spanRect.bottom > paneRect.bottom - margin) {
            pane.scrollTop += Math.ceil(spanRect.bottom - (paneRect.bottom - margin))
        }
        else if (spanRect.top < paneRect.top + margin) {
            pane.scrollTop -= Math.ceil(paneRect.top + margin - spanRect.top)
        }
    })
}

urbanstatsFixture('special elections', `${target}/article.html?longname=TN-07+%282023%29%2C+USA`, { beforeEach: waitForLoading }, () => {
    test('special elections', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Election'])
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('collapsed pair of representatives', `${target}/article.html?longname=02139%2C+USA`, { beforeEach: waitForLoading }, () => {
    test('collapsed pair of representatives', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Election'])
        await screencap(page, testInfo)
    })
})

const justRepresentatives = 'NA2DTaUCMnYKzp4HWm'

urbanstatsFixture('just representatives on 02139', `${target}/article.html?longname=02139%2C+USA&s=${justRepresentatives}`, { beforeEach: waitForLoading }, () => {
    test('just-02139-screencaps', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
        await downloadImage(page, testInfo)
    })

    test('just-02139-other-parties', async ({ page }, testInfo) => {
        const appleton = page.locator('span', { hasText: /William Appleton/ }).first()
        await scrollIntoPane(appleton)
        await screencap(page, testInfo)
        const anchors = appleton.locator('a')
        await expect(anchors).toHaveCount(2)
        expect([
            await anchors.nth(0).getAttribute('href'),
            await anchors.nth(1).getAttribute('href'),
        ]).toEqual([
            'https://en.wikipedia.org/wiki/William_Appleton_(Massachusetts_politician)',
            'https://en.wikipedia.org/wiki/Constitutional_Union_Party',
        ])
    })

    test('just-02139-vacancy', async ({ page }, testInfo) => {
        await scrollIntoPane(page.locator('span', { hasText: /Vacant/ }).first())
        await screencap(page, testInfo)
    })
})

const justRepresentatives2020 = 'NA2DTaKLXY9aDJpKdo'

urbanstatsFixture('just representatives on 02139 in 2020', `${target}/article.html?longname=02139%2C+USA&s=${justRepresentatives2020}`, {}, () => {
    test('increase view size', async ({ page }, testInfo) => {
        await waitForLoading(page)
        const scrollView = page.locator('#congressional-representatives-scroll-view')
        await scrollView.scrollIntoViewIfNeeded()
        // reliably resize the scroll view by setting its height directly
        await scrollView.evaluate((element) => { element.style.height = '700px' })
        await screencap(page, testInfo)
        await downloadImage(page, testInfo)
        await screencap(page, testInfo)
        // check that the element's height is still 700px
        await expect(scrollView).toHaveCSS('height', '700px')
    })
})

urbanstatsFixture('check does not crash regression test', `${target}/article.html?longname=02139%2C+USA&s=26oTpiy62xM4ioScvUR`, { beforeEach: waitForLoading }, () => {
    test('check does not crash regression test', async ({ page }) => {
        await expect(page.locator('span', { hasText: /Ayanna Pressley/ }).first()).toBeAttached()
    })
})

urbanstatsFixture('5 zip comparison', `${target}/comparison.html?longnames=%5B%2291101%2C+USA%22%2C%2291108%2C+USA%22%2C%2294709%2C+USA%22%2C%2202139%2C+USA%22%2C%2202138%2C+USA%22%5D&s=${justRepresentatives}`, {}, () => {
    test('5 zip comparison', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
        await downloadImage(page, testInfo)
    })
})

urbanstatsFixture('hartford ct', `${target}/article.html?longname=Hartford city%2C+Connecticut%2C+USA&s=${justRepresentatives}`, { beforeEach: waitForLoading }, () => {
    test('in hartford ct larson appears once', async ({ page }, testInfo) => {
        const larson = page.locator('a', { hasText: /Larson/ })
        await expect(larson.first()).toBeAttached()
        await expect(larson).toHaveCount(1)
        await screencap(page, testInfo)
    })

    test('comparison page for ct-01', async ({ page }) => {
        await page.locator('a', { hasText: /CT-01/ }).first().click()
        await expect(page.locator('.subheadertext')).toHaveText('CT-01 (2023) vs CT-01 (2013) vs CT-01 (2003) vs CT-01 (1993) vs CT-01 (1983) vs CT-01 (1973) vs CT-01 (1965)')
    })
})

urbanstatsFixture('Maynard CDP', `${target}/article.html?longname=Maynard+CDP%2C+Massachusetts%2C+USA&s=${justRepresentatives}`, { beforeEach: waitForLoading }, () => {
    test('maynard cdps', async ({ page }) => {
        await page.locator('a', { hasText: /MA-05/ }).first().click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=MA-05+%282023%29%2C+USA`)
    })
})

urbanstatsFixture('stupid table', `${target}/article.html?longname=Los+Angeles+city%2C+California%2C+USA&s=${justRepresentatives}`, {}, () => {
    test('stupid table', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
        await downloadImage(page, testInfo)
    })
})

urbanstatsFixture('even stupider table', `${target}/article.html?longname=New+York+Metropolitan+Cluster%2C+USA&s=${justRepresentatives}`, {}, () => {
    test('even stupider table', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
        await downloadImage(page, testInfo)
    })
})

urbanstatsFixture('just representatives dark mode', `${target}/article.html?longname=02139%2C+USA&s=${justRepresentatives}`, { beforeEach: waitForLoading }, () => {
    test('just-02139-darkmode-screenshot-download', async ({ page }, testInfo) => {
        const themeSelect = page.locator('.theme-setting select')
        // selectOption leaves the focus where it was, unlike a user choosing a theme
        await themeSelect.focus()
        await themeSelect.selectOption({ label: 'Dark Mode' })
        await screencap(page, testInfo)
        await downloadImage(page, testInfo)
    })
})
