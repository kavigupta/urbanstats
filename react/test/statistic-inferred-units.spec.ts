import { expect, Locator, Page } from '@playwright/test'

import { dataValues, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const loaded = { beforeEach: waitForLoading }

async function rows(page: Page): Promise<string[]> {
    const values = await dataValues(page)
    const units = await page.locator('div[class*=value_unit]').allInnerTexts()
    return values.map((value, index) => `${value} ${units[index] ?? ''}`.trim())
}

function columnName(page: Page): Locator {
    return page.locator('[data-test-id="statistic-link"]')
}

/** Thirteen judicial circuits, so that a page of them is quick to draw. */
function tableOf(values: string): string {
    return `${target}/statistic.html?uss=${encodeURIComponent(`customNode(""); condition (true); table(columns=[column(values=${values})])`)}&article_type=Judicial+Circuit&start=1&amount=3&order=descending&universe=USA`
}

urbanstatsFixture('people over an area', tableOf('population / area'), loaded, () => {
    test('people over an area are people per unit of area', async ({ page }) => {
        await expect.poll(() => rows(page)).toEqual(['3\u202f897 /\u00a0km2', '163 /\u00a0km2', '148 /\u00a0km2'])
    })
})

urbanstatsFixture('a ratio of two densities', tableOf('density_pw_1km / density_pw_2km'), loaded, () => {
    test('a ratio of two densities is of no kind at all', async ({ page }) => {
        await expect.poll(() => rows(page)).toEqual(['1.22', '1.22', '1.21'])
    })
})

urbanstatsFixture('a difference of two temperatures', tableOf('high_temp - low_temp'), loaded, () => {
    test('a difference of two temperatures is a number of degrees', async ({ page }) => {
        await expect.poll(() => rows(page)).toEqual(['+22.3 °F', '+19.1 °F', '+18.3 °F'])
    })

    test('a reader in Celsius reads that difference as one', async ({ page }) => {
        await page.locator('[data-test-id=temperature_select]').selectOption('celsius')
        // twenty-two Fahrenheit degrees between the day's high and its low is twelve Celsius degrees,
        // where a reading of 22.3°F would be 5.4 below freezing
        await expect.poll(() => rows(page)).toEqual(['+12.4 °C', '+10.6 °C', '+10.2 °C'])
    })
})

urbanstatsFixture('several columns at once', `${target}/statistic.html?uss=${encodeURIComponent('customNode(""); condition (true); table(columns=[column(values=high_temp), column(values=high_temp - low_temp), column(values=population / area)])')}&article_type=Judicial+Circuit&start=1&amount=2&order=descending&universe=USA`, loaded, () => {
    test('each column of a table is written in its own units', async ({ page }) => {
        await expect.poll(() => rows(page)).toEqual(['78.3 °F', '+19.1 °F', '39.4 /\u00a0km2', '77.5 °F', '+15.8 °F', '85.2 /\u00a0km2'])
    })
})

urbanstatsFixture('the size of a reading and of a difference', tableOf('abs(high_temp)'), loaded, () => {
    test('the size of a reading is the size of the number it is written as', async ({ page }) => {
        // a reading's size doesn't convert between scales, so the column keeps the Fahrenheit numbers as written
        await expect.poll(() => rows(page)).toEqual(['78.3', '77.5', '69.5'])
    })
})

urbanstatsFixture('the size of a difference', tableOf('abs(high_temp - low_temp)'), loaded, () => {
    test('the size of a difference is a number of degrees', async ({ page }) => {
        await expect.poll(() => rows(page)).toEqual(['+22.3 °F', '+19.1 °F', '+18.3 °F'])
    })
})

urbanstatsFixture('residuals of a regression', `${target}/statistic.html?uss=${encodeURIComponent('regr = regression(y=commute_transit, x1=ln(density_pw_1km))\ncondition (true)\ntable(columns=[column(values=regr.residuals)])')}&article_type=Judicial+Circuit&start=1&amount=3&order=descending&universe=USA`, loaded, () => {
    test('what a regression did not expect is a difference of shares', async ({ page }) => {
        // above expectation, which is what the sign is there to say
        await expect.poll(() => rows(page)).toEqual(['+9.92 %', '+3.26 %', '+3.21 %'])
    })
})

urbanstatsFixture('a logarithm of a quantity', tableOf('ln(high_temp)'), loaded, () => {
    test('a logarithm names what its argument was read in', async ({ page }) => {
        await expect(columnName(page)).toHaveText('ln(Mean high temp [in °F])')
    })

    test('and keeps naming it that to a reader in Celsius, the logarithm being of the Fahrenheit number', async ({ page }) => {
        await page.locator('[data-test-id=temperature_select]').selectOption('celsius')
        await expect(columnName(page)).toHaveText('ln(Mean high temp [in °F])')
    })
})

urbanstatsFixture('a column named after what it is measured against', tableOf('maximum(high_temp, 80)'), loaded, () => {
    test('a number a script names is written in the units it is read from', async ({ page }) => {
        await expect(columnName(page)).toHaveText('max(Mean high temp, 80°F)')
    })

    test('a reader in Celsius is given that number in Celsius', async ({ page }) => {
        await page.locator('[data-test-id=temperature_select]').selectOption('celsius')
        await expect(columnName(page)).toHaveText('max(Mean high temp, 26.7°C)')
        // the same name flattened to a string, for the screen reader and for the tab
        await expect(page.locator('[aria-label^="Sort by max"]')).toHaveAttribute('aria-label', 'Sort by max(Mean high temp, 26.7°C), currently descending')
        await expect(page).toHaveTitle('max(Mean high temp, 26.7°C)')
    })
})

const everything = `${target}/statistic.html?uss=${encodeURIComponent(`customNode(""); condition (commute_bike > 0.004 & high_temp > 60); table(columns=[
    column(values=population / area),
    column(values=high_temp - low_temp),
    column(values=maximum(commute_bike, 0.05)),
    column(values=population ** 0.5)
])`)}&article_type=Judicial+Circuit&start=1&amount=2&order=descending&universe=USA`

urbanstatsFixture('a filtered table of four derived columns', everything, loaded, () => {
    test('every column of a filtered table is named and written in what the script works out', async ({ page }) => {
        await expect(columnName(page)).toHaveText(['Population ÷ Area', 'Mean high temp − Mean low temp', 'max(Commute Bike %, 5%)', 'Population0.5'])
        await expect.poll(() => rows(page)).toEqual([
            '3\u202f897 /\u00a0km2', '+16.8 °F', '5.00 %', '830 people0.5',
            '163 /\u00a0km2', '+15.9 °F', '5.00 %', '4\u202f825 people0.5',
        ])
    })
})

urbanstatsFixture('a quantity with no writing', tableOf('population ** 0.5'), loaded, () => {
    test('a root of a count is written plainly rather than failing', async ({ page }) => {
        // to three figures, as anything in no known unit is, rather than whole as a count of people is
        await expect.poll(() => rows(page)).toEqual(['8\u202f176 people0.5', '6\u202f105 people0.5', '6\u202f063 people0.5'])
    })
})

urbanstatsFixture('a concentration over an area', tableOf('pm25_pollution * area'), loaded, () => {
    test('a mass in a volume over an area is a mass over a length', async ({ page }) => {
        // micrograms per cubic metre times square kilometres works out as grams to the centimetre
        await expect.poll(() => rows(page)).toEqual(['304 kg/cm', '94.0 kg/cm', '85.2 kg/cm'])
    })
})

urbanstatsFixture('one over a concentration', tableOf('1 / pm25_pollution'), loaded, () => {
    test('a number written over a quantity inverts that quantity', async ({ page }) => {
        await expect(columnName(page)).toHaveText('1 \u00f7 PW Mean PM2.5 Pollution')
        await expect.poll(() => rows(page)).toEqual(['159 m3/mg', '155 m3/mg', '149 m3/mg'])
    })
})

urbanstatsFixture('a root of a concentration', tableOf('sqrt(pm25_pollution)'), loaded, () => {
    test('a root of a quantity of two dimensions takes the root of both', async ({ page }) => {
        await expect.poll(() => rows(page)).toEqual(['92.5 g0.5/km1.5', '87.8 g0.5/km1.5', '87.6 g0.5/km1.5'])
    })
})

urbanstatsFixture('a difference of temperatures times an area', tableOf('(high_temp - low_temp) * area'), loaded, () => {
    test('a difference of two readings can be multiplied, where a reading cannot', async ({ page }) => {
        await expect(columnName(page)).toHaveText('(Mean high temp \u2212 Mean low temp) \u00d7 Area')
        await expect.poll(() => rows(page)).toEqual(['+61\u202f408\u202f742 \u00b0F\u00b7km2', '+32\u202f447\u202f280 \u00b0F\u00b7km2', '+23\u202f160\u202f823 \u00b0F\u00b7km2'])
    })
})
