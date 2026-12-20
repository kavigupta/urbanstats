import { expect, Locator, Page } from '@playwright/test'

import { downloadImage, screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const onlyUSAndCanadaCensus = 'AkWGLJMDBPzz5'

function toggles(page: Page): Locator {
    return page.locator('.disclaimer-toggle')
}

// The popover is the toggle's sibling, so this finds the one the toggle opens
function popoverOf(toggle: Locator, text: string | RegExp): Locator {
    return toggle.locator('..').getByText(text, { exact: true })
}

const waitForPage = { beforeEach: waitForLoading }

// Heterogenous-sources: shown when comparing articles with different data sources (e.g. National Census vs GHSL)
urbanstatsFixture(
    'disclaimers heterogenous-sources',
    `${target}/comparison.html?longnames=%5B"Cambridge+city%2C+Massachusetts%2C+USA"%2C"Chinandega%2C+Nicaragua"%5D&s=${onlyUSAndCanadaCensus}`,
    waitForPage,
    () => {
        test('heterogenous-sources disclaimer shows when comparing different sources', async ({ page }, testInfo) => {
            await expect(toggles(page), 'one disclaimer when sources differ').toHaveCount(1)
            await expect(page.locator('[data-test-id=statistic-link]').getByText('Population', { exact: true }), 'no single source can label the collapsed row').toBeVisible()
            const toggle = toggles(page).nth(0)
            const popover = popoverOf(toggle, 'This statistic is based on data from multiple sources (National Census, GHSL), which may not be consistent with each other.')
            await toggle.click()
            await expect(popover, 'heterogenous-sources disclaimer text visible after click').toBeVisible()
            const toggleBox = (await toggle.boundingBox())!
            const popoverBox = (await popover.boundingBox())!
            expect(popoverBox.y, 'popover sits below the button rather than over it').toBeGreaterThanOrEqual(toggleBox.y + toggleBox.height)
            expect(popoverBox.width, 'popover is wide enough to read').toBeGreaterThan(toggleBox.width * 4)
            await page.locator('.headertext').first().click()
            await expect(popover, 'popover closes when clicking away').toBeHidden()
            await screencap(page, testInfo)
        })

        test('heterogenous-sources download', async ({ page }, testInfo) => {
            await downloadImage(page, testInfo)
        })
    },
)

// Election disclaimers: small regions (pop < 5000 margin, pop < 10000 swing) get disclaimers; larger towns do not.
urbanstatsFixture('election disclaimer mid-size town', `${target}/article.html?longname=Northborough+CDP%2C+Massachusetts%2C+USA&category=election`, waitForPage, () => {
    test('mid sized town just has swing disclaimer', async ({ page }, testInfo) => {
        await expect(toggles(page), 'midsize town should only have swing disclaimers').toHaveCount(2)
        await toggles(page).nth(0).click()
        await expect(popoverOf(toggles(page).nth(0), /swings in particular might reflect/), 'election disclaimer text visible after click').toBeVisible()
        await screencap(page, testInfo)
    })

    test('mid sized town download', async ({ page }, testInfo) => {
        await downloadImage(page, testInfo)
    })
})

// more disclaimers for small towns
urbanstatsFixture('election disclaimer small town', `${target}/article.html?longname=Orleans+CDP%2C+Massachusetts%2C+USA&category=election`, waitForPage, () => {
    test('small town has both margin and swing disclaimers', async ({ page }, testInfo) => {
        await expect(toggles(page), 'small town should have both margin and swing disclaimers').toHaveCount(5)
        await toggles(page).nth(0).click()
        await expect(popoverOf(toggles(page).nth(0), /precincts, might/), 'election disclaimer text visible after click').toBeVisible()
        await page.reload()
        await waitForLoading(page)
        await toggles(page).nth(1).click()
        await expect(popoverOf(toggles(page).nth(1), /swings in particular might reflect/), 'election disclaimer text visible after click').toBeVisible()
        await screencap(page, testInfo)
    })

    test('small town download', async ({ page }, testInfo) => {
        await downloadImage(page, testInfo)
    })
})

urbanstatsFixture('election disclaimer larger town', `${target}/article.html?longname=Cambridge+city%2C+Massachusetts%2C+USA&category=election`, waitForPage, () => {
    test('larger town with election stats has no election disclaimers', async ({ page }, testInfo) => {
        await expect(page.locator('[data-test-id=statistic-link]').first()).toBeVisible()
        await expect(toggles(page), 'larger town should have no election disclaimers').toHaveCount(0)
        await screencap(page, testInfo)
    })

    test('larger town download', async ({ page }, testInfo) => {
        await downloadImage(page, testInfo)
    })
})

// Comparison with Orleans CDP (small, US) + York Regional (Canada): heterogenous + election-small-region + election-swing-small-region
const comparisonAllThreeSettings = '6FK4R8LraoXimmdF9X'
urbanstatsFixture(
    'disclaimers comparison all three',
    `${target}/comparison.html?longnames=%5B%22Orleans+CDP%2C+Massachusetts%2C+USA%22%2C%22York+Regional+municipality%2C+Ontario%2C+Canada%22%5D&s=${comparisonAllThreeSettings}`,
    waitForPage,
    () => {
        test('comparison all three disclaimers screenshot', async ({ page }, testInfo) => {
            await expect.poll(() => toggles(page).count(), 'comparison should have at least 3 disclaimer toggles (heterogenous + election margin + swing)').toBeGreaterThanOrEqual(3)
            await downloadImage(page, testInfo)
        })
    },
)
