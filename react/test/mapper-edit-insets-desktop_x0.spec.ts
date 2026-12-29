import { expect, Page } from '@playwright/test'

import { TestWindow } from '../src/utils/TestUtils'

import { expectNoErrors, toggleCustomScript } from './editor_test_utils'
import { runTests } from './mapper-edit-insets'
import { editInsetsButton, enabledButton, handle, map, maps, mouseDrag, overlappingInsetsCode, pointerDrag, urlFromCode, wheel } from './mapper_test_utils'
import { downloadImage, loaded, test, urbanstatsFixture, waitForLoading } from './test_utils'

runTests('desktop', 0, 2)

function aspectRatio(page: Page): Promise<number> {
    return page.evaluate(() => {
        const rect = document.querySelector('#map-0')!.parentElement!.getBoundingClientRect()
        return rect.width / rect.height
    })
}

urbanstatsFixture('usa no basemap', urlFromCode('County', 'USA', `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    basemap=noBasemap()
)`), loaded, () => {
    test('accepting normalizes the screen bounds, which stay put while editing', async ({ page }, testInfo) => {
        await toggleCustomScript(page)

        const extent = (): Promise<{ left: number, right: number, top: number, bottom: number }> => page.evaluate(() => {
            const containerRect = document.querySelector('#map-0')!.parentElement!.getBoundingClientRect()
            const rects = Array.from(document.querySelectorAll('[id^="map-"]')).map(m => m.getBoundingClientRect())
            return {
                left: Math.min(...rects.map(r => (r.left - containerRect.left) / containerRect.width)),
                right: Math.max(...rects.map(r => (r.right - containerRect.left) / containerRect.width)),
                top: Math.min(...rects.map(r => (r.top - containerRect.top) / containerRect.height)),
                bottom: Math.max(...rects.map(r => (r.bottom - containerRect.top) / containerRect.height)),
            }
        })

        await editInsetsButton(page).click()
        await expect(handle(page, 1, 'delete')).toBeVisible()
        const initialAspectRatio = await aspectRatio(page)
        const expectAspectRatioHeld = async (): Promise<void> => {
            const current = await aspectRatio(page)
            expect(Math.abs(current - initialAspectRatio), `aspect ratio moved from ${initialAspectRatio} to ${current}`).toBeLessThan(0.01)
        }

        // Guam, and then Puerto Rico, which takes its index
        await handle(page, 1, 'delete').click()
        await expect(maps(page)).toHaveCount(4)
        await handle(page, 1, 'delete').click()
        await expect(maps(page)).toHaveCount(3)
        await expectAspectRatioHeld()

        // narrow the main map into a portrait frame, away from the top and right edges
        const fullWidth = (await page.locator(map(0)).boundingBox())!.width
        await pointerDrag(handle(page, 0, 'topRight'), -Math.round(fullWidth * 0.65), 50)
        await expectAspectRatioHeld()

        await page.locator(map(0)).hover()
        await wheel(page, map(0), -1000, { x: 0, y: 0 })
        await mouseDrag(page, page.locator(map(0)), { x: 50, y: 100 }, 300, -300)
        await wheel(page, map(0), -100, { x: 0, y: 0 })
        await mouseDrag(page, page.locator(map(0)), { x: 50, y: 100 }, 0, -50)
        await expectAspectRatioHeld()

        await enabledButton(page, 'Accept').click()
        await expect(enabledButton(page, 'Accept')).toHaveCount(0)

        const normalized = await extent()
        expect(normalized.left).toBeLessThan(0.01)
        expect(normalized.right).toBeGreaterThan(0.99)
        expect(normalized.top).toBeLessThan(0.01)
        expect(normalized.bottom).toBeGreaterThan(0.99)
        await expect(maps(page)).toHaveCount(3)

        await downloadImage(page, testInfo)
    })

    test('a zoom that starts as a drag ends is kept', async ({ page }) => {
        await toggleCustomScript(page)
        await editInsetsButton(page).click()
        await expect(handle(page, 0, 'add')).toBeVisible()
        await waitForLoading(page)

        const zoom = (): Promise<number> => page.evaluate(() => (window as unknown as TestWindow).testUtils.maps.get('map-0')!.getZoom())
        const initialZoom = await zoom()
        // Before React renders the bounds the drag saved
        await page.evaluate(() => {
            const mapObj = (window as unknown as TestWindow).testUtils.maps.get('map-0')!
            void mapObj.once('moveend', () => {
                const { left, top, width, height } = mapObj.getCanvas().getBoundingClientRect()
                mapObj.getCanvasContainer().dispatchEvent(new WheelEvent('wheel', { deltaY: -400.0244140625, clientX: left + width / 2, clientY: top + height / 2 }))
            })
        })
        await mouseDrag(page, page.locator(map(0)), { x: 50, y: 100 }, 50, 50)
        await expect.poll(async () => await zoom() - initialZoom).toBeCloseTo(0.5, 1)
    })

    test('splitting the main map duplicates its insets, which scale with the divider', async ({ page }) => {
        await toggleCustomScript(page)
        await waitForLoading(page)
        const viewedMaps = await maps(page).count()
        const viewedAspectRatio = await aspectRatio(page)
        await editInsetsButton(page).click()
        await expect(handle(page, 0, 'splitHorizontal')).toBeVisible()
        const editedMaps = await maps(page).count()
        await handle(page, 0, 'splitHorizontal').click()
        await expect(maps(page)).toHaveCount(editedMaps * 2)

        // The first main map, its last inset, and the second main map
        const widths = (): Promise<number[]> => page.evaluate(count => [0, count - 1, count].map(i => document.querySelector(`#map-${i}`)!.getBoundingClientRect().width), editedMaps)
        const [half, insetBefore] = await widths()
        await pointerDrag(page.locator('[data-test="splitDivider"]'), -Math.round(half / 2), 0)
        await waitForLoading(page)
        const [left, insetAfter, right] = await widths()
        expect(left / right).toBeGreaterThanOrEqual(0.3)
        expect(left / right).toBeLessThanOrEqual(0.36)
        expect(insetAfter / insetBefore).toBeGreaterThanOrEqual(0.45)
        expect(insetAfter / insetBefore).toBeLessThanOrEqual(0.55)

        await enabledButton(page, 'Accept').click()
        await expect(page.locator('input[value="Split Inset"]:not([inert] *)')).toHaveCount(1)
        await expect(maps(page)).toHaveCount(viewedMaps * 2)
        const ratio = await aspectRatio(page) / viewedAspectRatio
        expect(ratio).toBeGreaterThanOrEqual(0.98)
        expect(ratio).toBeLessThanOrEqual(1.02)
    })
})

urbanstatsFixture('overlapping insets', urlFromCode('County', 'USA', overlappingInsetsCode), loaded, () => {
    test('an inset covers the border of the inset under it in the export', async ({ page }, testInfo) => {
        await downloadImage(page, testInfo)
    })
})

const twoMainMapsCode = `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    basemap=noBasemap(),
    insets=constructInsets([
        constructInset(screenBounds={north: 1, east: 0.5, south: 0, west: 0}, mapBounds={north: 49.833, east: -97.5, south: 22.269, west: -130.026}, mainMap=true, name="West"),
        constructInset(screenBounds={north: 1, east: 1, south: 0, west: 0.5}, mapBounds={north: 49.833, east: -65.092, south: 22.269, west: -97.5}, mainMap=true, name="East"),
        constructInset(screenBounds={north: 0.4, east: 0.3, south: 0.1, west: 0.1}, mapBounds={north: 38.047, east: -121.37, south: 37.128, west: -122.766}, mainMap=false, name="Bay Area")
    ])
)`

urbanstatsFixture('two main maps', urlFromCode('County', 'USA', twoMainMapsCode), loaded, () => {
    // Deleting a main map takes its small insets with it, which only a cell of a split groups
    test('a main map can only be deleted alone in a cell of a split', async ({ page }) => {
        await toggleCustomScript(page)
        await editInsetsButton(page).click()
        await expect(page.locator('[data-test="add"]')).toHaveCount(2)
        await expect(page.locator('[data-test="delete"]')).toHaveCount(1)

        // Each cell gets both main maps
        await handle(page, 0, 'splitHorizontal').click()
        await expect(page.locator('[data-test="add"]')).toHaveCount(4)
        await expect(page.locator('[data-test="delete"]')).toHaveCount(2)
    })
})

const narrowSplitCode = `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    basemap=noBasemap(),
    insets=constructInsets([
        constructInset(screenBounds={north: 1, east: 1, south: 0, west: 0}, mapBounds={north: 49.833, east: -65.092, south: 22.269, west: -130.026}, mainMap=true, name="USA"),
        constructSplitInset([
            { insets: [constructInset(screenBounds={north: 1, east: 1, south: 0, west: 0}, mapBounds={north: 38.047, east: -121.37, south: 37.128, west: -122.766}, mainMap=false, name="Bay Area")], proportion: 1 },
            { insets: [constructInset(screenBounds={north: 1, east: 1, south: 0, west: 0}, mapBounds={north: 42.519, east: -70.812, south: 42.033, west: -71.413}, mainMap=false, name="Boston")], proportion: 1 }
        ], direction=splitHorizontal, screenBounds={north: 0.5, east: 0.11, south: 0.1, west: 0.1})
    ])
)`

urbanstatsFixture('narrow split', urlFromCode('County', 'USA', narrowSplitCode), loaded, () => {
    test('dragging the divider of a narrow split keeps both cells', async ({ page }) => {
        await toggleCustomScript(page)
        await editInsetsButton(page).click()
        await pointerDrag(page.locator('[data-test="splitDivider"]'), -50, 0)
        await enabledButton(page, 'Accept').click()
        await expect(enabledButton(page, 'Accept')).toHaveCount(0)
        await expectNoErrors(page)
        await expect(maps(page)).toHaveCount(3)
    })
})
