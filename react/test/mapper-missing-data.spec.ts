import { expect, Page, TestInfo } from '@playwright/test'

import { mapper } from './mapper_playwright_utils'
import { screencap, test, waitForMapsToRender } from './playwright_utils'
import { checkSelector, expectNoErrors, mainCode, toggleCustomScript } from './uss_editor_playwright_utils'

async function toggleMissingDataScreenshots(page: Page, testInfo: TestInfo): Promise<void> {
    await expectNoErrors(page)
    await screencap(page, testInfo, { removeEntireMap: false })

    await checkSelector(page, /^Show Missing Data/).click()
    await expectNoErrors(page)
    await screencap(page, testInfo, { removeEntireMap: false })

    await checkSelector(page, /^Color/).click()
    await expectNoErrors(page)
    await screencap(page, testInfo, { removeEntireMap: false, scrollPaneTo: { pane: page.locator('[data-test=split-left]'), subject: checkSelector(page, /^Show Missing Data/) } })
}

async function clickAusturland(page: Page): Promise<void> {
    await waitForMapsToRender(page)
    const canvas = page.locator('[id^="map-0"] canvas')
    const { width, height } = (await canvas.boundingBox())!
    await canvas.click({ position: { x: Math.round(width * 0.82), y: Math.round(height * 0.57) } })
    await expect.poll(() => page.url()).toContain('longname=Austurland%2C+Iceland')
}

// Iceland's eight regions, with the four below the median population left without a value. Hidden,
// they keep their outlines but lose their fill.
const code = `customNode("");
condition (true)
cMap(
    data=if (population > (median(population))) { density_pw_1km },
    scale=linearScale(),
    ramp=rampUridis,
    label="Density",
    outline=constructOutline(weight=2),
    basemap=noBasemap()
)`

mapper(test, 'missing values', { code, geo: 'Subnational Region', universe: 'Iceland' }, async (page, testInfo) => {
    await toggleMissingDataScreenshots(page, testInfo)

    await toggleCustomScript(page)
    await expect(mainCode(page)).toContainText('missingData=constructMissingData(color=rgb(0, 0, 0))')
})

// Hiding a value only takes away its fill, so the region is still there to be clicked. Austurland,
// Iceland's eastern lobe, is one of the four without a value.
mapper(test, 'a hidden region is still clickable', { code, geo: 'Subnational Region', universe: 'Iceland' }, async (page) => {
    await clickAusturland(page)
})

// A cluster map bins its data rather than colouring it directly, so a missing value needs a bin of
// its own; without one it has no category and its share of the pie goes missing entirely.
const clusterCode = `customNode("");
condition (true)
clusterMap(
    data=if (population > (median(population))) { density_pw_1km },
    scale=linearScale(),
    ramp=rampUridis,
    label="Density",
    basemap=noBasemap()
)`

mapper(test, 'missing values on a cluster map', { code: clusterCode, geo: 'Subnational Region', universe: 'Iceland' }, async (page, testInfo) => {
    await toggleMissingDataScreenshots(page, testInfo)
})

// The same four regions on an RGB map, whose NaN channels used to render as the literal
// string #NaNNaNNaN.
const rgbCode = `customNode("");
condition (true)
cMapRGB(
    dataR=if (population > (median(population))) { density_pw_1km / 3000 },
    dataG=density_pw_1km / 3000,
    dataB=1 - density_pw_1km / 3000,
    label="RGB",
    outline=constructOutline(weight=2),
    basemap=noBasemap()
)`

mapper(test, 'missing values on an RGB map', { code: rgbCode, geo: 'Subnational Region', universe: 'Iceland' }, async (page, testInfo) => {
    await toggleMissingDataScreenshots(page, testInfo)
})

mapper(test, 'a hidden region on an RGB map is still clickable', { code: rgbCode, geo: 'Subnational Region', universe: 'Iceland' }, async (page) => {
    await clickAusturland(page)
})
