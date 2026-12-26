import { expect } from '@playwright/test'

import { dataValues, loaded, screencap, tableOf, test, urbanstatsFixture } from './test_utils'

urbanstatsFixture('a quantity over zero', tableOf('population / 0'), loaded, () => {
    test('an unbounded value is written as an infinity, not as a missing one', async ({ page }, testInfo) => {
        await expect.poll(() => dataValues(page)).toEqual(['∞', '∞', '∞'])
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('a negative quantity over zero', tableOf('(0 - population) / 0'), loaded, () => {
    test('an unbounded value below zero keeps its sign', async ({ page }, testInfo) => {
        await expect.poll(() => dataValues(page)).toEqual(['-∞', '-∞', '-∞'])
        await screencap(page, testInfo)
    })
})
