import { expect } from '@playwright/test'

import { linkSettingsTests } from './link_settings_test_template'
import { screencap, target, test, urbanstatsFixture } from './playwright_utils'

linkSettingsTests('/article.html?longname=California%2C+USA')

urbanstatsFixture('article with settings param', `${target}/article.html?longname=California%2C+USA&s=29ZqGgHgeNSXMA9`, {}, () => {
    test('legacy settings param produces expected results', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('article with election category param', `${target}/article.html?longname=CA-09%2C+USA&category=election`, {}, () => {
    test('contains only stats for election', async ({ page }) => {
        await expect(page.locator('[data-test-id=statistic-link]')).toHaveText(['2016', '2016-2020 Swing', '2020', '2020-2024 Swing', '2024', 'Congressional Representatives'])
    })
})
