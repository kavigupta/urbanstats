import { expect, Locator, Page } from '@playwright/test'

import { TestWindow } from '../src/utils/TestUtils'

import { urlFromCode } from './mapper_test_shared'
import { screencap, target, test, toggleCustomScript, urbanstatsFixture, waitForLoading } from './playwright_utils'

export function editInsetsButton(page: Page): Locator {
    return page.locator('button[data-test=edit-insets]')
}

export function maps(page: Page): Locator {
    return page.locator('[id^="map-"]')
}

export function map(n: number): string {
    return `[id^="map-${n}"]`
}

export function handle(page: Page, mapNumber: number, pos: 'move' | 'topRight' | 'bottomRight' | 'bottomLeft' | 'topLeft' | 'duplicate' | 'delete' | 'add' | 'moveUp' | 'moveDown' | 'splitHorizontal' | 'splitVertical'): Locator {
    return page.locator(`${map(mapNumber)} [data-test="${pos}"]`)
}

export function enabledButton(page: Page, text: string): Locator {
    return page.locator('button:not(:disabled)', { hasText: new RegExp(`^${text}$`) })
}

export async function drag(locator: Locator, deltaX: number, deltaY: number): Promise<void> {
    const box = (await locator.boundingBox())!
    const downEvent = { pointerId: 1, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }
    const upEvent = { ...downEvent, clientX: downEvent.clientX + deltaX, clientY: downEvent.clientY + deltaY }
    await locator.dispatchEvent('pointerdown', downEvent)
    await locator.dispatchEvent('pointermove', upEvent)
    await locator.dispatchEvent('pointerup', upEvent)
}

// MapLibre pans on mouse events, which `drag` doesn't send
export async function mouseDrag(page: Page, locator: Locator, offset: { x: number, y: number }, deltaX: number, deltaY: number): Promise<void> {
    const box = (await locator.boundingBox())!
    await page.mouse.move(box.x + offset.x, box.y + offset.y)
    await page.mouse.down()
    await page.mouse.move(box.x + offset.x + deltaX, box.y + offset.y + deltaY, { steps: 20 })
    await page.mouse.up()
}

export async function wheel(page: Page, selector: string, deltaY: number, offset: { x: number, y: number }): Promise<void> {
    await page.evaluate(({ selector: mapSelector, deltaY: delta, offset: { x, y } }) => {
        const element = document.querySelector(`${mapSelector} .maplibregl-canvas-container`)!
        const elementRect = element.getBoundingClientRect()
        const eventLocation = {
            clientX: ((elementRect.left + elementRect.right) / 2) + x,
            clientY: ((elementRect.bottom + elementRect.top) / 2) + y,
        }
        // Magic constant simulates a scroll wheel so our events are processed properly
        element.dispatchEvent(new WheelEvent('wheel', { deltaY: delta * 4.000244140625, ...eventLocation }))
    }, { selector, deltaY, offset })
}

export function runTests(platform: 'desktop' | 'mobile', shard = 0, numShards = 1): void {
    const resize = async (page: Page): Promise<void> => {
        if (platform === 'mobile') {
            await page.setViewportSize({ width: 400, height: 800 })
        }
    }

    const fixtureOptions = {
        beforeEach: async (page: Page) => {
            await waitForLoading(page)
            await resize(page)
        },
    }

    interface Bounds { n: number, e: number, s: number, w: number }
    interface Rect { x: number, y: number, width: number, height: number }
    type MapPositions = { frame: Rect | undefined, bounds: Bounds | undefined }[]

    function mapPositions(page: Page): Promise<MapPositions> {
        return page.evaluate(() => {
            const mapSelector = (n: number): string => `[id^="map-${n}"]`
            const map0Elem = document.querySelector(mapSelector(0))
            return Array.from({ length: document.querySelectorAll('[id^="map-"]').length }, (_, i) => {
                const domElem = document.querySelector(mapSelector(i))
                let frame: Rect | undefined
                if (map0Elem !== null && domElem !== null) {
                    const map0Rect = map0Elem.getBoundingClientRect()
                    const domRect = domElem.getBoundingClientRect()
                    // Fudge Y since it's unstable
                    frame = {
                        x: Math.round(100 * (domRect.x - map0Rect.x) / map0Rect.width) / 100,
                        y: Math.round(100 * (domRect.y - map0Rect.y) / map0Rect.height) / 100,
                        width: Math.round(100 * domRect.width / map0Rect.width) / 100,
                        height: Math.round(100 * domRect.height / map0Rect.height) / 100,
                    }
                }
                let bounds: Bounds | undefined
                // A map can mount before it registers
                const latLon = domElem === null ? undefined : (window as unknown as TestWindow).testUtils.maps.get(domElem.id)?.getBounds()
                if (latLon !== undefined) {
                    bounds = {
                        n: Math.round(latLon.getNorth()),
                        e: Math.round(latLon.getEast()),
                        s: Math.round(latLon.getSouth()),
                        w: Math.round(latLon.getWest()),
                    }
                }
                return { frame, bounds }
            })
        })
    }

    function mapPositionsEqual(a: MapPositions, b: MapPositions): boolean {
        const frameThreshold = 0.015
        const boundsThreshold = 1.5

        if (a.length !== b.length) {
            return false
        }

        return a.every((aMap, i) => {
            const bMap = b[i]
            return (['x', 'y', 'width', 'height'] as const).every(key =>
                aMap.frame !== undefined && bMap.frame !== undefined
                && Math.abs(aMap.frame[key] - bMap.frame[key]) < frameThreshold,
            )
            && (['n', 'e', 's', 'w'] as const).every(key =>
                aMap.bounds !== undefined && bMap.bounds !== undefined
                && Math.abs(aMap.bounds[key] - bMap.bounds[key]) < boundsThreshold,
            )
        })
    }

    // Polls for positions within the thresholds, and shows the last positions read if it times out
    async function check(page: Page, positions: MapPositions): Promise<void> {
        await expect.poll(async () => {
            const current = await mapPositions(page)
            return mapPositionsEqual(current, positions) ? positions : current
        }).toEqual(positions)
    }

    const customInsets = (page: Page): Locator => page.locator('input[value="Custom Inset"]:not([inert] *)')

    let insetsEditIndex = 0

    function insetsEditTest(testFn: typeof test.only, { description, action, before, after, customInsetsAfterEdit }: {
        description: string
        action: (page: Page) => Promise<void>
        before: MapPositions
        after: MapPositions
        customInsetsAfterEdit: number
    }): void {
        // Round robin rather than contiguous halves, so neither shard collects all the slow drags.
        if (insetsEditIndex++ % numShards !== shard) {
            return
        }
        for (const confirmation of ['Accept', 'Cancel'] as const) {
            testFn(`${description} then ${confirmation}`, async ({ page }) => {
                await check(page, before)
                await waitForLoading(page)
                await editInsetsButton(page).click()
                await check(page, before)
                await action(page)
                await check(page, after)
                await expect(enabledButton(page, 'Accept')).toBeVisible()
                await page.keyboard.press('Control+z')
                await check(page, before)
                await expect(page.locator('button:disabled', { hasText: /^Accept$/ })).toBeVisible()
                await page.keyboard.press('Control+y')
                await check(page, after)
                await enabledButton(page, confirmation).click()
                // The maps remount, and can take longer than `check` polls for to lay out on a busy machine
                await waitForLoading(page)

                if (confirmation === 'Accept') {
                    await check(page, after)
                    await expect(customInsets(page)).toHaveCount(customInsetsAfterEdit)
                }
                else {
                    await check(page, before)
                    await expect(customInsets(page)).toHaveCount(0)
                }
            })
        }
    }

    const defaultUSA = [
        {
            frame: { x: 0, y: 0, width: 1, height: 1 },
            bounds: { n: 50, e: -65, s: 23, w: -130 },
        },
        {
            frame: { x: 0.92, y: 0.67, width: 0.08, height: 0.20 },
            bounds: { n: 14, e: 145, s: 13, w: 144 },
        },
        {
            frame: { x: 0.84, y: 0.86, width: 0.16, height: 0.14 },
            bounds: { n: 19, e: -64, s: 17, w: -68 },
        },
        {
            frame: { x: 0.16, y: 0.83, width: 0.16, height: 0.17 },
            bounds: { n: 23, e: -153, s: 18, w: -162 },
        },
        {
            frame: { x: 0, y: 0.69, width: 0.16, height: 0.31 },
            bounds: { n: 72, e: -127, s: 51, w: -172 },
        },
    ]

    const move = { x: 200, y: -200 }
    const resizeBy = 50

    // Accepting the editor or toggling the custom script remounts the maps, which only get distinct labels for the accessibility check once they load
    test.afterEach(async ({ page }) => {
        await waitForLoading(page)
    })

    urbanstatsFixture(`default map`, `${target}/mapper.html`, fixtureOptions, () => {
        insetsEditTest(test, {
            description: 'move frame',
            action: page => drag(handle(page, 4, 'move'), move.x, move.y),
            before: defaultUSA,
            after: [...defaultUSA.slice(0, 4), {
                frame: platform === 'mobile'
                    ? { ...defaultUSA[4].frame, x: 0.56, y: 0 }
                    : { ...defaultUSA[4].frame, x: 0.18, y: 0.35 },
                bounds: defaultUSA[4].bounds,
            }],
            customInsetsAfterEdit: 1,
        })

        insetsEditTest(test, {
            description: 'resize frame',
            action: page => drag(handle(page, 4, 'topRight'), resizeBy, -resizeBy),
            before: defaultUSA,
            after: [...defaultUSA.slice(0, 4), {
                frame: platform === 'mobile'
                    ? {
                            x: defaultUSA[4].frame.x,
                            y: 0.43,
                            width: 0.3,
                            height: 0.57,
                        }
                    : {
                            x: defaultUSA[4].frame.x,
                            y: 0.6,
                            width: 0.21,
                            height: 0.4,
                        },
                bounds: { n: 72, e: -126, s: 51, w: -172 },
            }],
            customInsetsAfterEdit: 1,
        })

        insetsEditTest(test, {
            description: 'move bounds',
            action: page => mouseDrag(page, page.locator(map(0)), { x: 50, y: 50 }, 50, 50),
            before: defaultUSA,
            after: [{
                ...defaultUSA[0],
                bounds: platform === 'mobile'
                    ? { n: 56, e: -74, s: 31, w: -139 }
                    : { n: 52, e: -68, s: 26, w: -133 },
            }, ...defaultUSA.slice(1)],
            customInsetsAfterEdit: 1,
        })

        insetsEditTest(test, {
            description: 'zoom bounds',
            action: page => wheel(page, map(3), -250, { x: 10, y: 10 }),
            before: defaultUSA,
            after: [...defaultUSA.slice(0, 3), { ...defaultUSA[3], bounds: { n: 23, e: -155, s: 20, w: -160 } }, ...defaultUSA.slice(4)],
            customInsetsAfterEdit: 1,
        })

        insetsEditTest(test, {
            description: 'delete',
            action: page => handle(page, 1, 'delete').click(),
            before: defaultUSA,
            after: [...defaultUSA.slice(0, 1), ...defaultUSA.slice(2)],
            customInsetsAfterEdit: 0,
        })

        insetsEditTest(test, {
            description: 'duplicate',
            action: page => handle(page, 1, 'duplicate').click(),
            before: defaultUSA,
            after: [...defaultUSA.slice(0, 2), { ...defaultUSA[1], frame: { ...defaultUSA[1].frame, x: 0.87, y: 0.72 } }, ...defaultUSA.slice(2)],
            customInsetsAfterEdit: 1,
        })

        insetsEditTest(test, {
            description: 'add',
            action: page => handle(page, 0, 'add').click(),
            before: defaultUSA,
            after: [...defaultUSA, { ...defaultUSA[0], frame: { height: 0.5, width: 0.5, x: 0.25, y: 0.25 } }],
            customInsetsAfterEdit: 1,
        })

        insetsEditTest(test, {
            description: 'move down',
            action: page => handle(page, 3, 'moveDown').click(),
            before: defaultUSA,
            after: [...defaultUSA.slice(0, 2), defaultUSA[3], defaultUSA[2], ...defaultUSA.slice(4)],
            customInsetsAfterEdit: 0,
        })

        insetsEditTest(test, {
            description: 'move up',
            action: page => handle(page, 3, 'moveUp').click(),
            before: defaultUSA,
            after: [...defaultUSA.slice(0, 3), defaultUSA[4], defaultUSA[3], ...defaultUSA.slice(5)],
            customInsetsAfterEdit: 0,
        })

        // These don't participate in the round robin above, so they go to the last shard, which
        // the round robin leaves one insets edit lighter whenever the count is odd.
        if (shard !== numShards - 1) {
            return
        }

        test('no duplicate/delete on main', async ({ page }) => {
            await editInsetsButton(page).click()
            // So the absence checks below don't pass on a page whose controls haven't rendered
            await expect(handle(page, 0, 'add')).toBeVisible()
            await expect(handle(page, 0, 'duplicate')).toHaveCount(0)
            await expect(handle(page, 0, 'delete')).toHaveCount(0)
        })

        test('controls appear at their size, rather than growing into it', async ({ page }) => {
            await page.evaluate(() => {
                const firstWidths: number[] = [];
                (window as unknown as { firstWidths: number[] }).firstWidths = firstWidths
                new MutationObserver((records) => {
                    for (const added of records.flatMap(record => Array.from(record.addedNodes))) {
                        if (added instanceof HTMLElement) {
                            for (const button of [added, ...Array.from(added.querySelectorAll<HTMLElement>('[data-test="add"]'))].filter(e => e.getAttribute('data-test') === 'add')) {
                                // Layout width, unlike the on screen width, ignores the canvas scaling to fit the page
                                firstWidths.push(button.offsetWidth)
                            }
                        }
                    }
                }).observe(document.body, { childList: true, subtree: true })
            })
            await editInsetsButton(page).click()
            const add = handle(page, 0, 'add')
            await expect(add).toBeAttached()
            const firstWidths = await page.evaluate(() => (window as unknown as { firstWidths: number[] }).firstWidths)
            expect(firstWidths.length).toBeGreaterThan(0)
            expect(firstWidths[0]).toBe(await add.evaluate((element: HTMLElement) => element.offsetWidth))
        })

        test('edit interface', async ({ page }, testInfo) => {
            await editInsetsButton(page).click()
            await screencap(page, testInfo, { removeEntireMap: false })
        })
    })

    if (shard !== numShards - 1) {
        return
    }

    const populationConditionCode = `
condition (population > 1000000)
cMap(data=density_pw_1km + density_aw, scale=linearScale(), ramp=rampUridis)
`

    urbanstatsFixture(`insets with population condition`, urlFromCode('County', 'USA', populationConditionCode), fixtureOptions, () => {
        test('insets page with population condition', async ({ page }, testInfo) => {
            await toggleCustomScript(page)
            // The scale grows once the map computes, shifting the pencil mid-click
            await waitForLoading(page)
            await editInsetsButton(page).click()
            await screencap(page, testInfo, { removeEntireMap: false })
        })
    })

    const mediumInsetCode = `cMap(
    data=density_pw_1km,
    scale=linearScale(),
    ramp=rampUridis,
    insets=constructInsets([
        constructInset(screenBounds={north: 1, east: 1, south: 0, west: 0}, mapBounds={north: 49.833, east: -65.092, south: 22.269, west: -130.026}, mainMap=true, name="USA"),
        constructInset(screenBounds={north: 0.245, east: 0.19, south: 0.05, west: 0.05}, mapBounds={north: 38.047, east: -121.37, south: 37.128, west: -122.766}, mainMap=false, name="Bay Area")
    ])
)`

    urbanstatsFixture(`medium inset`, urlFromCode('County', 'USA', mediumInsetCode), fixtureOptions, () => {
        // Small enough that the controls shrink on mobile
        test('an inset\'s buttons do not overlap each other', async ({ page }) => {
            await toggleCustomScript(page)
            await editInsetsButton(page).click()
            await expect(page.locator('#map-1 [role="button"]').first()).toBeVisible()
            const { count, overlaps } = await page.evaluate(() => {
                const rects = Array.from(document.querySelectorAll('#map-1 [role="button"]')).map(button => ({ name: button.getAttribute('data-test'), rect: button.getBoundingClientRect() }))
                return {
                    count: rects.length,
                    overlaps: rects.flatMap((a, i) => rects.slice(i + 1)
                        .filter(b => a.rect.left < b.rect.right && b.rect.left < a.rect.right && a.rect.top < b.rect.bottom && b.rect.top < a.rect.bottom)
                        .map(b => `${a.name} overlaps ${b.name}`)),
                }
            })
            expect(count).toBeGreaterThan(2)
            expect(overlaps).toEqual([])
        })
    })
}
