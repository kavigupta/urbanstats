import fs from 'fs'
import { gzipSync } from 'zlib'

import { Locator, Page, TestInfo } from '@playwright/test'

import { urlFromCode } from './mapper_test_shared'
import { download, saveImage, saveSnapshot, screencap, test, urbanstatsFixture, waitForLoading, waitForMapsToRender } from './playwright_utils'
import { expectMainCode, expectNoErrors, toggleCustomScript } from './uss_editor_playwright_utils'

// Iceland and Urban Center by default, since they have little data to load
export function mapper(
    testFn: typeof test.only,
    name: string,
    { code, geo = 'Urban Center', universe = 'Iceland' }: { code: string, geo?: string, universe?: string },
    testBlock: (page: Page, testInfo: TestInfo) => Promise<void>,
): void {
    urbanstatsFixture(`quick-${code}`, urlFromCode(geo, universe, code), { beforeEach: waitForLoading }, () => {
        testFn(name, ({ page }, testInfo) => testBlock(page, testInfo))
    })
}

export async function downloadPNG(page: Page, testInfo: TestInfo): Promise<void> {
    await waitForLoading(page)
    // Map content layers are only drawn once something waits for the maps
    await waitForMapsToRender(page)
    saveImage(testInfo, fs.readFileSync(await download(page, page.locator('button:not(:disabled)', { hasText: /^Export as PNG$/ }))))
}

export function testCode(testFn: typeof test.only, geographyKind: string, universe: string, code: string, name: string, includeGeojson: boolean): void {
    urbanstatsFixture(name, urlFromCode(geographyKind, universe, code), { beforeEach: waitForLoading }, () => {
        testFn(name, async ({ page }, testInfo) => {
            await expectMainCode(page, code)
            await expectNoErrors(page)
            await toggleCustomScript(page)
            // now in autoux mode
            await expectNoErrors(page)
            await toggleCustomScript(page)
            // now in custom mode
            await expectNoErrors(page)
            await expectMainCode(page, code)
            await toggleCustomScript(page)
            // now in autoux mode
            await expectNoErrors(page)
            await page.reload()
            await waitForLoading(page)
            await toggleCustomScript(page)
            // back to custom mode
            await expectMainCode(page, code)
            await screencap(page, testInfo, { removeEntireMap: false })
            if (includeGeojson) {
                const geojson = fs.readFileSync(await download(page, page.locator('button', { hasText: /^Export as GeoJSON$/ })), 'utf8')
                saveSnapshot(testInfo, `mapping-geojson-${name}.json.gz`, gzipSync(JSON.stringify(JSON.parse(geojson), null, 2)))
            }
            await downloadPNG(page, testInfo)
        })
    })
}

export async function pointerDrag(locator: Locator, deltaX: number, deltaY: number): Promise<void> {
    const box = (await locator.boundingBox())!
    const downEvent = { pointerId: 1, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }
    const upEvent = { ...downEvent, clientX: downEvent.clientX + deltaX, clientY: downEvent.clientY + deltaY }
    await locator.dispatchEvent('pointerdown', downEvent)
    await locator.dispatchEvent('pointermove', upEvent)
    await locator.dispatchEvent('pointerup', upEvent)
}
