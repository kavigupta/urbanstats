import { expect, Page } from '@playwright/test'

import { checkTextboxes, comparisonPage, downloadCSV, downloadImage, saveSnapshot, screencap, target, test, urbanstatsFixture, waitForLoading, waitForSelectedSearchResult } from './playwright_utils'

const upperSGV = 'Upper San Gabriel Valley CCD [CCD], Los Angeles County, California, USA'
const pasadena = 'Pasadena CCD [CCD], Los Angeles County, California, USA'
const swSGV = 'Southwest San Gabriel Valley CCD [CCD], Los Angeles County, California, USA'
const eastSGV = 'East San Gabriel Valley CCD [CCD], Los Angeles County, California, USA'
const chicago = 'Chicago city [CCD], Cook County, Illinois, USA'

async function createComparison(page: Page, searchTerm: string, expectResult: string): Promise<void> {
    const otherRegion = page.locator('input[placeholder="Other region..."],input[placeholder="Name"]')
    await otherRegion.click()
    await otherRegion.pressSequentially(searchTerm)
    await waitForSelectedSearchResult(page)
    await expect(page.locator('[data-test-id=selected-search-result]')).toHaveText(expectResult)
    await page.keyboard.press('Enter')
}

async function expectLocationWithoutSettings(page: Page, expected: string): Promise<void> {
    await expect.poll(() => {
        const url = new URL(page.url())
        url.searchParams.delete('s')
        return url.toString()
    }).toBe(expected)
}

async function dataValues(page: Page): Promise<string[]> {
    return await page.locator('span[class*=testing-statistic-value]').allInnerTexts()
}

async function withEditMode<T>(page: Page, block: () => Promise<T>): Promise<T> {
    await page.locator('[data-test-id=edit-mode-edit]').click()
    await expect(page.locator('[data-test-id=edit-mode-filter]')).toBeVisible()
    // Categories are always on the tree, so counting a checkbox after this doesn't see a half-rendered one
    await expect(page.locator('input[data-test-id^=edit_category_]').first()).toBeAttached()
    const result = await block()
    await page.locator('[data-test-id=edit-mode-done]').click()
    await expect(page.locator('[data-test-id=edit-mode-edit]')).toBeVisible()
    return result
}

async function checkboxStatus(page: Page, name: string): Promise<string> {
    return await withEditMode(page, async () => {
        const checkbox = page.locator('label:not([for]):not([inert] *)').getByRole('checkbox', { name, exact: true })
        if (await checkbox.count() === 0) {
            return 'missing'
        }
        return await checkbox.isDisabled() ? 'disabled' : 'enabled'
    })
}

urbanstatsFixture('comparison test heterogenous', comparisonPage(['San Marino city, California, USA', pasadena, swSGV]), () => {
    test('comparison-3-desktop-heterogenous', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })

    test('comparison-3-mobile-heterogenous', async ({ page }, testInfo) => {
        await page.setViewportSize({ width: 400, height: 800 })
        await screencap(page, testInfo)
    })

    test('comparison-heterogenous-search', async ({ page }) => {
        await createComparison(page, 'pasadena c cd', 'Pasadena city, California, USA')
    })

    test('comparison-heterogenous-csv-export', async ({ page }, testInfo) => {
        saveSnapshot(testInfo, 'csv-export-heterogenous-comparison.txt', await downloadCSV(page))
    })
})

urbanstatsFixture('comparison test homogenous (2)', comparisonPage([upperSGV, swSGV]), () => {
    test('comparison-2-mobile', async ({ page }, testInfo) => {
        await page.setViewportSize({ width: 400, height: 800 })
        await screencap(page, testInfo)
    })

    test('comparison-homogenous-search', async ({ page }) => {
        await createComparison(page, 'pasadena ccd', pasadena)
    })
})

urbanstatsFixture('comparison test homogenous (3)', comparisonPage([upperSGV, pasadena, swSGV]), () => {
    test('comparison-3-desktop', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })

    test('comparison-3-mobile', async ({ page }, testInfo) => {
        await page.setViewportSize({ width: 400, height: 800 })
        await screencap(page, testInfo)
    })

    test('comparison-3-download', async ({ page }, testInfo) => {
        await downloadImage(page, testInfo)
    })

    test('comparison-3-add', async ({ page }) => {
        const otherRegion = page.locator('input[placeholder=Name]')
        await otherRegion.click()
        await otherRegion.pressSequentially('san marino city california')
        await waitForSelectedSearchResult(page)
        await page.keyboard.press('Enter')
        await expectLocationWithoutSettings(page, comparisonPage([upperSGV, pasadena, swSGV, 'San Marino city, California, USA']))
    })

    test('comparison-3-remove-first', async ({ page }) => {
        await page.locator('[data-test-id=manipulation-button-delete]').nth(0).click()
        await expectLocationWithoutSettings(page, comparisonPage([pasadena, swSGV]))
    })

    test('comparison-3-remove-second', async ({ page }) => {
        await page.locator('[data-test-id=manipulation-button-delete]').nth(1).click()
        await expectLocationWithoutSettings(page, comparisonPage([upperSGV, swSGV]))
    })

    test('comparison-3-replace-second', async ({ page }) => {
        await page.locator('[data-test-id=manipulation-button-replace]').nth(1).click()
        const otherRegion = page.locator('input[placeholder=Replacement]')
        await otherRegion.click()
        await otherRegion.pressSequentially('East San Gabriel Valley')
        await waitForSelectedSearchResult(page)
        await page.keyboard.press('Enter')
        await expectLocationWithoutSettings(page, comparisonPage([upperSGV, eastSGV, swSGV]))
    })

    test('comparison-3-editable-number-third', async ({ page }) => {
        const editableNumber = page.locator('span[data-test-id=editable-ordinal]').nth(2)
        await editableNumber.click()
        // select all and delete
        await page.keyboard.press('ControlOrMeta+a')
        await page.keyboard.type('3')
        await page.keyboard.press('Enter')
        await expect(editableNumber).toHaveText('3')
        await expectLocationWithoutSettings(page, comparisonPage([upperSGV, pasadena, chicago]))
    })
})

urbanstatsFixture('plotted-across-180', `${target}/comparison.html?longnames=%5B%22England%2C+United+Kingdom%22%2C%22Alaska%2C+USA%22%2C%22Chukotskiy+avtonomnyy+okrug%2C+Russian+Federation%22%5D`, () => {
    test('comparison-3-plotted-across-180', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })
})

const onlyUSAndCanadaCensus = 'AkWGLJMDBPzz5'
const neither = 'AkWGLJ6mbMkR7'

urbanstatsFixture(
    'comparison-non-overlapping-population-stats',
    `${target}/comparison.html?longnames=%5B"Cambridge+city%2C+Massachusetts%2C+USA"%2C"Chinandega%2C+Nicaragua"%5D&s=${onlyUSAndCanadaCensus}`,
    () => {
        test('comparison-2-non-overlapping-population-stats', async ({ page }, testInfo) => {
            // no overlap: both are forced onto the screen
            expect(await checkboxStatus(page, 'National Census')).toBe('missing')
            expect(await checkboxStatus(page, 'GHSL')).toBe('missing')
            await expect.poll(() => dataValues(page)).toEqual(['119', '420'])
            await screencap(page, testInfo)
            // heterogenous-sources disclaimer: multiple data sources (National Census vs GHSL)
            await page.locator('.disclaimer-toggle').first().click()
            await expect(page.getByText('This statistic is based on data from multiple sources (National Census, GHSL), which may not be consistent with each other.', { exact: true })).toBeVisible()
            await screencap(page, testInfo)
        })
    },
    waitForLoading,
)

urbanstatsFixture(
    'comparison-both-american-states-population-stats',
    `${target}/comparison.html?longnames=%5B"Cambridge+city%2C+Massachusetts%2C+USA"%2C"California%2C+USA"%5D&s=${onlyUSAndCanadaCensus}`,
    () => {
        test('comparison-both-american-states-population-stats', async ({ page }) => {
            // both are American states: only National Census is forced onto the screen
            expect(await checkboxStatus(page, 'National Census')).toBe('disabled')
            expect(await checkboxStatus(page, 'GHSL')).toBe('enabled')
            // these are the values for the National Census
            await expect.poll(() => dataValues(page)).toEqual(['119', '39.5'])
        })
    },
    waitForLoading,
)

urbanstatsFixture(
    'comparison-american-vs-canada-population-stats',
    `${target}/comparison.html?longnames=%5B"Ontario%2C+Canada"%2C"California%2C+USA"%5D&s=${onlyUSAndCanadaCensus}`,
    () => {
        test('comparison-american-vs-canada-population-stats', async ({ page }) => {
            // forces GHSL onto the screen. National Census is only enabled by the checkbox
            expect(await checkboxStatus(page, 'National Census')).toBe('enabled')
            expect(await checkboxStatus(page, 'GHSL')).toBe('enabled')
            // these are the values for the National Census
            await expect.poll(() => dataValues(page)).toEqual(['14.2', '39.5'])
            await checkTextboxes(page, ['National Census'])
            // Ontario's population is from the National Census too, so neither has one
            await expect.poll(() => dataValues(page)).toEqual([])
            // enable everything
            await checkTextboxes(page, ['National Census', 'GHSL'])
            await expect.poll(() => dataValues(page)).toEqual(['14.2', '39.5', '14.3', '40.4'])
        })
    },
    waitForLoading,
)

urbanstatsFixture(
    'comparison-american-vs-australia-population-stats',
    `${target}/comparison.html?longnames=%5B"New+South+Wales%2C+Australia"%2C"California%2C+USA"%5D&s=${onlyUSAndCanadaCensus}`,
    () => {
        test('comparison-american-vs-australia-population-stats', async ({ page }) => {
            expect(await checkboxStatus(page, 'National Census')).toBe('enabled')
            expect(await checkboxStatus(page, 'GHSL')).toBe('enabled')
            await expect.poll(() => dataValues(page)).toEqual(['8.06', '39.5'])
            await checkTextboxes(page, ['National Census'])
            // New South Wales's population is from the National Census too, so neither has one
            await expect.poll(() => dataValues(page)).toEqual([])
            await checkTextboxes(page, ['National Census', 'GHSL'])
            await expect.poll(() => dataValues(page)).toEqual(['8.06', '39.5', '8.09', '40.4'])
        })
    },
    waitForLoading,
)

let ghslLocation: string

urbanstatsFixture(
    'comparison-american-vs-international-population-stats',
    `${target}/comparison.html?longnames=%5B"Delhi%2C+India"%2C"California%2C+USA"%5D&s=${onlyUSAndCanadaCensus}`,
    () => {
        test('comparison-american-vs-international-population-stats', async ({ page }) => {
            // forces GHSL onto the screen. National Census is only enabled by the checkbox
            expect(await checkboxStatus(page, 'National Census')).toBe('enabled')
            expect(await checkboxStatus(page, 'GHSL')).toBe('disabled')
            // these are the values for the National Census
            await expect.poll(() => dataValues(page)).toEqual(['N/A', '39.5', '20.8', '40.4'])
            await checkTextboxes(page, ['National Census'])
            // these are the values for GHSL
            await expect.poll(() => dataValues(page)).toEqual(['20.8', '40.4'])
            ghslLocation = page.url()
            // disabled so this does nothing
            await withEditMode(page, async () => {
                await page.locator('[data-test-id="edit_source Population GHSL"]').click({ force: true })
            })
            expect(page.url()).toBe(ghslLocation)
        })

        test('settings param works correctly on url with just ghsl source checked', async ({ page }, testInfo) => {
            await page.goto(ghslLocation)
            await waitForLoading(page)
            await withEditMode(page, async () => {
                await expect(page.locator('[data-test-id="edit_source Population National Census"]')).not.toBeChecked()
                await expect(page.locator('[data-test-id="edit_source Population GHSL"]')).toBeChecked()
            })
            await screencap(page, testInfo)
        })
    },
    waitForLoading,
)

urbanstatsFixture(
    'comparison-usa-vs-usa',
    `${target}/comparison.html?longnames=%5B"Massachusetts%2C+USA"%2C"California%2C+USA"%5D&s=${onlyUSAndCanadaCensus}`,
    () => {
        test('comparison-usa-vs-usa', async ({ page }) => {
            // both are American states: nothing is forced onto the screen
            expect(await checkboxStatus(page, 'National Census')).toBe('enabled')
            expect(await checkboxStatus(page, 'GHSL')).toBe('enabled')
            // these are the values for the National Census, since GHSL is disabled
            await expect.poll(() => dataValues(page)).toEqual(['7.03', '39.5'])
        })
    },
    waitForLoading,
)

urbanstatsFixture(
    'comparison-usa-vs-usa-netiher',
    `${target}/comparison.html?longnames=%5B"Massachusetts%2C+USA"%2C"California%2C+USA"%5D&s=${neither}`,
    () => {
        test('comparison-usa-vs-usa-netiher', async ({ page }, testInfo) => {
            // should show a warning
            await screencap(page, testInfo)
        })
    },
)

urbanstatsFixture(
    'comparison-city-vs-city',
    `${target}/comparison.html?longnames=%5B"Boston+city%2C+Massachusetts%2C+USA"%2C"Cambridge+city%2C+Massachusetts%2C+USA"%5D`,
    () => {
        test('comparison-city-vs-city', async ({ page }) => {
            await expect(page.locator('img.universe-selector')).toHaveAttribute('alt', 'USA')
        })
    },
)

urbanstatsFixture(
    'comparison-uc-vs-uc-intl',
    `${target}/comparison.html?longnames=%5B"Delhi+%5BNew+Delhi%5D+Urban+Center%2C+India"%2C"Mumbai+Urban+Center%2C+India"%5D`,
    () => {
        test('comparison-uc-vs-uc-intl', async ({ page }) => {
            await expect(page.locator('img.universe-selector')).toHaveAttribute('alt', 'world')
        })
    },
)

urbanstatsFixture('comparison with histogram with data only for second comparee', `${target}/comparison.html?longnames=%5B%22China%22%2C%22USA%22%5D&s=4gm8ETCK5SCX`, () => {
    test('renders successfully', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('comparison with heterogenous data sources', `${target}/comparison.html?longnames=%5B%22USA%22%2C%22Canada%22%2C%22Australia%22%2C%22Germany%22%5D&s=k32AgBaCktXf8M`, () => {
    test('renders us canada australia germany successfully', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })
})
