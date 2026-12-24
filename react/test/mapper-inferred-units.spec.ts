import { expect, Page, TestInfo } from '@playwright/test'

import { errors } from './mapper_playwright_utils'
import { urlFromCode } from './mapper_test_shared'
import { screencap, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

// Iceland and Urban Center by default, since they have little data to load
function mapper(
    testFn: typeof test.only,
    name: string,
    { code, geo = 'Urban Center', universe = 'Iceland' }: { code: string, geo?: string, universe?: string },
    testBlock: (page: Page, testInfo: TestInfo) => Promise<void>,
): void {
    urbanstatsFixture(`quick-${code}`, urlFromCode(geo, universe, code), { beforeEach: waitForLoading }, () => {
        testFn(name, ({ page }, testInfo) => testBlock(page, testInfo))
    })
}

function drawing(data: string): string {
    return `cMap(data=${data}, scale=linearScale(), ramp=rampUridis)`
}

// A script part-way through being written, multiplying a difference of two readings by a name that
// does not exist. Reading that for its units once threw, which took the whole page down with it.
mapper(test, 'a name that does not exist is reported rather than thrown', {
    code: drawing('(high_temp - low_temp) * a'),
}, async (page) => {
    await expect(errors(page)).toHaveText(['Undefined variable: a at 1:36'])
})

mapper(test, 'a difference of two readings can be scaled by a quantity', {
    code: drawing('(high_temp - low_temp) * area'),
}, async (page) => {
    await expect(errors(page)).toHaveCount(0)
})

mapper(test, 'nothing divides into a reading, where the degrees between two divide', {
    code: drawing('1 / (high_temp - low_temp)'),
}, async (page) => {
    await expect(errors(page)).toHaveCount(0)
})

// The legend is where a unit of more than one dimension is hardest to write, so these two are
// screenshots rather than assertions: the ramp has to lay out a name no pool holds outright.
mapper(test, 'a legend of a mass in a volume over an area', {
    code: drawing('pm25_pollution * area'), geo: 'Subnational Region', universe: 'USA',
}, async (page, testInfo) => {
    await screencap(page, testInfo, { removeEntireMap: true })
})

mapper(test, 'a legend of degrees times an area', {
    code: drawing('(high_temp - low_temp) * area'), geo: 'Subnational Region', universe: 'USA',
}, async (page, testInfo) => {
    await screencap(page, testInfo, { removeEntireMap: true })
})
