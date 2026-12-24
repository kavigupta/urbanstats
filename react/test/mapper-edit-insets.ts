import { ClientFunction, Selector } from 'testcafe'

import { TestWindow } from '../src/utils/TestUtils'

import { drag, editInsetsButton, handle, map, numMaps, toggleCustomScript } from './mapper-utils'
import { urlFromCode } from './mapper_test_shared'
import { screencap, urbanstatsFixture, waitForLoading, wheel } from './test_utils'

export function runTests(platform: 'desktop' | 'mobile', shard = 0, numShards = 1): void {
    urbanstatsFixture(`default map`, '/mapper.html', async (t) => {
        if (platform === 'mobile') {
            await t.resizeWindow(400, 800)
        }
    })

    interface Bounds { n: number, e: number, s: number, w: number }

    function bounds(mapNumber: number): Promise<Bounds | undefined> {
        const mapSelector = map(mapNumber)
        return ClientFunction(() => {
            const mapId = document.querySelector(mapSelector)?.id
            if (mapId === undefined) {
                return undefined
            }
            const mapObj = (window as unknown as TestWindow).testUtils.maps.get(mapId)!
            const latLon = mapObj.getBounds()
            return {
                n: Math.round(latLon.getNorth()),
                e: Math.round(latLon.getEast()),
                s: Math.round(latLon.getSouth()),
                w: Math.round(latLon.getWest()),
            }
        }, { dependencies: { mapSelector } })()
    }

    interface Rect { x: number, y: number, width: number, height: number }

    function frame(selector: string): Promise<Rect | undefined> {
        const map0 = map(0)
        return ClientFunction(() => {
            const map0Elem = document.querySelector(map0)
            const domElem = document.querySelector(selector)
            if (map0Elem === null || domElem === null) {
                return undefined
            }
            const map0Rect = map0Elem.getBoundingClientRect()
            const domRect = domElem.getBoundingClientRect()
            // Fudge Y since it's unstable
            return {
                x: Math.round(100 * (domRect.x - map0Rect.x) / map0Rect.width) / 100,
                y: Math.round(100 * (domRect.y - map0Rect.y) / map0Rect.height) / 100,
                width: Math.round(100 * domRect.width / map0Rect.width) / 100,
                height: Math.round(100 * domRect.height / map0Rect.height) / 100,
            }
        }, { dependencies: { selector, map0 } })()
    }

    type MapPositions = { frame: Rect | undefined, bounds: Bounds | undefined }[]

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

    let insetsEditIndex = 0

    function insetsEditTest(testFn: () => TestFn, { description, action, before, after, customInsetsAfterEdit }: {
        description: string
        action: (t: TestController) => Promise<void>
        before: MapPositions
        after: MapPositions
        customInsetsAfterEdit: number
    }): void {
        // Round robin rather than contiguous halves, so neither shard collects all the slow drags.
        if (insetsEditIndex++ % numShards !== shard) {
            return
        }
        for (const confirmation of ['Accept', 'Cancel'] as const) {
            testFn()(`${description} then ${confirmation}`, async (t) => {
                const check = async (positions: MapPositions): Promise<void> => {
                    let currentPositions
                    for (let iter = 0; iter < 3; iter++) {
                        currentPositions = await Promise.all(Array.from({ length: await numMaps() }).map(async (_, i) => ({ frame: await frame(map(i)), bounds: await bounds(i) })))
                        if (!mapPositionsEqual(currentPositions, positions)) {
                            console.warn('.')
                            await t.wait(1000)
                        }
                        else {
                            break
                        }
                    }
                    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion -- tsc disagrees
                    if (!mapPositionsEqual(currentPositions!, positions)) {
                        console.warn(currentPositions)
                        await t.expect(currentPositions).eql(positions) // Guaranteed to fail, so we get a print out
                    }
                }

                await check(before)
                await waitForLoading()
                await t.click(editInsetsButton)
                await check(before)
                await action(t)
                await check(after)
                await t.expect(Selector('button:not(:disabled)').withExactText('Accept').exists).ok()
                await t.pressKey('ctrl+z')
                await check(before)
                await t.expect(Selector('button:disabled').withExactText('Accept').exists).ok()
                await t.pressKey('ctrl+y')
                await check(after)
                await t.click(Selector('button:not(:disabled)').withExactText(confirmation))

                if (confirmation === 'Accept') {
                    await check(after)
                    await t.expect(Selector('input[value="Custom Inset"]:not([inert] *)').count).eql(customInsetsAfterEdit)
                }
                else {
                    await check(before)
                    await t.expect(Selector('input[value="Custom Inset"]:not([inert] *)').count).eql(0)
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
    const resize = 50

    insetsEditTest(() => test, {
        description: 'move frame',
        action: t => drag(t, handle(4, 'move'), move.x, move.y),
        before: defaultUSA,
        after: [...defaultUSA.slice(0, 4), {
            frame: platform === 'mobile'
                ? { ...defaultUSA[4].frame, x: 0.56, y: 0 }
                : { ...defaultUSA[4].frame, x: 0.18, y: 0.35 },
            bounds: defaultUSA[4].bounds,
        }],
        customInsetsAfterEdit: 1,
    })

    insetsEditTest(() => test, {
        description: 'resize frame',
        action: t => drag(t, handle(4, 'topRight'), resize, -resize),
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

    insetsEditTest(() => test, {
        description: 'move bounds',
        action: t => t.drag(map(0), 50, 50, { speed: 0.1, offsetX: 50, offsetY: 50 }),
        before: defaultUSA,
        after: [{
            ...defaultUSA[0],
            bounds: platform === 'mobile'
                ? { n: 56, e: -74, s: 31, w: -139 }
                : { n: 52, e: -68, s: 26, w: -133 },
        }, ...defaultUSA.slice(1)],
        customInsetsAfterEdit: 1,
    })

    insetsEditTest(() => test, {
        description: 'zoom bounds',
        action: t => wheel(t, map(3), -250, { x: 10, y: 10 }),
        before: defaultUSA,
        after: [...defaultUSA.slice(0, 3), { ...defaultUSA[3], bounds: { n: 23, e: -155, s: 20, w: -160 } }, ...defaultUSA.slice(4)],
        customInsetsAfterEdit: 1,
    })

    insetsEditTest(() => test, {
        description: 'delete',
        action: t => t.click(handle(1, 'delete')),
        before: defaultUSA,
        after: [...defaultUSA.slice(0, 1), ...defaultUSA.slice(2)],
        customInsetsAfterEdit: 0,
    })

    insetsEditTest(() => test, {
        description: 'duplicate',
        action: t => t.click(handle(1, 'duplicate')),
        before: defaultUSA,
        after: [...defaultUSA.slice(0, 2), { ...defaultUSA[1], frame: { ...defaultUSA[1].frame, x: 0.87, y: 0.72 } }, ...defaultUSA.slice(2)],
        customInsetsAfterEdit: 1,
    })

    insetsEditTest(() => test, {
        description: 'add',
        action: t => t.click(handle(0, 'add')),
        before: defaultUSA,
        after: [...defaultUSA, { ...defaultUSA[0], frame: { height: 0.5, width: 0.5, x: 0.25, y: 0.25 } }],
        customInsetsAfterEdit: 1,
    })

    insetsEditTest(() => test, {
        description: 'move down',
        action: t => t.click(handle(3, 'moveDown')),
        before: defaultUSA,
        after: [...defaultUSA.slice(0, 2), defaultUSA[3], defaultUSA[2], ...defaultUSA.slice(4)],
        customInsetsAfterEdit: 0,
    })

    insetsEditTest(() => test, {
        description: 'move up',
        action: t => t.click(handle(3, 'moveUp')),
        before: defaultUSA,
        after: [...defaultUSA.slice(0, 3), defaultUSA[4], defaultUSA[3], ...defaultUSA.slice(5)],
        customInsetsAfterEdit: 0,
    })

    // These don't participate in the round robin above, so they go to the last shard, which
    // the round robin leaves one insets edit lighter whenever the count is odd.
    if (shard !== numShards - 1) {
        return
    }

    test('no duplicate/delete on main', async (t) => {
        await t.click(editInsetsButton)
        await t.expect(Selector(handle(0, 'duplicate')).exists).notOk()
        await t.expect(Selector(handle(0, 'delete')).exists).notOk()
    })

    test('controls appear at their size, rather than growing into it', async (t) => {
        await ClientFunction(() => {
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
        })()
        await t.click(editInsetsButton)
        const add = Selector(handle(0, 'add'))
        await t.expect(add.exists).ok()
        const firstWidths = await ClientFunction(() => (window as unknown as { firstWidths: number[] }).firstWidths)()
        await t.expect(firstWidths.length).gt(0)
        await t.expect(firstWidths[0]).eql(await add.offsetWidth)
    })

    test('edit interface', async (t) => {
        await t.click(editInsetsButton)
        await screencap(t, { removeEntireMap: false })
    })

    const populationConditionCode = `
condition (population > 1000000)
cMap(data=density_pw_1km + density_aw, scale=linearScale(), ramp=rampUridis)
`

    const populationConditionUrl = urlFromCode('County', 'USA', populationConditionCode)
    urbanstatsFixture(`insets with population condition`, populationConditionUrl, async (t) => {
        if (platform === 'mobile') {
            await t.resizeWindow(400, 800)
        }
    })

    test('insets page with population condition', async (t) => {
        await toggleCustomScript(t)
        // The scale grows once the map computes, shifting the pencil mid-click
        await waitForLoading()
        await t.click(editInsetsButton)
        await screencap(t, { removeEntireMap: false })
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

    urbanstatsFixture(`medium inset`, urlFromCode('County', 'USA', mediumInsetCode), async (t) => {
        if (platform === 'mobile') {
            await t.resizeWindow(400, 800)
        }
    })

    // Small enough that the controls shrink on mobile
    test('an inset\'s buttons do not overlap each other', async (t) => {
        await toggleCustomScript(t)
        await t.click(editInsetsButton)
        const { count, overlaps } = await ClientFunction(() => {
            const rects = Array.from(document.querySelectorAll('#map-1 [role="button"]')).map(button => ({ name: button.getAttribute('data-test'), rect: button.getBoundingClientRect() }))
            return {
                count: rects.length,
                overlaps: rects.flatMap((a, i) => rects.slice(i + 1)
                    .filter(b => a.rect.left < b.rect.right && b.rect.left < a.rect.right && a.rect.top < b.rect.bottom && b.rect.top < a.rect.bottom)
                    .map(b => `${a.name} overlaps ${b.name}`)),
            }
        })()
        await t.expect(count).gt(2)
        await t.expect(overlaps).eql([])
    })
}
