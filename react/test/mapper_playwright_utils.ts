import fs from 'fs'
import { gunzipSync, gzipSync } from 'zlib'

import { Locator, Page, TestInfo } from '@playwright/test'

import { TestWindow } from '../src/utils/TestUtils'

import { download, saveImage, saveSnapshot, screencap, target, test, urbanstatsFixture, waitForLoading, waitForMapsToRender } from './playwright_utils'
import { expectMainCode, expectNoErrors, toggleCustomScript } from './uss_editor_playwright_utils'

export function urlFromCode(geographyKind: string, universe: string, code: string): string {
    const settingsJSON = JSON.stringify({
        geographies: [{ universe, geographyKind }],
        script: {
            uss: code,
        },
    })
    return `${target}/mapper.html?settings=${encodeURIComponent(gzipSync(settingsJSON).toString('base64'))}`
}

export function settingsFromURL(url: string): unknown {
    const encodedSettings = new URL(url).searchParams.get('settings') ?? (() => { throw new Error('no settings') })()
    return JSON.parse(gunzipSync(Buffer.from(encodedSettings, 'base64')).toString())
}

// The Bay Area inset's border runs under the Boston inset, which should cover it.
export const overlappingInsetsCode = `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    basemap=noBasemap(),
    insets=constructInsets([
        constructInset(screenBounds={north: 1, east: 1, south: 0, west: 0}, mapBounds={north: 49.833, east: -65.092, south: 22.269, west: -130.026}, mainMap=true, name="USA"),
        constructInset(screenBounds={north: 0.6, east: 0.6, south: 0.1, west: 0.1}, mapBounds={north: 38.047, east: -121.37, south: 37.128, west: -122.766}, mainMap=false, name="Bay Area"),
        constructInset(screenBounds={north: 0.9, east: 0.9, south: 0.4, west: 0.4}, mapBounds={north: 42.519, east: -70.812, south: 42.033, west: -71.413}, mainMap=false, name="Boston")
    ])
)`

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

export function editInsetsButton(page: Page): Locator {
    return page.locator('button[data-test=edit-insets]')
}

export function maps(page: Page): Locator {
    return page.locator('[id^="map-"]')
}

export function map(mapNumber: number): string {
    return `[id^="map-${mapNumber}"]`
}

export function handle(page: Page, mapNumber: number, pos: 'move' | 'topRight' | 'bottomRight' | 'bottomLeft' | 'topLeft' | 'duplicate' | 'delete' | 'add' | 'moveUp' | 'moveDown' | 'splitHorizontal' | 'splitVertical'): Locator {
    return page.locator(`${map(mapNumber)} [data-test="${pos}"]`)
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

export function enabledButton(page: Page, text: string): Locator {
    return page.locator('button:not(:disabled)', { hasText: new RegExp(`^${text}$`) })
}

// MapLibre pans on mouse events, which `pointerDrag` doesn't send
export async function mouseDrag(page: Page, locator: Locator, offset: { x: number, y: number }, deltaX: number, deltaY: number): Promise<void> {
    const box = (await locator.boundingBox())!
    const start = { x: box.x + offset.x, y: box.y + offset.y }
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    // The reference screenshots were taken with drags that stopped at the viewport's edge
    const viewport = page.viewportSize()!
    const end = {
        x: Math.min(Math.max(start.x + deltaX, 0), viewport.width - 1),
        y: Math.min(Math.max(start.y + deltaY, 0), viewport.height - 1),
    }
    await page.mouse.move(end.x, end.y, { steps: 20 })
    // MapLibre adds inertia from the moves in the last 160ms before the release
    await page.waitForTimeout(200)
    await page.mouse.up()
    // MapLibre only sees a release over the map. Otherwise the pan ends at the next move without a button.
    await page.mouse.move(start.x, start.y)
}

export async function wheel(page: Page, selector: string, deltaY: number, offset: { x: number, y: number }): Promise<void> {
    await page.evaluate(async ({ selector: mapSelector, deltaY: delta, offset: { x, y } }) => {
        const element = document.querySelector(`${mapSelector} .maplibregl-canvas-container`)!
        const elementRect = element.getBoundingClientRect()
        const eventLocation = {
            clientX: ((elementRect.left + elementRect.right) / 2) + x,
            clientY: ((elementRect.bottom + elementRect.top) / 2) + y,
        }
        // A drag that starts before the zoom animation ends would cut it short
        const mapObj = (window as unknown as TestWindow).testUtils.maps.get(document.querySelector(mapSelector)!.id)!
        const zoomEnded = mapObj.once('zoomend')
        // Magic constant simulates a scroll wheel so our events are processed properly
        element.dispatchEvent(new WheelEvent('wheel', { deltaY: delta * 4.000244140625, ...eventLocation }))
        await zoomEnded
    }, { selector, deltaY, offset })
}
