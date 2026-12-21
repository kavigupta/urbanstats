import { expect } from '@playwright/test'

import { dataValues, screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

function tableOf(values: string): string {
    return `${target}/statistic.html?uss=${encodeURIComponent(`customNode(""); condition (true); table(columns=[column(values=${values})])`)}&article_type=Judicial+Circuit&start=1&amount=3&order=descending&universe=USA`
}

urbanstatsFixture('a quantity over zero', tableOf('population / 0'), { beforeEach: waitForLoading }, () => {
    test('an unbounded value is written as an infinity, not as a missing one', async ({ page }, testInfo) => {
        await expect.poll(() => dataValues(page)).toEqual(['∞', '∞', '∞'])
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('a negative quantity over zero', tableOf('(0 - population) / 0'), { beforeEach: waitForLoading }, () => {
    test('an unbounded value below zero keeps its sign', async ({ page }, testInfo) => {
        await expect.poll(() => dataValues(page)).toEqual(['-∞', '-∞', '-∞'])
        await screencap(page, testInfo)
    })
})
