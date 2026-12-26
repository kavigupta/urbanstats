import { loaded, screencap, target, test, urbanstatsFixture } from './test_utils'

urbanstatsFixture('statistic name link', `${target}/article.html?longname=Indianapolis+IN+HRR%2C+USA`, loaded, () => {
    test('hovering a statistic name underlines it', async ({ page }, testInfo) => {
        const populationLink = page.locator('a[data-test-id=statistic-link]', { hasText: /^Population$/ })
        await populationLink.hover()
        // fullPage false so the screenshot preparation doesn't hover away from the link
        await screencap(page, testInfo, { fullPage: false, locator: page.locator('.for-testing-table-row', { has: populationLink }) })
    })
})
