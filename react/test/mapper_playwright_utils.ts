import fs from 'fs'

import { Locator, Page, TestInfo } from '@playwright/test'

import { urlFromCode } from './mapper_test_shared'
import { download, saveImage, test, urbanstatsFixture, waitForLoading, waitForMapsToRender } from './playwright_utils'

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

export async function pointerDrag(locator: Locator, deltaX: number, deltaY: number): Promise<void> {
    const box = (await locator.boundingBox())!
    const downEvent = { pointerId: 1, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }
    const upEvent = { ...downEvent, clientX: downEvent.clientX + deltaX, clientY: downEvent.clientY + deltaY }
    await locator.dispatchEvent('pointerdown', downEvent)
    await locator.dispatchEvent('pointermove', upEvent)
    await locator.dispatchEvent('pointerup', upEvent)
}
