import { gzipSync } from 'zlib'

import { expect, Locator, Page, TestInfo } from '@playwright/test'
import xmlFormat from 'xml-formatter'

import { checkTextboxes, comparisonPage, downloadHistogram, downloadImage, expectLocationWithoutSettings, saveSnapshot, screencap, target, test, urbanstatsFixture, waitForLoading, waitForSelectedSearchResult } from './playwright_utils'

const upperSGV = 'Upper San Gabriel Valley CCD [CCD], Los Angeles County, California, USA'
const pasadena = 'Pasadena CCD [CCD], Los Angeles County, California, USA'
const swSGV = 'Southwest San Gabriel Valley CCD [CCD], Los Angeles County, California, USA'

const pasadenaArticle = `${target}/article.html?longname=Pasadena+CCD+%5BCCD%5D%2C+Los+Angeles+County%2C+California%2C+USA`

function histogramPanel(page: Page): Locator {
    return page.locator('.histogram-svg-panel')
}

function pinnedTip(page: Page): Locator {
    return page.locator('.histogram-svg-panel g.plot-pinned-tip')
}

async function saveHistogram(page: Page, testInfo: TestInfo, name: string): Promise<void> {
    const output = await histogramPanel(page).first().innerHTML()
    saveSnapshot(testInfo, `${name}.xml.gz`, gzipSync(xmlFormat(output)))
}

async function selectHistogramType(page: Page, type: 'Line (cumulative)' | 'Bar'): Promise<void> {
    const select = page.locator('[data-test-id=histogram_type]')
    // selectOption doesn't focus the dropdown as a user's click does, and the screenshots show its focus ring
    await select.focus()
    await select.selectOption({ label: type })
}

async function searchForRegionToAdd(page: Page, name: string): Promise<void> {
    await page.locator('input[placeholder="Add region..."]').fill(name)
    await waitForSelectedSearchResult(page)
}

/** Sends both ends of the gesture from the same call in the page, so that a tap here is as quick as a real one. */
async function touchPlot(page: Page, { x, y, dy = 0, hold = 0 }: { x: number, y: number, dy?: number, hold?: number }): Promise<void> {
    await histogramPanel(page).evaluate(async (panel, touch) => {
        const rect = panel.getBoundingClientRect()
        const send = (type: string, offsetY: number): void => {
            panel.dispatchEvent(new PointerEvent(type, {
                pointerType: 'touch',
                pointerId: 2,
                isPrimary: true,
                bubbles: true,
                clientX: rect.left + touch.x,
                clientY: rect.top + offsetY,
            }))
        }
        send('pointerdown', touch.y)
        await new Promise(resolve => setTimeout(resolve, touch.hold))
        send('pointerup', touch.y + touch.dy)
    }, { x, y, dy, hold })
}

/** Checks that a tooltip stays clear of the highest gridline and the legend. `tipGroup` is the hover or pinned tip. */
async function expectTooltipBelowFrameTopAndLegend(page: Page, tipGroup: string): Promise<void> {
    // the leader is drawn a frame after the tooltip, so this is also what waits for the tooltip to
    // have settled into its final place before it gets measured
    await expect(histogramPanel(page).locator(`${tipGroup} > path`), 'a tooltip moved off its point is joined back to it by a leader').toBeAttached()

    const { tooltipTop, frameTop, overlapsLegend } = await histogramPanel(page).evaluate((panel, group) => {
        // the tooltip proper is the mark group's child; the leader back to its point is a sibling of it
        const tooltip = panel.querySelector(`${group} > g`)!.getBoundingClientRect()
        const legend = panel.querySelector('[data-test-id=plot_legend]')!.getBoundingClientRect()
        const gridlines = Array.from(panel.querySelectorAll('g[aria-label="y-grid"] line'))
        return {
            tooltipTop: tooltip.top,
            frameTop: Math.min(...gridlines.map(line => line.getBoundingClientRect().top)),
            overlapsLegend: tooltip.left < legend.right && legend.left < tooltip.right
            && tooltip.top < legend.bottom && legend.top < tooltip.bottom,
        }
    }, tipGroup)
    expect(tooltipTop, 'the tooltip hangs below its point rather than across the top of the frame').toBeGreaterThanOrEqual(frameTop - 1)
    expect(overlapsLegend, 'the tooltip is dropped past the legend rather than drawn onto it').toBe(false)
}

// Pinned tooltips survive the mouse leaving, appear in downloads, and clear on navigation.
urbanstatsFixture('histogram pinned tooltip', `${target}/article.html?longname=Germany&universe=world`, { beforeEach: waitForLoading }, () => {
    test('histogram-pinned-tooltip', async ({ page }, testInfo) => {
        const toggle = page.locator('.expand-toggle').first()
        const panel = histogramPanel(page)
        const dismissPinnedTip = page.locator('[data-test-id=dismiss_pinned_tooltip]')

        await toggle.click()
        await expect(panel).toBeVisible()
        await expect(pinnedTip(page), 'no tooltip is pinned until one is clicked').toHaveCount(0)

        await panel.click({ position: { x: 500, y: 200 } })
        await expect(pinnedTip(page), 'clicking the chart pins the pointed-at tooltip').toHaveCount(1)
        await expect(pinnedTip(page).locator('tspan', { hasText: /^.?Density: / }), 'pinned tooltip shows the density it is pinned to').toBeVisible()
        await expect(dismissPinnedTip, 'pinned tooltip has a dismiss button').toBeVisible()

        // the pin is what distinguishes this from the hover tooltip: moving off the chart, and even
        // clicking elsewhere on the page, leaves it in place
        await page.mouse.move(0, 0)
        await expect(page.locator('g.plot-pointer-tip tspan'), 'the hover tooltip goes when the pointer leaves the chart').toHaveCount(0)
        await expect(pinnedTip(page), 'pinned tooltip outlives the pointer leaving the chart').toHaveCount(1)
        await toggle.click()
        await expect(panel).toHaveCount(0)
        await toggle.click()
        await expect(panel).toBeVisible()
        await expect(pinnedTip(page), 'collapsing the plot discards the pin along with the plot').toHaveCount(0)

        await panel.click({ position: { x: 500, y: 200 } })
        await expect(pinnedTip(page)).toHaveCount(1)
        // pins accumulate rather than replacing each other
        await panel.click({ position: { x: 250, y: 200 } })
        await expect(pinnedTip(page), 'a second click pins a second tooltip').toHaveCount(2)
        await screencap(page, testInfo)
        // the point of all this: the tooltips are part of the plot we re-render for the download
        await downloadHistogram(page, testInfo, 0)

        await dismissPinnedTip.first().click()
        await expect(pinnedTip(page), 'a dismiss button unpins only its own tooltip').toHaveCount(1)
        await dismissPinnedTip.click()
        await expect(pinnedTip(page), 'the dismiss button unpins the tooltip').toHaveCount(0)
    })

    // A touch that lands on the chart is usually the start of a scroll down the page, so a touch pins
    // only once it lifts, and only if it was a tap.
    test('histogram-pinned-tooltip-touch', async ({ page }) => {
        await page.locator('.expand-toggle').first().click()
        // stands in for the pointerenter that precedes a real touch, which is what tells the plot which
        // point is being touched
        await histogramPanel(page).hover({ position: { x: 500, y: 200 } })

        await touchPlot(page, { x: 500, y: 200, dy: -40 })
        await expect(pinnedTip(page), 'a touch that drags off, as a scroll does, pins nothing').toHaveCount(0)
        await touchPlot(page, { x: 500, y: 200, hold: 700 })
        await expect(pinnedTip(page), 'a touch held down pins nothing').toHaveCount(0)
        await touchPlot(page, { x: 500, y: 200 })
        await expect(pinnedTip(page), 'a tap pins the touched tooltip').toHaveCount(1)

        await expect(histogramPanel(page), 'a drag across the plot moves the tooltip rather than scrolling the page').toHaveCSS('touch-action', 'pan-y')
    })

    // pins are per-plot component state, so several graphs on a page each keep their own set, and each
    // graph carries only its own into the image it exports
    test('histogram-pinned-tooltip-multiple-graphs', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Other Density Metrics'])
        const toggles = page.locator('.expand-toggle')
        await expect(toggles.nth(1), 'this test needs more than one graph on the page').toBeVisible()
        const count = await toggles.count()
        for (let i = 0; i < count; i++) {
            await toggles.nth(i).click()
        }
        await expect(histogramPanel(page)).toHaveCount(count)

        const firstPanel = histogramPanel(page).nth(0)
        const secondPanel = histogramPanel(page).nth(1)
        await firstPanel.click({ position: { x: 400, y: 200 } })
        await firstPanel.click({ position: { x: 650, y: 200 } })
        await secondPanel.click({ position: { x: 500, y: 200 } })
        await expect(firstPanel.locator('g.plot-pinned-tip'), 'both pins land on the graph they were clicked on').toHaveCount(2)
        await expect(secondPanel.locator('g.plot-pinned-tip'), 'a pin on one graph does not show up on another').toHaveCount(1)

        await screencap(page, testInfo)
        // the whole-page export and each graph's own export both draw the pins they contain
        await downloadImage(page, testInfo)
        await downloadHistogram(page, testInfo, 0)
        await downloadHistogram(page, testInfo, 1)
    })

    test('histogram-pinned-tooltip-cleared-by-navigation', async ({ page }) => {
        await page.locator('.expand-toggle').first().click()
        await histogramPanel(page).click({ position: { x: 500, y: 200 } })
        await expect(pinnedTip(page)).toHaveCount(1)

        await page.goto(`${target}/article.html?longname=France&universe=world`)
        await waitForLoading(page)
        await expect(histogramPanel(page), 'the expanded state itself is a setting, so it persists').toBeVisible()
        await expect(pinnedTip(page), 'the pin is not persistent state, and does not survive a navigation').toHaveCount(0)
    })
})

// A cumulative relative histogram starts at 100%, where Plot would draw a tall tooltip under the
// settings bar (#2083). It belongs below its point and the legend.
urbanstatsFixture('tooltip against the top of the frame', comparisonPage(['China', 'USA', 'Japan', 'Indonesia']), { beforeEach: waitForLoading }, () => {
    test('histogram-tooltip-top-of-frame', async ({ page }, testInfo) => {
        // the GHS-POP row, since it is the one every country has data for -- the census rows would
        // leave a single series, and a lone series draws no legend to run into
        await page.locator('[aria-label="Expand PW Density (r=1km) [GHS-POP]"]').click()
        await expect(page.locator('[data-test-id=histogram_relative]'), 'relative histograms are on by default, which is what puts the left of the curve at 100%').toBeChecked()
        await selectHistogramType(page, 'Line (cumulative)')

        // the left of the curve is both the top of the frame and its left edge, so the tooltip has
        // nowhere to go but down and to the right
        await histogramPanel(page).hover({ position: { x: 150, y: 200 } })
        await expectTooltipBelowFrameTopAndLegend(page, 'g.plot-pointer-tip')

        // fullPage would hover the corner of the page first, which would take the tooltip away with it
        await screencap(page, testInfo, { fullPage: false, locator: histogramPanel(page) })
        // screencap's preparation has once left the tooltip without its box; fail rather than keep that capture
        await expect(histogramPanel(page).locator('g.plot-pointer-tip tspan', { hasText: /Indonesia: [\d.]+%$/ })).toBeVisible()
    })
})

// the same, pinned, which outlives the pointer and so can go in a full-page screenshot and the download
urbanstatsFixture('pinned tooltip against the top of the frame', comparisonPage(['Canada', 'USA', 'Mexico', 'Germany']), { beforeEach: waitForLoading }, () => {
    test('histogram-pinned-tooltip-top-of-frame', async ({ page }, testInfo) => {
        await page.locator('.expand-toggle').first().click()
        await expect(page.locator('[data-test-id=histogram_relative]'), 'relative histograms are on by default, which is what puts the left of the curve at 100%').toBeChecked()
        await selectHistogramType(page, 'Line (cumulative)')

        // the left of the curve is both the top of the frame and its left edge, so the tooltip has
        // nowhere to go but down and to the right
        await histogramPanel(page).click({ position: { x: 150, y: 200 } })
        await expect(pinnedTip(page), 'clicking the left of the curve pins a tooltip').toHaveCount(1)
        await expectTooltipBelowFrameTopAndLegend(page, 'g.plot-pinned-tip')

        await screencap(page, testInfo)
        await downloadHistogram(page, testInfo, 0)
    })
})

urbanstatsFixture('comparison ordering test', `${target}/comparison.html?longnames=%5B%22USA%22%2C%22United+Kingdom%22%5D`, { beforeEach: waitForLoading }, () => {
    test('histogram-ordering', async ({ page }, testInfo) => {
        await expect(page.locator('.expand-toggle')).toHaveCount(2)
        await page.locator('.expand-toggle').nth(1).click()
        await screencap(page, testInfo)
        await saveHistogram(page, testInfo, 'histogram-ordering')
    })
})

urbanstatsFixture('bar histogram test', `${target}/article.html?longname=Santa+Clarita+city%2C+California%2C+USA&s=6TunChoK92PzC9tD`, { beforeEach: waitForLoading }, () => {
    test('histogram-bar', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('bar histogram comparison test', `${target}/comparison.html?longnames=%5B"China"%2C"USA"%5D&s=2EoPvrZ42dy2gxh`, { beforeEach: waitForLoading }, () => {
    test('histogram-bar-comparison', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })

    test('histogram-bar-comparison-search', async ({ page }, testInfo) => {
        await page.locator('#searchbox').nth(1).fill('Cal')
        await waitForSelectedSearchResult(page)
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('histogram axis labels not clipped', `${target}/comparison.html?longnames=%5B%22Canada%22%2C%22USA%22%2C%22Mexico%22%2C%22Germany%22%5D&s=879GMNZfJ19PW2KpGDBZj`, { beforeEach: waitForLoading }, () => {
    test('histogram-axis-labels-not-clipped', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('scrolling transpose comparison', `${target}/comparison.html?longnames=%5B%22Santa+Clarita+city%2C+California%2C+USA%22%2C%22Santa+Clara+city%2C+California%2C+USA%22%2C%22Boston+city%2C+Massachusetts%2C+USA%22%2C%22San+Francisco+city%2C+California%2C+USA%22%2C%22Denver+city%2C+Colorado%2C+USA%22%5D&s=SAaYfgWFPJQ2WHM3`, { beforeEach: waitForLoading }, () => {
    test('histogram-transpose-download', async ({ page }, testInfo) => {
        await downloadHistogram(page, testInfo, 0)
    })
})

urbanstatsFixture('transpose histograms', `${target}/comparison.html?longnames=%5B"China"%2C"USA"%2C"Japan"%2C"Indonesia"%5D&s=2EoPvrZ42d9b5wf`, { beforeEach: waitForLoading }, () => {
    test('transpose-histograms', async ({ page }, testInfo) => {
        const relative = page.locator('[data-test-id=histogram_relative]')

        await screencap(page, testInfo)

        await relative.click()

        await screencap(page, testInfo)

        await selectHistogramType(page, 'Line (cumulative)')

        await screencap(page, testInfo)

        await relative.click()

        await screencap(page, testInfo)

        await selectHistogramType(page, 'Bar')

        await screencap(page, testInfo)

        await relative.click()

        await screencap(page, testInfo)
    })
})

urbanstatsFixture('histogram add region test', comparisonPage([upperSGV, pasadena]), { beforeEach: waitForLoading }, () => {
    test('histogram-add-region-search-works', async ({ page }, testInfo) => {
        await page.locator('.expand-toggle').click()

        await page.locator('img[src="/add.png"]').click()
        await screencap(page, testInfo)

        await searchForRegionToAdd(page, 'Southwest San Gabriel Valley CCD')
        await screencap(page, testInfo)

        await page.keyboard.press('Enter')

        await expectLocationWithoutSettings(page, comparisonPage([upperSGV, pasadena, swSGV]))
    })
})

urbanstatsFixture('histogram add region test starting from article', pasadenaArticle, { beforeEach: waitForLoading }, () => {
    test('histogram-add-region-search-works-from-article', async ({ page }) => {
        await page.locator('.expand-toggle').click()

        await page.locator('img[src="/add.png"]').click()
        await searchForRegionToAdd(page, 'Southwest San Gabriel Valley CCD')
        await page.keyboard.press('Enter')

        await expectLocationWithoutSettings(page, comparisonPage([pasadena, swSGV]))
    })
})

urbanstatsFixture('histogram add region test with multiple years', pasadenaArticle, { beforeEach: waitForLoading }, () => {
    test('histogram-add-region-multiple-years', async ({ page }) => {
        // Enable multiple years to create subseries
        await checkTextboxes(page, ['2020', '2010'])

        await page.locator('.expand-toggle').first().click()

        await page.locator('img[src="/add.png"]').click()
        await searchForRegionToAdd(page, 'Upper San Gabriel Valley CCD')
        await page.keyboard.press('Enter')

        await expectLocationWithoutSettings(page, comparisonPage([pasadena, upperSGV]))
    })
})

urbanstatsFixture('histogram duplicate', comparisonPage([pasadena, pasadena]), { beforeEach: waitForLoading }, () => {
    test('histogram-duplicate-articles', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['2020', '2010'])
        await page.locator('.expand-toggle').first().click()
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('histogram article multiple years', pasadenaArticle, { beforeEach: waitForLoading }, () => {
    test('histogram-article-multiple-years', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['2020', '2010', '2000'])
        await page.locator('.expand-toggle').first().click()
        await screencap(page, testInfo)
        await saveHistogram(page, testInfo, 'histogram-article-multiple-years')
    })

    // The years used to go unnamed in the tooltip, which just repeated the region name once per year.
    test('histogram-article-multiple-years-tooltip', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['2010', '2000'])
        await page.locator('.expand-toggle').first().click()
        await histogramPanel(page).hover({ position: { x: 500, y: 200 } })
        const tip = page.locator('g.plot-pointer-tip tspan')
        await expect(tip.filter({ hasText: /^.?2020 \/ 2010 \/ 2000$/ }), 'the tooltip should name the years its stacked values are in').toBeVisible()
        await expect(tip.filter({ hasText: /^.?Pasadena CCD: [\d.]+% \/ [\d.]+% \/ [\d.]+%$/ }), 'one line per region, one value per year').toBeVisible()

        // fullPage would hover the corner of the page first, which would take the tooltip away with it
        await screencap(page, testInfo, { fullPage: false, locator: histogramPanel(page) })
    })
})

urbanstatsFixture('histogram comparison multiple years', comparisonPage([pasadena, upperSGV]), { beforeEach: waitForLoading }, () => {
    test('histogram-comparison-multiple-years', async ({ page }, testInfo) => {
        await page.locator('.expand-toggle').click()
        await screencap(page, testInfo)
        await selectHistogramType(page, 'Bar')
        await screencap(page, testInfo)
        await checkTextboxes(page, ['2010', '2000'])
        await screencap(page, testInfo)
        await saveHistogram(page, testInfo, 'histogram-comparison-multiple-years')
    })
})

urbanstatsFixture('histogram comparison with country with only one year', comparisonPage([pasadena, upperSGV, 'Canada', 'Germany']), { beforeEach: waitForLoading }, () => {
    test('histogram-comparison-multiple-years-and-nan', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['2000', '2010'])
        await page.locator('.expand-toggle').first().click()
        await screencap(page, testInfo)
        await saveHistogram(page, testInfo, 'histogram-comparison-multiple-years-and-nan')
    })
})
