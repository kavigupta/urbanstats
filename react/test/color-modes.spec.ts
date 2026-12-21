import { expect, Page } from '@playwright/test'

import { checkTextboxes, screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'
import { clickButtons, quizFixture, quizScreencap, replaceLocalStorage } from './quiz_playwright_utils'
import { exampleQuizHistory } from './quiz_test_shared'

async function screencapAllModes(page: Page, take: (options: { suffix: string }) => Promise<void>): Promise<void> {
    // isVisible doesn't wait for the menu to appear
    await waitForLoading(page)
    const hamburgerMenu = page.locator('.hamburgermenu')
    for (const { suffix, theme, colorblind } of [
        { suffix: '-light', theme: 'Light Mode', colorblind: false },
        { suffix: '-dark', theme: 'Dark Mode', colorblind: false },
        { suffix: '-colorblind', theme: 'Light Mode', colorblind: true },
        { suffix: '-colorblind-dark', theme: 'Dark Mode', colorblind: true },
    ]) {
        const mobile = await hamburgerMenu.isVisible()
        if (mobile) {
            await hamburgerMenu.click()
        }
        const themeSelect = page.locator('.theme-setting select')
        // selectOption leaves the focus where it was, unlike a user choosing a theme
        await themeSelect.focus()
        await themeSelect.selectOption(theme)
        await page.getByRole('checkbox', { name: 'Colorblind Mode', exact: true }).setChecked(colorblind)
        if (mobile) {
            await hamburgerMenu.click()
        }
        await take({ suffix })
    }
}

urbanstatsFixture('color modes article', `${target}/article.html?longname=TN-07+%282023%29%2C+USA`, {}, () => {
    test('article election margins', async ({ page }, testInfo) => {
        await checkTextboxes(page, ['Election'])
        await screencapAllModes(page, options => screencap(page, testInfo, options))
    })
})

urbanstatsFixture(
    'color modes comparison',
    `${target}/comparison.html?longnames=%5B%22Orleans+CDP%2C+Massachusetts%2C+USA%22%2C%22York+Regional+municipality%2C+Ontario%2C+Canada%22%5D&s=6FK4R8LraoXimmdF9X`,
    {},
    () => {
        test('comparison highlighted margins', async ({ page }, testInfo) => {
            await screencapAllModes(page, options => screencap(page, testInfo, options))
        })
    },
)

urbanstatsFixture('color modes statistic table', `${target}/article.html?longname=Indianapolis+IN+HRR%2C+USA`, {}, () => {
    test('statistic table highlighted row', async ({ page }, testInfo) => {
        await page.getByRole('link', { name: 'Population', exact: true }).click()
        await expect(page).toHaveURL(/statistic\.html/)
        await screencapAllModes(page, options => screencap(page, testInfo, options))
    })
})

urbanstatsFixture('color modes histogram', `${target}/article.html?longname=Germany&universe=world`, {}, () => {
    test('histogram', async ({ page }, testInfo) => {
        await waitForLoading(page)
        await page.setViewportSize({ width: 400, height: 800 })
        await page.locator('.expand-toggle').first().click()
        await screencapAllModes(page, options => screencap(page, testInfo, options))
    })
})

urbanstatsFixture('color modes syau', `${target}/syau.html#typ=County&universe=Delaware%2C+USA`, {}, () => {
    test('syau named places', async ({ page }, testInfo) => {
        const syauInput = page.locator('#syau-input')
        await syauInput.pressSequentially('sussex')
        // a recognised place is added to the list and the input clears
        await expect(syauInput).toHaveValue('')
        await screencapAllModes(page, options => screencap(page, testInfo, options))
    })
})

urbanstatsFixture('color modes mapper', `${target}/mapper.html`, {}, () => {
    test('mapper', async ({ page }, testInfo) => {
        await screencapAllModes(page, options => screencap(page, testInfo, { ...options, removeEntireMap: false }))
    })
})

quizFixture('color modes quiz in progress', `${target}/quiz.html#date=99`, { persistent_id: '000000000000007' }, () => {
    test('quiz in progress', async ({ page }, testInfo) => {
        await clickButtons(page, ['a', 'b'])
        await screencapAllModes(page, options => quizScreencap(page, testInfo, options))
    })
})

quizFixture('color modes quiz results', `${target}/quiz.html#date=100`, { quiz_history: JSON.stringify(exampleQuizHistory(2, 100)) }, () => {
    test('quiz results', async ({ page }, testInfo) => {
        await screencapAllModes(page, options => quizScreencap(page, testInfo, options))
    })
})

quizFixture('color modes quiz friends', `${target}/quiz.html#date=99`, { persistent_id: '000000a' }, () => {
    test('quiz friends', async ({ page }, testInfo) => {
        const friends = page.locator('.testing-friends-section')
        const addFriend = async (name: string, id: string): Promise<void> => {
            await page.getByPlaceholder('Friend Name').fill(name)
            await page.getByPlaceholder('Friend ID or Email').fill(id)
            await page.getByRole('button', { name: 'Add', exact: true }).click()
        }

        await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
        await expect(friends).toHaveText(['YouyyyynCopy Link'])
        const aliceLocalStorage = await page.evaluate(() => Object.fromEntries(Object.entries<string>(localStorage)))

        await replaceLocalStorage(page, { persistent_id: '000000b' })
        await clickButtons(page, ['b', 'b', 'b', 'b', 'b'])
        await expect(friends).toHaveText(['YounnnnyCopy Link'])
        await addFriend('Alice', '000000a')
        await expect(friends).toHaveText(['YounnnnyCopy Link', 'AliceAsk Alice to add youRemove'])

        await replaceLocalStorage(page, aliceLocalStorage)
        await addFriend('Bob', '000000b')
        await expect(friends).toHaveText(['YouyyyynCopy Link', 'BobnnnnyRemove'])
        await screencapAllModes(page, options => quizScreencap(page, testInfo, options))
    })
})

// This quiz history opens the quiz on its results page, which shows the correct answers
quizFixture('color modes infinite', `${target}/quiz.html#mode=infinite&seed=deadbeef00&v=1`, {
    quiz_history: JSON.stringify({ I_deadbeef00_1: { correct_pattern: Array(30).fill(false), choices: Array(30).fill('a') } }),
}, () => {
    test('infinite life lost', async ({ page }, testInfo) => {
        const symbols = page.locator('.quiz_result_comparison_symbol')
        await expect(symbols).toHaveCount(30)
        const [first, second] = await symbols.allInnerTexts()

        await replaceLocalStorage(page, { persistent_id: '000000000000007', secure_id: '00000003' })
        await clickButtons(page, [first === '>' ? 'a' : 'b', second === '>' ? 'b' : 'a'])
        await screencapAllModes(page, options => quizScreencap(page, testInfo, options))
    })
})
