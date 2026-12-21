import fs from 'fs'
import { gzipSync } from 'zlib'

import { expect, Page } from '@playwright/test'

import { download, saveImage, screencap, target, test, urbanstatsFixture, waitForLoading, waitForMapsToRender } from './playwright_utils'

function urlFromCode(geographyKind: string, universe: string, code: string): string {
    const settingsJSON = JSON.stringify({
        geographies: [{ universe, geographyKind }],
        script: {
            uss: code,
        },
    })
    return `${target}/mapper.html?settings=${encodeURIComponent(gzipSync(settingsJSON).toString('base64'))}`
}

async function expectCodeInMainField(page: Page, code: string): Promise<void> {
    await expect.poll(async () => (await page.locator('#test-editor-body').textContent())?.trim()).toBe(code.trim())
}

async function expectNoErrors(page: Page): Promise<void> {
    await expect(page.locator('#test-editor-result:not([inert] *)')).toHaveCount(0)
}

async function toggleCustomScript(page: Page): Promise<void> {
    await page.locator('label:not([inert] *)', { hasText: /^Enable custom script/ }).locator('..').locator('input[type="checkbox"]').click()
}

function testCode(testFn: typeof test.only, geographyKind: string, universe: string, code: string, name: string): void {
    urbanstatsFixture(name, urlFromCode(geographyKind, universe, code), { beforeEach: waitForLoading }, () => {
        testFn(name, async ({ page }, testInfo) => {
            await expectCodeInMainField(page, code)
            await expectNoErrors(page)
            await toggleCustomScript(page)
            // now in autoux mode
            await expectNoErrors(page)
            await toggleCustomScript(page)
            // now in custom mode
            await expectNoErrors(page)
            await expectCodeInMainField(page, code)
            await toggleCustomScript(page)
            // now in autoux mode
            await expectNoErrors(page)
            await page.reload()
            await waitForLoading(page)
            await toggleCustomScript(page)
            // back to custom mode
            await expectCodeInMainField(page, code)
            await screencap(page, testInfo, { removeEntireMap: false })
            await waitForLoading(page)
            await waitForMapsToRender(page)
            saveImage(testInfo, fs.readFileSync(await download(page, page.locator('button:not(:disabled)', { hasText: /^Export as PNG$/ }))))
        })
    })
}

const codeFiltered = `
regr = regression(y=commute_transit, x1=ln(density_pw_1km), weight=population);
condition (population > 10000)
cMap(
    data=do { x = regr.residuals; x },
    scale=linearScale(max=0.1, center=0),
    ramp=rampUridis,
    label="Commute Transit above expectation based on ln(density) [%]",
    basemap=noBasemap()
)
`

testCode(test, 'County', 'USA', codeFiltered, 'code-filtered')

const withOutline = `
cMap(
    data=density_pw_1km,
    scale=logScale(),
    ramp=rampUridis,
    outline=constructOutline(),
    basemap=noBasemap()
)
`

testCode(test, 'County', 'USA', withOutline, 'with-outline')

const indiaEg = `
cMap(
    data=density_pw_1km,
    scale=logScale(),
    ramp=rampUridis,
    basemap=noBasemap()
)
`

testCode(test, 'Urban Center', 'India', indiaEg, 'india-eg')

const pointMap = `
pMap(data=hilliness, scale=linearScale(), ramp=rampUridis, basemap=noBasemap())
`

testCode(test, 'Urban Center', 'USA', pointMap, 'point-map')

const cMapWithGlobalOpacity = `
cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=constructRamp([
        {value: 0, color: rgb(0.1, 0.2, 0.9, a=0)},
        {value: 1, color: rgb(0.9, 0.2, 0.1, a=1)}
    ]),
    opacity=0.5,
    outline=constructOutline(color=rgb(0, 0, 0, a=0.7), weight=2),
    basemap=noBasemap()
)
`

testCode(test, 'County', 'USA', cMapWithGlobalOpacity, 'cmap-global-opacity')

const pMapWithGlobalOpacity = `
pMap(
    data=hilliness,
    scale=linearScale(),
    ramp=constructRamp([
        {value: 0, color: rgb(0.05, 0.3, 0.8, a=0.35)},
        {value: 1, color: rgb(0.95, 0.8, 0.2, a=0.9)}
    ]),
    opacity=0.4,
    maxRadius=12,
    basemap=noBasemap()
)
`

testCode(test, 'Urban Center', 'USA', pMapWithGlobalOpacity, 'pmap-global-opacity')

const cMapRGBWithGlobalOpacity = `
cMapRGB(
    dataR=commute_car,
    dataG=commute_transit,
    dataB=commute_walk,
    opacity=0.45,
    label="RGB Map with Opacity",
    basemap=noBasemap()
)
`

testCode(test, 'County', 'USA', cMapRGBWithGlobalOpacity, 'cmaprgb-global-opacity')

const cMapRGBWithAlphaChannel = `
cMapRGB(
    dataR=commute_car,
    dataG=commute_transit,
    dataB=commute_walk,
    dataA=population / (max(population)),
    label="RGB Map with Alpha Channel",
    basemap=noBasemap()
)
`

testCode(test, 'County', 'USA', cMapRGBWithAlphaChannel, 'cmaprgb-alpha-channel')
