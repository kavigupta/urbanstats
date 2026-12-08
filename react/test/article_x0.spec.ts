import { expect, Locator, Page } from '@playwright/test'

import type { TestWindow } from '../src/utils/TestUtils'

import { checkAllCategoryBoxes, checkSidebarTextboxes, checkTextboxes, comparisonPage, downloadImage, expectLocationWithoutSettings, screencap, target, test, urbanstatsFixture, waitForLoading, waitForSelectedSearchResult } from './playwright_utils'

const loaded = { beforeEach: waitForLoading }

function articleUrl(longname: string): string {
    return `/article.html?longname=${encodeURIComponent(longname).replace(/%20/g, '+')}`
}

async function clickMapFeature(page: Page, feature: RegExp): Promise<void> {
    await page.evaluate(({ source, flags }) => {
        const regex = new RegExp(source, flags)
        for (const { features, clickFeature } of (window as unknown as TestWindow).testUtils.clickableMaps.values()) {
            for (const name of features) {
                if (regex.test(name)) {
                    clickFeature(name)
                    return
                }
            }
        }
        throw new Error(`No feature clicked, none matching ${regex}`)
    }, { source: feature.source, flags: feature.flags })
}

function editablePercentile(page: Page): Locator {
    return page.locator('div[data-test-id="statistic-percentile"]').first().locator('span.editable_content')
}

async function submitEditable(page: Page, editable: Locator, text: string): Promise<void> {
    // Typing key by key races the field's select-all on focus, which can swallow the first digits
    await editable.fill(text)
    await page.keyboard.press('Enter')
}

urbanstatsFixture('longer article test', `${target}/article.html?longname=California%2C+USA`, loaded, () => {
    test('california-article-test', async ({ page }, testInfo) => {
        // screenshot path: images/first_test.png
        await screencap(page, testInfo)
    })

    test('neighboring-state-test', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
        await clickMapFeature(page, /Arizona, USA/)
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Arizona%2C+USA`)
    })

    test('editable-percentile-population-california', async ({ page }) => {
        // California is the most populous state, so it holds the highest population percentile
        // (~88th -- the maximum, since it can't be more populous than itself). Asking for the 95th
        // percentile (above that maximum) should therefore resolve to the top geography, staying on
        // California, rather than jumping to a less-populous state.
        const percentile = editablePercentile(page)
        await submitEditable(page, percentile, '95')
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=California%2C+USA`)
        // The field must snap back to California's true maximum percentile (88), not keep
        // echoing the out-of-range 95 that was entered.
        await expect(percentile).toHaveText('88')
    })
})

urbanstatsFixture('zeroth percentile test', `${target}/article.html?longname=North+Dakota%2C+USA`, loaded, () => {
    test('editable-percentile-zeroth-does-not-trap', async ({ page }) => {
        // North Dakota sits at the 0th population percentile but is not the least-populous state
        // (several states/territories are tied at the 0th percentile). Submitting the 0th percentile --
        // even though the field already shows "0" -- must navigate to the bottom of that bucket (the
        // least-populous state/territory, US Virgin Islands) rather than doing nothing.
        await submitEditable(page, editablePercentile(page), '0')
        await expectLocationWithoutSettings(page, `${target}${articleUrl('US Virgin Islands, USA')}`)
    })

    test('editable-percentile-hundredth-goes-to-top-state', async ({ page }) => {
        // The 100th percentile resolves to the top of the bucket -- the most-populous state, California.
        await submitEditable(page, editablePercentile(page), '100')
        await expectLocationWithoutSettings(page, `${target}${articleUrl('California, USA')}`)
    })

    test('editable-percentile-median-state', async ({ page }) => {
        // The 50th percentile among states/territories resolves to the median, Georgia.
        await submitEditable(page, editablePercentile(page), '50')
        await expectLocationWithoutSettings(page, `${target}${articleUrl('Georgia, USA')}`)
    })
})

urbanstatsFixture('cross-country test', `${target}/article.html?longname=Tijuana+Urban+Center%2C+Mexico-USA`, loaded, () => {
    test('tijuana-article-test', async ({ page }, testInfo) => {
        // screenshot path: images/first_test.png
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('cross-country test', `${target}/article.html?longname=Los+Angeles+200MPC%2C+USA-Brazil-Mexico`, loaded, () => {
    test('200mpc-article-test', async ({ page }, testInfo) => {
        // screenshot path: images/first_test.png
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('shorter article test', `${target}/article.html?longname=San+Marino+city%2C+California%2C+USA`, loaded, () => {
    test('san-marino-article-test', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })

    test('editable-number', async ({ page }) => {
        // the editable ordinal for the first statistic (population)
        const editableNumber = page.locator('span[data-test-id="editable-ordinal"]').first()
        await submitEditable(page, editableNumber, '3')
        await expect(editableNumber).toHaveText('3')
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Chicago+city%2C+Illinois%2C+USA`)
    })

    test('editable-percentile', async ({ page }) => {
        // the editable percentile for the first statistic (population); editing it jumps to
        // the bottom of the requested percentile bucket among cities. The 50th percentile
        // resolves to the median city, Monterey Park.
        await submitEditable(page, editablePercentile(page), '50')
        await expectLocationWithoutSettings(page, `${target}${articleUrl('Monterey Park city, California, USA')}`)
    })

    test('editable-percentile-hundredth-goes-to-top-city', async ({ page }) => {
        // The 100th percentile resolves to the top of the bucket -- the most-populous city, New York.
        await submitEditable(page, editablePercentile(page), '100')
        await expectLocationWithoutSettings(page, `${target}${articleUrl('New York city, New York, USA')}`)
    })

    test('lr-buttons', async ({ page }) => {
        // button with a < on it
        const prev = page.locator('button[data-test-id="-1"]').first()
        const next = page.locator('button[data-test-id="1"]').first()
        const prevOverall = page.locator('button[data-test-id="-1"]').nth(1)
        const nextOverall = page.locator('button[data-test-id="1"]').nth(1)
        await prev.click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Fortuna+city%2C+California%2C+USA`)
        await next.click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=San+Marino+city%2C+California%2C+USA`)
        await next.click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Lakewood+Park+CDP%2C+Florida%2C+USA`)
        await prev.click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=San+Marino+city%2C+California%2C+USA`)

        await prevOverall.click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Havre+High+School+District%2C+Montana%2C+USA`)
        await nextOverall.click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=San+Marino+city%2C+California%2C+USA`)
        await nextOverall.click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=78225%2C+USA`)
    })

    test('san-marino-2010-health', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['2010', 'Health'])
        await screencap(page, testInfo)
    })

    test('uncheck-box-mobile', async ({ page }, testInfo) => {
        await page.setViewportSize({ width: 400, height: 800 })
        await checkTextboxes(page, ['Race'])

        await screencap(page, testInfo)
        await page.reload()
        await waitForLoading(page)
        await screencap(page, testInfo)
    })

    test('uncheck-box-desktop', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Race'])

        await screencap(page, testInfo)
        await page.reload()
        await waitForLoading(page)
        await screencap(page, testInfo)
    })

    test('simple', async ({ page }, testInfo) => {
        await checkSidebarTextboxes(page, ['Simple Ordinals'])

        await screencap(page, testInfo)
    })

    test('download-article', async ({ page }, testInfo) => {
        await downloadImage(page, testInfo)
    })

    test('download-article-dark', async ({ page }, testInfo) => {
        await page.locator('.theme-setting select').selectOption({ label: 'Dark Mode' })
        await downloadImage(page, testInfo)
    })

    test('create-comparison-from-article', async ({ page }) => {
        const otherRegion = page.locator('input[placeholder="Other region..."],input[placeholder="Name"]')
        await otherRegion.click()
        await otherRegion.pressSequentially('pasadena city california')
        await waitForSelectedSearchResult(page)
        await page.keyboard.press('Enter')
        await expectLocationWithoutSettings(page, comparisonPage(['San Marino city, California, USA', 'Pasadena city, California, USA']))
    })
})

// just area and compactness
urbanstatsFixture('lr overall', `${target}/article.html?longname=Nairobi+%28Center%29+5MPC%2C+Kenya&s=D9dego8tisfjWgh`, loaded, () => {
    test('lr-overall-other-stat', async ({ page }) => {
        const prevOverallArea = page.locator('button[data-test-id="-1"]').nth(1)
        const nextOverallArea = page.locator('button[data-test-id="1"]').nth(1)
        const prevOverallCompactness = page.locator('button[data-test-id="-1"]').nth(3)
        const nextOverallCompactness = page.locator('button[data-test-id="1"]').nth(3)
        await prevOverallArea.click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=49633%2C+USA&universe=world`)
        await waitForLoading(page)
        await nextOverallArea.click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Nairobi+%28Center%29+5MPC%2C+Kenya`)
        await waitForLoading(page)
        // check that prevOverallCompactness is disabled
        await expect(prevOverallCompactness).toBeDisabled()
        // check that prevOverallCompactness does nothing when clicked
        await prevOverallCompactness.click({ force: true })
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Nairobi+%28Center%29+5MPC%2C+Kenya`)
        await waitForLoading(page)

        await nextOverallCompactness.click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Singapore+%28Center%29+5MPC%2C+Singapore`)
        await waitForLoading(page)
        // check that prevOverallCompactness is enabled
        await expect(prevOverallCompactness).toBeEnabled()
        await prevOverallCompactness.click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Nairobi+%28Center%29+5MPC%2C+Kenya`)
        await waitForLoading(page)
        // least compact region
        await page.goto(`${target}/article.html?longname=Cairo+Metropolitan+Cluster%2C+Egypt&s=D9dego8tisfjWgh`)
        await waitForLoading(page)
        // check that nextOverallCompactness is disabled
        await expect(nextOverallCompactness).toBeDisabled()
        // check that nextOverallCompactness does nothing when clicked
        await nextOverallCompactness.click({ force: true })
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Cairo+Metropolitan+Cluster%2C+Egypt`)
        await waitForLoading(page)
        // check that prevOverallCompactness is enabled
        await expect(prevOverallCompactness).toBeEnabled()
        await prevOverallCompactness.click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Fiji`)
        await waitForLoading(page)
        // check that nextOverallCompactness is enabled
        await expect(nextOverallCompactness).toBeEnabled()
        await nextOverallCompactness.click()
        await expectLocationWithoutSettings(page, `${target}/article.html?longname=Cairo+Metropolitan+Cluster%2C+Egypt`)
        await waitForLoading(page)
    })
})

// Regression test for California article with specific settings (National Census and Area/Compactness unchecked)
urbanstatsFixture('california-article-area-compactness-no-us-census', `${target}/article.html?longname=California%2C+USA&universe=world&s=2jZmh2wde1Kqyhw`, loaded, () => {
    test('california-article-area-compactness-no-us-census', async ({ page }, testInfo) => {
        // If this page fails to load, the fixture will surface console errors or network failures.
        // Simply take a screenshot to verify the page renders without crashing.
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('all stats test', `${target}/article.html?longname=California%2C+USA`, loaded, () => {
    test('california-all-stats', async ({ page }, testInfo) => {
        await checkAllCategoryBoxes(page)
        // Verify life expectancy (81.407) is rendered as 81.4 (3 significant figures)
        await expect(page.locator('span', { hasText: /^81\.4$/ }).first()).toBeAttached()
        // Verify compactness (0.253) is still rendered as 0.253 (3 significant figures)
        await expect(page.locator('span', { hasText: /^0\.253$/ }).first()).toBeAttached()
        await screencap(page, testInfo)
    })
})

// selected because the gz changed in statistic classes
urbanstatsFixture('all stats test regression', `${target}/article.html?longname=Charlotte%2C+Maine%2C+USA`, loaded, () => {
    test('charlotte-all-stats', async ({ page }, testInfo) => {
        await checkAllCategoryBoxes(page)
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('all stats test', `${target}/article.html?longname=Toronto+CDR%2C+Ontario%2C+Canada`, loaded, () => {
    test('toronto-cdr-all-stats', async ({ page }, testInfo) => {
        await checkAllCategoryBoxes(page)
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('all stats test australia', `${target}/article.html?longname=Brisbane+LGA%2C+Queensland%2C+Australia`, loaded, () => {
    test('brisbane-lga-all-stats', async ({ page }, testInfo) => {
        await checkAllCategoryBoxes(page)
        await screencap(page, testInfo)
    })
})
