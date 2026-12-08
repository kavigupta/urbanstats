import { gzipSync } from 'zlib'

import { expect, Locator, Page, TestInfo } from '@playwright/test'
import xmlFormat from 'xml-formatter'

import { checkSidebarTextboxes, checkTextboxes, comparisonPage, downloadHistogram, downloadImage, saveSnapshot, screencap, target, test, urbanstatsFixture, waitForLoading, withEditMode } from './playwright_utils'

// Loading at this size, rather than resizing afterwards, renders the universe flag as TestCafe's resized window did
const mobileViewport = { width: 400, height: 800 }
const pasadena = 'Pasadena CCD [CCD], Los Angeles County, California, USA'
const swSGV = 'Southwest San Gabriel Valley CCD [CCD], Los Angeles County, California, USA'

async function saveHistogram(page: Page, testInfo: TestInfo, name: string): Promise<void> {
    const output = await page.locator('.histogram-svg-panel').first().innerHTML()
    saveSnapshot(testInfo, `${name}.xml.gz`, gzipSync(xmlFormat(output)))
}

async function checkIndividualStat(page: Page, category: string, stat: string): Promise<void> {
    await withEditMode(page, async () => {
        await page.locator(`[aria-label="Expand ${category} category"]`).click()
        await page.locator('label:not([for]):not([inert] *)').getByRole('checkbox', { name: stat, exact: true }).click()
    })
}

function panelText(page: Page, text: RegExp): Locator {
    return page.locator('.histogram-svg-panel text', { hasText: text })
}

function tooltipText(page: Page, text: RegExp): Locator {
    return page.locator('g.plot-pointer-tip tspan', { hasText: text })
}

async function selectPlotMode(page: Page, mode: 'Distribution' | 'Monthly'): Promise<void> {
    await page.locator('[data-test-id=plot_mode]').selectOption({ label: mode })
}

urbanstatsFixture('article check and uncheck test', `${target}/article.html?longname=New+York+Urban+Center%2C+USA&universe=world`, { beforeEach: waitForLoading }, () => {
    test.use({ viewport: mobileViewport })

    test('histogram-article-check-uncheck', async ({ page }) => {
        const toggle = page.locator('.expand-toggle').first()
        await expect(toggle).toBeVisible()
        await expect(page.locator('.histogram-svg-panel')).toHaveCount(0)
        await toggle.click()
        await expect(page.locator('.histogram-svg-panel')).toHaveCount(1)
        await toggle.click()
        await expect(page.locator('.histogram-svg-panel')).toHaveCount(0)
    })
})

urbanstatsFixture('article test', `${target}/article.html?longname=Germany&universe=world`, { beforeEach: waitForLoading }, () => {
    test.use({ viewport: mobileViewport })

    test('histogram-basic-article', async ({ page }, testInfo) => {
        await page.locator('.expand-toggle').first().click()
        await screencap(page, testInfo)
        await saveHistogram(page, testInfo, 'histogram-basic-article')
    })

    test('histogram-basic-article-multi', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Other Density Metrics'])
        const toggles = page.locator('.expand-toggle')
        await expect(toggles.first()).toBeVisible()
        const count = await toggles.count()
        for (let i = 0; i < count; i++) {
            await toggles.nth(i).click()
        }
        await screencap(page, testInfo)
        await downloadImage(page, testInfo)
        await downloadHistogram(page, testInfo, 0)
        await downloadHistogram(page, testInfo, 1)
    })
})

urbanstatsFixture('comparison test heterogenous', comparisonPage(['San Marino city, California, USA', pasadena, swSGV]), { beforeEach: waitForLoading }, () => {
    test.use({ viewport: mobileViewport })

    test('histogram-basic-comparison', async ({ page }, testInfo) => {
        await expect(page.locator('.expand-toggle')).toHaveCount(1)
        await page.locator('.expand-toggle').click()
        await screencap(page, testInfo)
        await saveHistogram(page, testInfo, 'histogram-basic-comparison')
    })
})

urbanstatsFixture('comparison test heterogenous with nan', comparisonPage(['India', 'China', pasadena]), { beforeEach: waitForLoading }, () => {
    test.use({ viewport: mobileViewport })

    test('histogram-basic-comparison-nan', async ({ page }, testInfo) => {
        await expect(page.locator('.expand-toggle')).toHaveCount(1)
        await page.locator('.expand-toggle').click()
        await screencap(page, testInfo)
        await saveHistogram(page, testInfo, 'histogram-basic-comparison-nan')
    })
})

urbanstatsFixture('comparison test heterogenous with nan in the middle', comparisonPage(['India', pasadena, 'China']), { beforeEach: waitForLoading }, () => {
    test.use({ viewport: mobileViewport })

    test('histogram-basic-comparison-nan-middle', async ({ page }, testInfo) => {
        await expect(page.locator('.expand-toggle')).toHaveCount(1)
        await page.locator('.expand-toggle').click()
        await screencap(page, testInfo)
        await saveHistogram(page, testInfo, 'histogram-basic-comparison-nan-middle')
    })
})

// Regression tests for a bug where comparing a region with valid partner-stat data
// (e.g. Canada, which has both rainfall and snowfall) against a region where the
// partner stat is invalid/all-zero (e.g. Singapore, which has no snowfall) caused
// the region without valid partner data to mislabel its series with a bare year
// (e.g. "2020") instead of "Rain", producing a bogus extra entry in the shared legend.

urbanstatsFixture('comparison test monthly plot with mismatched pair validity', comparisonPage(['Singapore', 'Canada']), { beforeEach: waitForLoading }, () => {
    test('histogram-monthly-comparison-mismatched-pair-validity', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Rainfall"]').click()
        await downloadHistogram(page, testInfo, 0)
    })

    // Tooltip regression coverage: paired series (Rain/Snow, High/Low) for the same region
    // should be stacked onto one tooltip line rather than two separate lines that both just
    // say "Canada: <value>". Singapore has no valid snowfall, so the regions carry different
    // subseries and the values name their own rather than sharing a header line.
    test('histogram-monthly-tooltip-stacks-rain-snow', async ({ page }) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Rainfall"]').click()
        await page.locator('.histogram-svg-panel circle').first().hover()
        await expect(tooltipText(page, /^.?Canada: [-\d.]+cm \(Rain\) \/ [-\d.]+cm \(Snow\)$/), 'Canada should stack Rain / Snow onto one line').toBeAttached()
        await expect(tooltipText(page, /^.?Singapore: [-\d.]+cm \(Rain\)$/), 'Singapore should show a single value, named as Rain').toBeAttached()
    })
})

// Same mismatched validity, but with a third (also-valid) region in the mix.
urbanstatsFixture('comparison test monthly plot with mismatched pair validity, three regions', comparisonPage(['Singapore', 'Canada', 'Russia']), { beforeEach: waitForLoading }, () => {
    test('histogram-monthly-comparison-mismatched-pair-validity-triple', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Rainfall"]').click()
        await downloadHistogram(page, testInfo, 0)
    })
})

// Both regions lack the partner stat (neither has valid snowfall) -- the dashed
// overlay line should simply not appear, rather than crashing or mislabeling.
urbanstatsFixture('comparison test monthly plot with symmetric invalid pair', comparisonPage(['Singapore', 'Malaysia']), { beforeEach: waitForLoading }, () => {
    test('histogram-monthly-comparison-symmetric-invalid-pair', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Rainfall"]').click()
        await downloadHistogram(page, testInfo, 0)
    })
})

// Expanding from the invalid side of the pair (Singapore's own snowfall data is invalid) should
// still show Singapore's valid Rain data -- not drop the region from the chart entirely, which
// was a real bug: pullRelevantPlotProps used to bail out as soon as the *own* stat (Snowfall) had
// no data, without ever checking whether the pair partner (Rainfall) did.
urbanstatsFixture('comparison test monthly plot expanding the invalid side of the pair', comparisonPage(['Singapore', 'Canada']), { beforeEach: waitForLoading }, () => {
    test('histogram-monthly-comparison-expand-invalid-own-stat', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Snowfall [rain-equivalent]"]').click()
        await expect(panelText(page, /^Singapore$/), 'Singapore should still appear, via its valid Rain data').toBeAttached()
        await expect(panelText(page, /^Canada$/), 'Canada should still appear, with both Rain and Snow').toBeAttached()
        await expect(panelText(page, /^Rain$/), 'Rain legend entry').toBeAttached()
        await expect(panelText(page, /^Snow$/), 'Snow legend entry').toBeAttached()
        // the axis label is picked per-region (Singapore is solo Rain, Canada is paired), so this
        // regression-tests always preferring a region where the pair is genuinely shown -- the axis
        // should read "Precipitation", not "Rain", since Canada's Snow line is on this chart too
        await expect(panelText(page, /Precipitation \(rain equivalent/), 'axis label should reflect the pair, not just Singapore\'s solo Rain').toBeAttached()
        await downloadHistogram(page, testInfo, 0)
    })
})

// A different pair (high/low temperature, both valid) for general coverage of the
// cross-stat pairing mechanism beyond rain/snow.
urbanstatsFixture('comparison test monthly plot with high/low temperature pair', comparisonPage(['USA', 'Canada']), { beforeEach: waitForLoading }, () => {
    test('histogram-monthly-comparison-temperature-pair', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Mean high temp"]').click()
        await downloadHistogram(page, testInfo, 0)
    })

    // Same tooltip-stacking check as the rain/snow case, but for the High/Low temperature pair.
    // Both regions carry both subseries, so one header line names the order for all of them.
    test('histogram-monthly-tooltip-stacks-high-low', async ({ page }) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Mean high temp"]').click()
        await page.locator('.histogram-svg-panel circle').first().hover()
        await expect(tooltipText(page, /^.?High \/ Low$/), 'the tooltip should name the subseries the stacked values are in').toBeAttached()
        await expect(tooltipText(page, /^.?USA: [-\d.]+°F \/ [-\d.]+°F$/), 'USA should stack High / Low onto one line').toBeAttached()
        await expect(tooltipText(page, /^.?Canada: [-\d.]+°F \/ [-\d.]+°F$/), 'Canada should stack High / Low onto one line').toBeAttached()
    })
})

// Temperature stats have a second plot mode -- a distribution ("Distribution") in addition
// to the monthly overlay ("Monthly") -- which is otherwise untested. The high/low overlay is
// deliberately excluded from Distribution mode (pairedInFor: ['monthly_time_series']), so
// switching modes and back should toggle the "Low" series on and off without losing state.
urbanstatsFixture('comparison test temperature distribution mode switch', comparisonPage(['USA', 'Canada']), { beforeEach: waitForLoading }, () => {
    test('histogram-temperature-distribution-mode-switch', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Mean high temp"]').click()
        await expect(panelText(page, /^Low$/), 'Low overlay should be visible in Monthly mode').toBeAttached()

        await selectPlotMode(page, 'Distribution')
        await expect(panelText(page, /^Low$/), 'Low overlay should be excluded from Distribution mode').toHaveCount(0)
        await downloadHistogram(page, testInfo, 0)

        await selectPlotMode(page, 'Monthly')
        await expect(panelText(page, /^Low$/), 'Low overlay should reappear after switching back to Monthly').toBeAttached()
    })
})

// Distribution mode for a single article (no cross-region legend, no pairing) --
// exercises TemperatureHistogramPlot outside of a comparison.
urbanstatsFixture('article test temperature distribution mode', `${target}/article.html?longname=Germany&universe=world`, { beforeEach: waitForLoading }, () => {
    test('histogram-temperature-distribution-article', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Mean high temp"]').click()
        await selectPlotMode(page, 'Distribution')
        await downloadHistogram(page, testInfo, 0)
    })
})

// Regression test for TemperatureHistogramPlot clipping the x-axis to the region's actual
// temperature range (temperatureHistogramBounds in plots-temperature-histogram-bins.ts), instead
// of always spanning the fixed global bin range (-40F to 140F, 19 boundary ticks). Pasadena's
// real climate never approaches either extreme, so if clipping regresses, the axis would widen
// back out to the full range and the -40F/140F boundary ticks would reappear.
urbanstatsFixture('article test temperature distribution axis clipping', `${target}/article.html?${new URLSearchParams({ longname: pasadena }).toString()}`, { beforeEach: waitForLoading }, () => {
    test('histogram-temperature-distribution-clips-axis', async ({ page }) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Mean high temp"]').click()
        await selectPlotMode(page, 'Distribution')

        const axisTicks = panelText(page, /^-?\d+°F$/)
        await expect.poll(() => axisTicks.count(), { message: 'expected at least one temperature axis tick' }).toBeGreaterThan(0)
        await expect.poll(() => axisTicks.count(), { message: 'axis should show fewer ticks than the full -40F..140F range' }).toBeLessThan(19)
        await expect(panelText(page, /^-40°F$/), 'axis should not reach the global minimum bin (-40F) for this region').toHaveCount(0)
        await expect(panelText(page, /^140°F$/), 'axis should not reach the global maximum bin (140F) for this region').toHaveCount(0)
    })
})

// Regression coverage for converting monthly precipitation values to imperial units
// (rainfall/snowfall are stored in metric and converted for display) -- combined with
// the mismatched-pair-validity regions to make sure the two don't interact badly.
urbanstatsFixture('comparison test monthly plot with imperial units, precipitation', comparisonPage(['Singapore', 'Canada']), { beforeEach: waitForLoading }, () => {
    test('histogram-monthly-comparison-imperial-units-precipitation', async ({ page }, testInfo) => {
        await checkSidebarTextboxes(page, ['Use Imperial Units'])
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Rainfall"]').click()
        await downloadHistogram(page, testInfo, 0)
    })
})

// Same idea, but for the other weather-plot unit kind: temperature (°F/°C via the
// separate "Temperatures" dropdown, not the "Use Imperial Units" checkbox). Exercises
// both the metric (Celsius) and imperial (Fahrenheit) conversion branches for the
// monthly high/low temperature overlay.
urbanstatsFixture('comparison test monthly plot with imperial units, temperature', comparisonPage(['USA', 'Canada']), { beforeEach: waitForLoading }, () => {
    test('histogram-monthly-comparison-imperial-units-temperature', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Mean high temp"]').click()
        const temperatureSelect = page.locator('[data-test-id=temperature_select]')

        await temperatureSelect.selectOption({ label: '°C' })
        await downloadHistogram(page, testInfo, 0)

        await temperatureSelect.selectOption({ label: '°F' })
        await downloadHistogram(page, testInfo, 0)
    })
})

urbanstatsFixture('germany default', `${target}/article.html?longname=Germany&universe=world`, { beforeEach: waitForLoading }, () => {
    // just one temperature checked
    test('histogram-monthly-article-just-high-temp', async ({ page }, testInfo) => {
        await checkIndividualStat(page, 'Weather', 'Mean high temp')
        await expect(page.locator('[aria-label="Expand Mean high temp"]')).toBeVisible()
        await expect(page.locator('[aria-label="Expand Mean low temp"]'), 'Low should not have a row at all when unchecked').toHaveCount(0)
        await page.locator('[aria-label="Expand Mean high temp"]').click()
        await expect(panelText(page, /Mean high temp by month/), 'solo axis label should name the stat, not "Mean Temp by Month"').toBeAttached()
        await expect(panelText(page, /^Low$/), 'no Low legend entry when Low is unchecked').toHaveCount(0)
        await downloadHistogram(page, testInfo, 0)
    })

    test('histogram-monthly-article-just-low-temp', async ({ page }, testInfo) => {
        await checkIndividualStat(page, 'Weather', 'Mean low temp')
        await expect(page.locator('[aria-label="Expand Mean low temp"]')).toBeVisible()
        await expect(page.locator('[aria-label="Expand Mean high temp"]'), 'High should not have a row at all when unchecked').toHaveCount(0)
        await page.locator('[aria-label="Expand Mean low temp"]').click()
        await expect(panelText(page, /Mean low temp by month/), 'solo axis label should name the stat, not "Mean Temp by Month"').toBeAttached()
        await expect(panelText(page, /^High$/), 'no High legend entry when High is unchecked').toHaveCount(0)
        await downloadHistogram(page, testInfo, 0)
    })

    // Both temperatures present
    test('histogram-monthly-article-both-temps', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Mean high temp"]').click()
        await expect(panelText(page, /Mean Temp by Month/), 'paired axis label when both are present').toBeAttached()
        await expect(panelText(page, /^High$/), 'High legend entry').toBeAttached()
        await expect(panelText(page, /^Low$/), 'Low legend entry').toBeAttached()
        await downloadHistogram(page, testInfo, 0)
    })

    test('histogram-temperature-distribution-article-low-temp', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Mean low temp"]').click()
        await selectPlotMode(page, 'Distribution')
        await downloadHistogram(page, testInfo, 0)
    })

    // Snow and rain one at a time
    test('histogram-monthly-article-just-rain', async ({ page }, testInfo) => {
        await checkIndividualStat(page, 'Weather', 'Rainfall')
        await expect(page.locator('[aria-label="Expand Rainfall"]')).toBeVisible()
        await expect(page.locator('[aria-label="Expand Snowfall [rain-equivalent]"]'), 'Snow should not have a row at all when unchecked').toHaveCount(0)
        await page.locator('[aria-label="Expand Rainfall"]').click()
        await expect(panelText(page, /Rain \(/), 'solo Rain axis label').toBeAttached()
        await expect(panelText(page, /^Snow$/), 'no Snow legend entry when Snow is unchecked').toHaveCount(0)
        await downloadHistogram(page, testInfo, 0)
    })

    test('histogram-monthly-article-just-snow', async ({ page }, testInfo) => {
        await checkIndividualStat(page, 'Weather', 'Snowfall [rain-equivalent]')
        await expect(page.locator('[aria-label="Expand Snowfall [rain-equivalent]"]')).toBeVisible()
        await expect(page.locator('[aria-label="Expand Rainfall"]'), 'Rain should not have a row at all when unchecked').toHaveCount(0)
        await page.locator('[aria-label="Expand Snowfall [rain-equivalent]"]').click()
        await expect(panelText(page, /Snow \(rain equivalent/), 'solo Snow axis label').toBeAttached()
        await expect(panelText(page, /^Rain$/), 'no Rain legend entry when Rain is unchecked').toHaveCount(0)
        await downloadHistogram(page, testInfo, 0)
    })
})

urbanstatsFixture(
    'comparison test temperature distribution, extreme climates',
    `${target}/comparison.html?${new URLSearchParams({ longnames: JSON.stringify(['San Luis city, Arizona, USA', 'Utqiaġvik city, Alaska, USA']) }).toString()}`,
    { beforeEach: waitForLoading },
    () => {
        test('histogram-temperature-distribution-comparison-extreme-climates', async ({ page }, testInfo) => {
            // the combining-diacritic longname (Utqiaġvik) takes a little longer to resolve than a plain-ASCII one
            await waitForLoading(page)
            await checkTextboxes(page, ['Weather'])
            await page.locator('[aria-label="Expand Mean high temp"]').click()
            await selectPlotMode(page, 'Distribution')

            const axisTicks = panelText(page, /^-?\d+°F$/)
            await expect.poll(() => axisTicks.count(), { message: 'expected at least one temperature axis tick' }).toBeGreaterThan(0)
            // even the union of a desert and an Arctic town's real data should never need ticks
            // outside the true global bin range
            await expect(panelText(page, /^-50°F$/), 'axis should never go below the global minimum bin (-40F)').toHaveCount(0)
            await expect(panelText(page, /^150°F$/), 'axis should never go above the global maximum bin (140F)').toHaveCount(0)
            await downloadHistogram(page, testInfo, 0)
        })
    },
)

urbanstatsFixture('article test with no snow at all', `${target}/article.html?longname=Singapore&universe=world`, { beforeEach: waitForLoading }, () => {
    test('histogram-monthly-article-snow-when-none', async ({ page }) => {
        await checkIndividualStat(page, 'Weather', 'Snowfall [rain-equivalent]')
        await expect(page.locator('div', { hasText: /^Singapore$/ }).first(), 'rest of the page should still work fine').toBeVisible()
        await expect(page.locator('[aria-label="Expand Snowfall [rain-equivalent]"]'), 'no chart to expand -- Singapore has no valid snowfall data').toHaveCount(0)
    })
})

// Regression test: the "expanded" flag for a row is a global per-statpath setting (it
// persists across navigation, not scoped to the currently-viewed region). Previously,
// expanding Snowfall on Canada (which has valid snow) and then navigating to Singapore
// (which has none) would leave the Snowfall plot visibly expanded on Singapore's page
urbanstatsFixture('expand snow on a valid region, then navigate to one with none', `${target}/article.html?longname=Canada&universe=world`, { beforeEach: waitForLoading }, () => {
    test('histogram-monthly-expanded-state-does-not-leak-to-invalid-region', async ({ page }) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Snowfall [rain-equivalent]"]').click()
        await expect(page.locator('.histogram-svg-panel')).toHaveCount(1)

        await page.goto(`${target}/article.html?longname=Singapore&universe=world`)
        await waitForLoading(page)
        await expect(page.locator('div', { hasText: /^Singapore$/ }).first()).toBeVisible()
        await expect(page.locator('[aria-label="Expand Snowfall [rain-equivalent]"]'), 'no toggle for a region with no valid snowfall data, even with a leftover "expanded" setting').toHaveCount(0)
        await expect(page.locator('.histogram-svg-panel')).toHaveCount(0)
    })
})

// Both Rain and Snow checked (via "Weather") on a single, non-comparison article with valid
// data for both -- the paired overlay mechanism doesn't require a comparison.
urbanstatsFixture('article test with both rain and snow', `${target}/article.html?longname=Canada&universe=world`, { beforeEach: waitForLoading }, () => {
    test('histogram-monthly-article-both-rain-snow', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Rainfall"]').click()
        await expect(panelText(page, /Precipitation \(rain equivalent/), 'paired axis label when both are present').toBeAttached()
        await expect(panelText(page, /^Rain$/), 'Rain legend entry').toBeAttached()
        await expect(panelText(page, /^Snow$/), 'Snow legend entry').toBeAttached()
        await downloadHistogram(page, testInfo, 0)
    })
})

// A comparison where BOTH regions have fully valid rain and snow data (unlike the
// mismatched/symmetric-invalid tests above, which are specifically about invalid data) --
// general coverage of the clean, common case for a rain/snow comparison.
urbanstatsFixture('comparison test with both rain and snow, both valid', comparisonPage(['Canada', 'Russia']), { beforeEach: waitForLoading }, () => {
    test('histogram-monthly-comparison-both-rain-snow-valid', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Rainfall"]').click()
        await expect(panelText(page, /^Rain$/), 'Rain legend entry').toBeAttached()
        await expect(panelText(page, /^Snow$/), 'Snow legend entry').toBeAttached()
        await downloadHistogram(page, testInfo, 0)
    })
})
