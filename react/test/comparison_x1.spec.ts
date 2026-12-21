import { comparisonPage, downloadCSV, downloadImage, saveSnapshot, screencap, target, test, urbanstatsFixture, waitForSelectedSearchResult } from './playwright_utils'

urbanstatsFixture('transpose comparision', `${target}/comparison.html?longnames=%5B%22China%22%2C%22USA%22%2C%22Japan%22%2C%22Indonesia%22%5D&s=6TunChiToWxwZeDP`, {}, () => {
    test('renders transpose comparision', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })

    test('transpose screencap', async ({ page }, testInfo) => {
        await downloadImage(page, testInfo)
    })

    test('transpose csv export', async ({ page }, testInfo) => {
        saveSnapshot(testInfo, 'csv-export-transpose-comparison.csv', await downloadCSV(page))
    })
})

urbanstatsFixture('scrolling transpose comparison', `${target}/comparison.html?longnames=%5B"Santa+Clarita+city%2C+California%2C+USA"%2C"Santa+Clara+city%2C+California%2C+USA"%2C"Boston+city%2C+Massachusetts%2C+USA"%2C"San+Francisco+city%2C+California%2C+USA"%2C"Denver+city%2C+Colorado%2C+USA"%5D&s=8gkGqBdgQkNpHJZ`, {}, () => {
    test('renders scrolling transpose comparision', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })

    test('scrolling transpose csv export', async ({ page }, testInfo) => {
        saveSnapshot(testInfo, 'csv-export-scrolling-transpose-comparison.csv', await downloadCSV(page))
    })
})

urbanstatsFixture('mobile transpose', `${target}/comparison.html?longnames=%5B%22California%2C+USA%22%2C%22Texas%2C+USA%22%2C%22Florida%2C+USA%22%5D&s=2EoPvra9nrE8zYq`, {
    beforeEach: async (page) => {
        await page.setViewportSize({ width: 400, height: 800 })
    },
}, () => {
    test('renders mobile transpose correctly', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })

    test('mobile transpose screencap', async ({ page }, testInfo) => {
        await downloadImage(page, testInfo)
    })
})

urbanstatsFixture('transpose with duplicate', `${target}/comparison.html?longnames=%5B%22California%2C+USA%22%2C%22Texas%2C+USA%22%2C%22Florida%2C+USA%22%2C%22Texas%2C+USA%22%5D&s=k32AgBaBU3tCGR`, {}, () => {
    test('removing duplicate does not glitch out', async ({ page }, testInfo) => {
        await page.locator('[data-test-id=manipulation-button-delete]').nth(3).click()
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('comparison add many cities', comparisonPage(['Los Angeles city, California, USA']), {}, () => {
    for (const platform of ['desktop', 'mobile']) {
        test(`comparison-add-many-cities-${platform}`, async ({ page }, testInfo) => {
            if (platform === 'mobile') {
                await page.setViewportSize({ width: 400, height: 800 })
            }

            await screencap(page, testInfo)

            const citiesToAdd = [
                'New York city, New York, USA',
                'Denver city, Colorado, USA',
                'Anchorage municipality, Alaska, USA',
                'Houston city, Texas, USA',
                'Miami city, Florida, USA',
                'Chicago city, Illinois, USA',
            ]
            for (const city of citiesToAdd) {
                const input = page.locator('input[placeholder="Name"]')
                await input.click()
                await input.pressSequentially(city)
                await waitForSelectedSearchResult(page)
                await page.keyboard.press('Enter')
                await screencap(page, testInfo)
                await downloadImage(page, testInfo)
            }
        })
    }
})

urbanstatsFixture('comparison with histogram in the middle of two columns transposed', `${target}/comparison.html?longnames=%5B%22District+of+Columbia%2C+USA%22%2C%22Nevada%2C+USA%22%2C%22Arizona%2C+USA%22%2C%22Utah%2C+USA%22%2C%22New+York%2C+USA%22%2C%22Washington%2C+USA%22%2C%22Idaho%2C+USA%22%2C%22Montana%2C+USA%22%5D&s=SAaYfgWFQJBoK9dB`, {}, () => {
    test('renders comparison with histogram in the middle of two columns transposed', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
        await downloadImage(page, testInfo)
    })
})
