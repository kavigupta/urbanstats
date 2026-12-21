import { gzipSync } from 'zlib'

import { expect, Locator, Page, TestInfo } from '@playwright/test'

import { screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

// The same as mapper-utils.ts's, which imports TestCafe
function urlFromCode(geographyKind: string, universe: string, code: string): string {
    const settingsJSON = JSON.stringify({
        geographies: [{ universe, geographyKind }],
        script: {
            uss: code,
        },
    })
    return `${target}/mapper.html?settings=${encodeURIComponent(gzipSync(settingsJSON).toString('base64'))}`
}

// Iceland and Urban Center by default, since they have little data to load
function mapper(
    name: string,
    { code, geo = 'Urban Center', universe = 'Iceland' }: { code: string, geo?: string, universe?: string },
    testBlock: (page: Page, testInfo: TestInfo) => Promise<void>,
): void {
    urbanstatsFixture(`quick-${code}`, urlFromCode(geo, universe, code), { beforeEach: waitForLoading }, () => {
        test(name, ({ page }, testInfo) => testBlock(page, testInfo))
    })
}

function errors(page: Page): Locator {
    return page.locator('#test-editor-result:not([inert] *)')
}

function drawing(data: string): string {
    return `cMap(data=${data}, scale=linearScale(), ramp=rampUridis)`
}

// A script part-way through being written, multiplying a difference of two readings by a name that
// does not exist. Reading that for its units once threw, which took the whole page down with it.
mapper('a name that does not exist is reported rather than thrown', {
    code: drawing('(high_temp - low_temp) * a'),
}, async (page) => {
    await expect(errors(page)).toHaveText(['Undefined variable: a at 1:36'])
})

mapper('a difference of two readings can be scaled by a quantity', {
    code: drawing('(high_temp - low_temp) * area'),
}, async (page) => {
    await expect(errors(page)).toHaveCount(0)
})

mapper('nothing divides into a reading, where the degrees between two divide', {
    code: drawing('1 / (high_temp - low_temp)'),
}, async (page) => {
    await expect(errors(page)).toHaveCount(0)
})

// The legend is where a unit of more than one dimension is hardest to write, so these two are
// screenshots rather than assertions: the ramp has to lay out a name no pool holds outright.
mapper('a legend of a mass in a volume over an area', {
    code: drawing('pm25_pollution * area'), geo: 'Subnational Region', universe: 'USA',
}, async (page, testInfo) => {
    await screencap(page, testInfo, { removeEntireMap: true })
})

mapper('a legend of degrees times an area', {
    code: drawing('(high_temp - low_temp) * area'), geo: 'Subnational Region', universe: 'USA',
}, async (page, testInfo) => {
    await screencap(page, testInfo, { removeEntireMap: true })
})
