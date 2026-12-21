import { expect, Locator, Page } from '@playwright/test'

import { downloadImage, screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'
import { safeReload } from './quiz_playwright_utils'

function syauInput(page: Page): Locator {
    return page.locator('input[id="syau-input"]')
}

// The input is uncontrolled and guesses on each keystroke, so type rather than fill
async function addInputText(page: Page, text: string, expected?: string): Promise<void> {
    await syauInput(page).pressSequentially(text)
    await expect(syauInput(page)).toHaveValue(expected ?? text)
}

async function clearInputText(page: Page): Promise<void> {
    await syauInput(page).press('Control+a')
    await syauInput(page).press('Delete')
}

async function expectSyauPredictions(page: Page, expected: string[]): Promise<void> {
    await expect(page.locator('.testing-syau-named')).toHaveText(expected, { useInnerText: true })
}

async function assertCopy(page: Page, expected: string[]): Promise<void> {
    const copies = await page.evaluateHandle(() => {
        const calls: string[] = []
        navigator.clipboard.writeText = (text) => {
            calls.push(text)
            return Promise.resolve()
        }
        return calls
    })
    await page.getByRole('button', { name: 'Copy', exact: true }).click()
    await expect.poll(() => copies.jsonValue()).toEqual(expected)
}

async function assertText(page: Page, expected: string): Promise<void> {
    await expect(page.locator('#test-syau-status')).toHaveText(expected, { useInnerText: true })
}

function syauFixture(name: string, hash: string, body: () => void): void {
    urbanstatsFixture(name, `${target}/syau.html${hash}`, { beforeEach: waitForLoading }, body)
}

syauFixture('california-cities', '#typ=City&universe=California%2C+USA', () => {
    test('los-angeles', async ({ page }) => {
        await addInputText(page, 'Los Angele')
        await expectSyauPredictions(page, [])
        await addInputText(page, 's', '')
        await expectSyauPredictions(page, ['1. Los Angeles city'])
    })

    test('oakland', async ({ page }) => {
        await addInputText(page, 'Oakland', 'land')
        await expectSyauPredictions(page, [
            '421. Oak Park CDP',
            '510. Oak Hills CDP',
            '604. Oak View CDP',
            '1300. Oak Shores CDP',
            '1436. Oak Run CDP',
        ])
        await clearInputText(page)
        await addInputText(page, 'Oakland', '')
        await expectSyauPredictions(page, [
            '8. Oakland city',
            '421. Oak Park CDP',
            '510. Oak Hills CDP',
            '604. Oak View CDP',
            '1300. Oak Shores CDP',
            '1436. Oak Run CDP',
        ])
    })

    test('oakland-require-enter', async ({ page }) => {
        await page.locator('[data-test-id=syauRequireEnter]').click()
        await addInputText(page, 'Oakland', 'Oakland')
        await expectSyauPredictions(page, [])
        await syauInput(page).press('Enter')
        await expect(syauInput(page)).toHaveValue('')
        await expectSyauPredictions(page, ['8. Oakland city'])
        await addInputText(page, 'San Francisc', 'San Francisc')
        await syauInput(page).press('Enter')
        // clears input, in this mode. Does not give a correct answer.
        await expect(syauInput(page)).toHaveValue('')
        await expectSyauPredictions(page, ['8. Oakland city'])
        await page.locator('[data-test-id=syauRequireEnter]').click()
        await addInputText(page, 'Oakland', 'land')
        await expectSyauPredictions(page, [
            '8. Oakland city',
            '421. Oak Park CDP',
            '510. Oak Hills CDP',
            '604. Oak View CDP',
            '1300. Oak Shores CDP',
            '1436. Oak Run CDP',
        ])
    })

    test('oak-partial', async ({ page }, testInfo) => {
        await addInputText(page, 'Oak', '')
        await downloadImage(page, testInfo)
        await expectSyauPredictions(page, [
            '421. Oak Park CDP',
            '510. Oak Hills CDP',
            '604. Oak View CDP',
            '1300. Oak Shores CDP',
            '1436. Oak Run CDP',
        ])
        await addInputText(page, 'Oak', 'Oak')
        await downloadImage(page, testInfo)
        await screencap(page, testInfo)
        await downloadImage(page, testInfo)
    })

    test('la-canada', async ({ page }) => {
        await addInputText(page, 'la canada flintridge', '')
        await expectSyauPredictions(page, ['344. La Cañada Flintridge city'])
    })

    test('ventura', async ({ page }) => {
        await addInputText(page, 'san buenaventura', '')
        await expectSyauPredictions(page, ['61. San Buenaventura (Ventura) city'])
    })

    test('oakland-simulate-autocomplete', async ({ page }) => {
        await syauInput(page).fill('Oakland ')
        await expect(syauInput(page)).toHaveValue('')
        await expectSyauPredictions(page, ['8. Oakland city'])
    })

    test('round-down', async ({ page }, testInfo) => {
        await addInputText(page, 'san francisco', '')
        await addInputText(page, 'san diego', '')
        await addInputText(page, 'fresno', '')
        await downloadImage(page, testInfo)
        await assertCopy(page, [
            'I named 3/1607 Cities in California, USA\n'
            + '(7% of the population)\n'
            + '\n'
            + '🟥🟥🟥🟥🟥🟥🟥🟥🟥🟥\n'
            + '\n'
            + `https://soyoureanurbanist.org/#typ=City&universe=California,%20USA`,
        ])
        await assertText(page, '3/1607 Cities named, which is 7% of the total population.')
        await safeReload(page)
        await addInputText(page, 'los angeles', '')
        await downloadImage(page, testInfo)
        await screencap(page, testInfo)
        await downloadImage(page, testInfo)
        await assertCopy(page, [
            'I named 4/1607 Cities in California, USA\n'
            + '(18% of the population)\n'
            + '\n'
            + '🟩🟥🟥🟥🟥🟥🟥🟥🟥🟥\n'
            + '\n'
            + `https://soyoureanurbanist.org/#typ=City&universe=California,%20USA`,
        ])
        await assertText(page, '4/1607 Cities named, which is 18% of the total population.')
    })

    test('suffix-normal', async ({ page }) => {
        await addInputText(page, 'huntington', '')
        await expectSyauPredictions(page, [
            '23. Huntington Beach city',
            '169. Huntington Park city',
        ])
    })

    test('suffix-works', async ({ page }) => {
        await page.locator('[data-test-id=syauRequireEnter]').click()
        await addInputText(page, 'huntington beach', 'huntington beach')
        await expectSyauPredictions(page, [])
        await syauInput(page).press('Enter')
        await expect(syauInput(page)).toHaveValue('')
        await expectSyauPredictions(page, [
            '23. Huntington Beach city',
        ])
    })
})

syauFixture('california-counties', '#typ=County&universe=California%2C+USA', () => {
    test('los angeles with box checked', async ({ page }) => {
        await page.locator('[data-test-id=syauRequireEnter]').click()
        await addInputText(page, 'los angeles', 'los angeles')
        await expectSyauPredictions(page, [])
        await syauInput(page).press('Enter')
        await expect(syauInput(page)).toHaveValue('')
        await expectSyauPredictions(page, ['1. Los Angeles County'])
    })
})

syauFixture('missouri-cities', '#typ=City&universe=Missouri%2C+USA', () => {
    test('o-fallon', async ({ page }) => {
        await addInputText(page, 'o', '')
        await addInputText(page, 'o\'fallon', '')
        await expectSyauPredictions(page, ['7. O\'Fallon city', '865. Chain-O-Lakes village'])
    })

    test('o-fallon-smartquote', async ({ page }) => {
        await addInputText(page, 'o', '')
        await addInputText(page, 'o’fallon', '')
        await expectSyauPredictions(page, ['7. O\'Fallon city', '865. Chain-O-Lakes village'])
    })
})

syauFixture('usa-urban-areas', '#typ=Urban+Area&universe=USA', () => {
    test('boise-ua', async ({ page }) => {
        await addInputText(page, 'boise', '')
        await expectSyauPredictions(page, ['94. Boise City [Urban Area]'])
    })

    test('louisville-ua', async ({ page }) => {
        await addInputText(page, 'louisville', '')
        await expectSyauPredictions(page, ['48. Louisville/Jefferson County [Urban Area]', '320. Lafayette-Erie-Louisville [Urban Area]'])
    })

    test('st-louis-ua', async ({ page }) => {
        await addInputText(page, 'st louis', '')
        await expectSyauPredictions(page, ['22. St. Louis [Urban Area]', '1003. Alma-St. Louis [Urban Area]'])
    })

    test('st.-louis-ua', async ({ page }) => {
        await addInputText(page, 'st. louis', '')
        await expectSyauPredictions(page, ['22. St. Louis [Urban Area]', '1003. Alma-St. Louis [Urban Area]'])
    })

    test('los-angeles-ua', async ({ page }) => {
        await addInputText(page, 'los angeles', '')
        await expectSyauPredictions(page, ['2. Los Angeles-Long Beach-Anaheim [Urban Area]'])
    })

    test('anaheim-ua', async ({ page }) => {
        await addInputText(page, 'anaheim', '')
        await expectSyauPredictions(page, ['2. Los Angeles-Long Beach-Anaheim [Urban Area]'])
    })
})

syauFixture('us-urban-centers', '#typ=Urban+Center&universe=USA', () => {
    test('washington-dc-urban-center', async ({ page }) => {
        await addInputText(page, 'washington dc', '')
        await expectSyauPredictions(page, ['10. Washington D.C. Urban Center'])
    })

    test('tijuana-urban-center', async ({ page }) => {
        await addInputText(page, 'tijuana', '')
        await expectSyauPredictions(page, ['8. Tijuana Urban Center'])
    })
})

syauFixture('delaware-counties', '#typ=County&universe=Delaware%2C+USA', () => {
    test('sussex-delaware', async ({ page }) => {
        // This test makes sure that something with only 3 elements works properly.
        await addInputText(page, 'sussex', '')
        await expectSyauPredictions(page, ['2. Sussex County'])
    })
})

syauFixture('canada-cma', '#typ=CA+CMA&universe=Canada', () => {
    test('toronto-cma', async ({ page }) => {
        await addInputText(page, 'toronto', '')
        await expectSyauPredictions(page, ['1. Toronto CMA'])
    })

    test('montreal-cma', async ({ page }) => {
        await addInputText(page, 'montreal', '')
        await expectSyauPredictions(page, ['2. Montréal CMA'])
    })
})

syauFixture('australia-lga', '#typ=AU+LGA&universe=Australia', () => {
    test('brisbane-lga', async ({ page }) => {
        await addInputText(page, 'brisbane', '')
        await expectSyauPredictions(page, ['1. Brisbane LGA'])
    })

    test('gold-coast-lga', async ({ page }) => {
        await addInputText(page, 'gold coast', '')
        await expectSyauPredictions(page, ['2. Gold Coast LGA'])
    })
})

syauFixture('nevada-counties', '#typ=County&universe=Nevada%2C+USA', () => {
    test('more-precise-percentages', async ({ page }, testInfo) => {
        await addInputText(page, 'clark', '')
        await assertText(page, '1/17 Counties named, which is 73% of the total population.')
        await assertCopy(page, [
            'I named 1/17 Counties in Nevada, USA\n'
            + '(73% of the population)\n'
            + '\n'
            + '🟩🟩🟩🟩🟩🟩🟩🟥🟥🟥\n'
            + '\n'
            + `https://soyoureanurbanist.org/#typ=County&universe=Nevada,%20USA`,
        ])
        await downloadImage(page, testInfo)
        await safeReload(page)
        await addInputText(page, 'washoe', '')
        await addInputText(page, 'lyon', '')
        await assertText(page, '3/17 Counties named, which is 90.5% of the total population.')
        await assertCopy(page, [
            'I named 3/17 Counties in Nevada, USA\n'
            + '(90.5% of the population)\n'
            + '\n'
            + '🟩🟩🟩🟩🟩🟩🟩🟩🟩🟥\n'
            + '\n'
            + `https://soyoureanurbanist.org/#typ=County&universe=Nevada,%20USA`,
        ])
        await downloadImage(page, testInfo)
        await safeReload(page)
        await addInputText(page, 'carson', '')
        await addInputText(page, 'elko', '')
        await addInputText(page, 'nye', '')
        await addInputText(page, 'douglas', '')
        await addInputText(page, 'churchill', '')
        await addInputText(page, 'humboldt', '')
        await addInputText(page, 'white pine', '')
        await assertText(page, '10/17 Counties named, which is 99.09% of the total population.')
        await assertCopy(page, [
            'I named 10/17 Counties in Nevada, USA\n'
            + '(99.09% of the population)\n'
            + '\n'
            + '🟩🟩🟩🟩🟩🟩🟩🟩🟩🟥\n'
            + '\n'
            + `https://soyoureanurbanist.org/#typ=County&universe=Nevada,%20USA`,
        ])
        await downloadImage(page, testInfo)
        await safeReload(page)
        await addInputText(page, 'pershing', '')
        await addInputText(page, 'lander', '')
        await addInputText(page, 'mineral', '')
        await addInputText(page, 'lincoln', '')
        await addInputText(page, 'storey', '')
        await assertText(page, '15/17 Counties named, which is 99.917% of the total population.')
        await assertCopy(page, [
            'I named 15/17 Counties in Nevada, USA\n'
            + '(99.917% of the population)\n'
            + '\n'
            + '🟩🟩🟩🟩🟩🟩🟩🟩🟩🟥\n'
            + '\n'
            + `https://soyoureanurbanist.org/#typ=County&universe=Nevada,%20USA`,
        ])
        await downloadImage(page, testInfo)
        await safeReload(page)
        await addInputText(page, 'eureka', '')
        await addInputText(page, 'esmeralda', '')
        await assertText(page, '17/17 Counties named, which is 100% of the total population.')
        await assertCopy(page, [
            'I named 17/17 Counties in Nevada, USA\n'
            + '(100% of the population)\n'
            + '\n'
            + '🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩\n'
            + '\n'
            + `https://soyoureanurbanist.org/#typ=County&universe=Nevada,%20USA`,
        ])
    })
})

syauFixture('ca-ridings', '#typ=CA%20Riding&universe=Canada', () => {
    test('canada-ridings', async ({ page }) => {
        await addInputText(page, '-', '-')
        await expectSyauPredictions(page, [])
        await addInputText(page, 'madawaska', '')
        await expectSyauPredictions(page, [
            '329. Madawaska--Restigouche (Riding) (2015)',
        ])
    })
})

syauFixture('au-federal-electorates', '#typ=AU%20Federal%20Electorate&universe=Australia', () => {
    test('australia-federal-electorates', async ({ page }) => {
        await addInputText(page, 'kingsford smith', '')
        await expectSyauPredictions(page, ['32. Kingsford Smith Division (2025)'])
    })
})

syauFixture('morocco-urban-centers', '#typ=Urban+Center&universe=Morocco', () => {
    test('guesses of renamed and removed urban centers', async ({ page }) => {
        await page.evaluate(() => {
            localStorage.setItem('syau_history', JSON.stringify({
                'Urban Center-Morocco': {
                    guessed: [
                        'Casablanca Urban Center, Morocco',
                        'Youssoufia ⵍⵉⵡⵙⵓⴼⵉⵢⴰ اليوسفية Urban Center, Morocco',
                        'Nonexistent Urban Center, Morocco',
                    ],
                },
            }))
        })
        await safeReload(page)
        await assertText(page, '2/65 Urban Centers named, which is 23% of the total population.')
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem('syau_history')!) as unknown)).toEqual({
            'Urban Center-Morocco': {
                guessed: [
                    'Casablanca Urban Center, Morocco',
                    'Youssoufia Urban Center, Morocco',
                    'Nonexistent Urban Center, Morocco',
                ],
            },
        })
        await addInputText(page, 'Youssoufia')
        await assertText(page, '2/65 Urban Centers named, which is 23% of the total population.')
    })
})
