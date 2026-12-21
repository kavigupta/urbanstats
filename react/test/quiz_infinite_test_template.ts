import { expect, Page } from '@playwright/test'
import { globSync } from 'glob'

import type { TestWindow } from '../src/utils/TestUtils'

import { screencap, target, test, waitForLoading } from './playwright_utils'
import { clickButtons, quizFixture, quizScreencap, replaceLocalStorage, runQuery, safeReload } from './quiz_playwright_utils'
import { runForTest } from './quiz_test_shared'

type Answers = Map<string, ('a' | 'b')[]>

export function collectCorrectAnswers(seeds: string[], version: number): Answers {
    const answers: Answers = new Map()
    test.beforeAll(async ({ browser }) => {
        await runForTest()
        const page = await browser.newPage()
        await page.addInitScript(() => { (window as unknown as TestWindow).playwrightTest = true })
        for (const seed of seeds) {
            await page.goto(`${target}/quiz.html#mode=infinite&seed=${seed}&v=${version}`)
            await replaceLocalStorage(page, {
                quiz_history: JSON.stringify({
                    // false so the quiz ends
                    [`I_${seed}_${version}`]: { correct_pattern: Array(30).fill(false), choices: Array(30).fill('a') },
                }),
            })
            await waitForLoading(page)
            const symbols = page.locator('.quiz_result_comparison_symbol')
            await expect(symbols).toHaveCount(30)
            answers.set(seed, (await symbols.allInnerTexts()).map((text) => {
                switch (text) {
                    case '>':
                        return 'a'
                    case '<':
                        return 'b'
                    default:
                        throw new Error(`unexpected text ${text}`)
                }
            }))
        }
        await page.close()
    })
    return answers
}

export async function provideAnswers(page: Page, start: number, isCorrect: boolean[] | string, seed: string, answers: Answers): Promise<void> {
    const pattern = typeof isCorrect === 'string' ? isCorrect.split('').map(digit => digit === '1') : isCorrect
    const correctAnswers = answers.get(seed)!
    await clickButtons(page, pattern.map((correct, i) => correct === (correctAnswers[start + i] === 'a') ? 'a' : 'b'))
}

export async function goto(page: Page, url: string): Promise<void> {
    await page.goto(url)
    await waitForLoading(page)
}

async function correctIncorrect(page: Page): Promise<boolean[]> {
    const text = await page.locator('#quiz-result-summary-emoji').innerText()
    const result: boolean[] = []
    for (const char of text) {
        if (char === '🟩') {
            result.push(true)
        }
        else if (char === '🟥') {
            result.push(false)
        }
        else if (!/\s/.exec(char)) {
            throw new Error(`unexpected character ${char} in ${text}`)
        }
    }
    return result
}

const localStorageDefault = { persistent_id: '000000000000007', secure_id: '00000003' }

const version = 1

function regressionTestForVersion(testFn: typeof test.only, quizVersion: number): void {
    quizFixture(`version-${quizVersion}-test`, `${target}/quiz.html#mode=infinite&seed=hi&v=${quizVersion}`, localStorageDefault, () => {
        const answers = collectCorrectAnswers(['hi'], quizVersion)

        testFn(`version-${quizVersion}-test`, async ({ page }, testInfo) => {
            const correctPattern = [...Array<boolean>(20).fill(true), ...Array<boolean>(7).fill(false)]
            await provideAnswers(page, 0, correctPattern, 'hi', answers)
            await expect.poll(() => correctIncorrect(page)).toEqual(correctPattern)
            await quizScreencap(page, testInfo, { suffix: '' })
        })
    })
}

// The other regression spec files cover ignoredVersions
export function regressionTestForVersions(testFn: typeof test.only, versions: number[], ignoredVersions: number[]): void {
    const files = globSync('../stored_quizzes/quiz_sampling_info/*.json')
    if (files.length === 0) {
        throw new Error('no files found. Check your cwd')
    }
    const fileVersions = files.map(file => parseInt(/(\d+).json$/.exec(file)![1]))
    for (const quizVersion of fileVersions) {
        if (!versions.includes(quizVersion) && !ignoredVersions.includes(quizVersion)) {
            throw new Error(`Version ${quizVersion} not in versions (${JSON.stringify(versions)}) or ignoredVersions (${JSON.stringify(ignoredVersions)}). This indicates that test harnesses need to be updated to add the newest quiz version.`)
        }
    }

    for (const quizVersion of versions) {
        regressionTestForVersion(testFn, quizVersion)
    }
}

async function expectYourBestScores(page: Page, expected: string): Promise<void> {
    await expect.poll(() => page.locator('#your-best-scores').innerText()).toBe(expected)
}

async function clickAmount(page: Page, amount: string, nth: number): Promise<void> {
    await page.locator('.quiz-audience-statistics-displayed', { hasText: amount }).nth(nth).click()
}

async function lives(page: Page): Promise<('Y' | 'N')[]> {
    return page.locator('.testing-life-display > *').evaluateAll(images => images.map((image) => {
        const kinds = Array.from(image.classList).filter(name => name === 'testing-life-emoji' || name === 'testing-life-emoji-lost')
        if (kinds.length !== 1) {
            throw new Error(`unexpected class names ${image.getAttribute('class')}`)
        }
        return kinds[0] === 'testing-life-emoji' ? 'Y' : 'N'
    }))
}

function juxtastatInfiniteTable(): Promise<string> {
    return runQuery('SELECT user, seed, hex(corrects), score, num_answers from JuxtaStatInfiniteStats ORDER BY seed')
}

async function copyLines(page: Page): Promise<string[]> {
    const copies = await page.evaluateHandle(() => {
        const calls: string[] = []
        navigator.clipboard.writeText = (text) => {
            calls.push(text)
            return Promise.resolve()
        }
        return calls
    })
    await page.locator('button', { hasText: /^Copy$/ }).click()
    await expect.poll(() => copies.evaluate(calls => calls.length)).toBe(1)
    return (await copies.jsonValue())[0].split('\n')
}

const friends = (page: Page): ReturnType<Page['locator']> => page.locator('.testing-friends-section')

const summaryEmoji = (page: Page): ReturnType<Page['locator']> => page.locator('#quiz-result-summary-emoji')

const seedStr = 'deadbeef00'
const param = `#mode=infinite&seed=${seedStr}&v=${version}`

export function quizInfiniteTest0(testFn: typeof test.only): void {
    quizFixture('generate link', `${target}/quiz.html${param}`, localStorageDefault, () => {
        const answers = collectCorrectAnswers([seedStr], version)

        testFn('display-life-lost', async ({ page }) => {
            await expect.poll(() => lives(page)).toEqual(['Y', 'Y', 'Y'])
            await provideAnswers(page, 0, [false], seedStr, answers)
            await expect.poll(() => lives(page)).toEqual(['Y', 'Y', 'N'])
            await provideAnswers(page, 1, [false], seedStr, answers)
            await expect.poll(() => lives(page)).toEqual(['Y', 'N', 'N'])
            await provideAnswers(page, 2, [false], seedStr, answers)
            await expect.poll(() => correctIncorrect(page)).toEqual([false, false, false])
            await expect.poll(juxtastatInfiniteTable).toBe(`7|${seedStr}|00|0|3\n`)
        })

        testFn('display-life-gained', async ({ page }) => {
            await provideAnswers(page, 0, [true, true, true, true], seedStr, answers)
            await expect.poll(() => lives(page)).toEqual(['Y', 'Y', 'Y'])
            await provideAnswers(page, 4, [true], seedStr, answers)
            await expect.poll(() => lives(page)).toEqual(['Y', 'Y', 'Y', 'Y'])
            await provideAnswers(page, 5, [false, false, false, false], seedStr, answers)
            await expect.poll(() => correctIncorrect(page)).toEqual([true, true, true, true, true, false, false, false, false])
            // low bit order first: 1111,1000 0[000,0000]. This becomes 1F 00
            await expect.poll(juxtastatInfiniteTable).toBe(`7|${seedStr}|1F00|5|9\n`)
        })

        testFn('display-life-regained', async ({ page }) => {
            await provideAnswers(page, 0, [false, true, true, true, true], seedStr, answers)
            await expect.poll(() => lives(page)).toEqual(['Y', 'Y', 'N'])
            await provideAnswers(page, 5, [true], seedStr, answers)
            await expect.poll(() => lives(page)).toEqual(['Y', 'Y', 'Y'])
            await provideAnswers(page, 6, [false, false, true, false], seedStr, answers)
            await expect.poll(() => correctIncorrect(page)).toEqual([false, true, true, true, true, true, false, false, true, false])
            // low bit order first: 0111,1100 10[00,0000] This becomes 3E 01
            await expect.poll(juxtastatInfiniteTable).toBe(`7|${seedStr}|3E01|6|10\n`)
        })
    })
}

export function quizInfiniteTest1(testFn: typeof test.only): void {
    quizFixture('generate link', `${target}/quiz.html${param}`, localStorageDefault, () => {
        const answers = collectCorrectAnswers(['deadbeef00', 'deadbeef01', 'deadbeef02', 'deadbeef03', 'deadbeef04', 'deadbeef05'], version)

        async function doNotReportPartial(page: Page): Promise<void> {
            await provideAnswers(page, 0, [false, true, true, true, true], seedStr, answers)
            await goto(page, `${target}/quiz.html#mode=infinite&seed=deadbeef01&v=${version}`)
            await safeReload(page)
            await provideAnswers(page, 0, [false, false, false], 'deadbeef01', answers)
            await expect.poll(() => correctIncorrect(page)).toEqual([false, false, false])
            await expect.poll(juxtastatInfiniteTable).toBe(`7|deadbeef01|00|0|3\n`)
        }

        testFn('do-not-report-partial', async ({ page }) => {
            await doNotReportPartial(page)
        })

        testFn('come-back-to-partially-completed-quiz', async ({ page }) => {
            await doNotReportPartial(page)
            await goto(page, `${target}/quiz.html#mode=infinite&seed=${seedStr}&v=${version}`)
            await provideAnswers(page, 5, [false, false], seedStr, answers)
            await expect.poll(() => correctIncorrect(page)).toEqual([false, true, true, true, true, false, false])
            // low bit order first: 0111,100[0] This becomes 1E
            await expect.poll(juxtastatInfiniteTable).toBe(`7|deadbeef00|1E|4|7\n7|deadbeef01|00|0|3\n`)
            await goto(page, `${target}/quiz.html#mode=infinite&seed=deadbeef01&v=${version}`)
            await expect.poll(() => correctIncorrect(page)).toEqual([false, false, false])
        })

        testFn('main-quiz-redirect', async ({ page }) => {
            await doNotReportPartial(page)
            await goto(page, `${target}/quiz.html#mode=infinite`)
            // should've redirected to unfinished quiz
            await expect(page).toHaveURL(`${target}/quiz.html#mode=infinite&seed=deadbeef00&v=${version}`)
        })

        testFn('several-different-quizzes', async ({ page }, testInfo) => {
            // first score is 12
            await provideAnswers(page, 0, '11110' + '11110' + '11110', seedStr, answers)
            await screencap(page, testInfo)
            expect(await copyLines(page)).toEqual([
                'Juxtastat Infinite 12/∞',
                '',
                '🟩🟩🟩🟩🟥🟩🟩🟩🟩🟥',
                '🟩🟩🟩🟩🟥',
                '',
                '🥇 Personal Best!',
                '',
                `https://juxtastat.org/${param}`,
            ])
            await expect(friends(page)).toHaveText(['On This SeedOverall Best', 'You1212Copy Link'])
            // second score is 14
            await goto(page, `${target}/quiz.html#mode=infinite&seed=deadbeef01&v=${version}`)
            await provideAnswers(page, 0, '11111' + '10' + '11110' + '111100', 'deadbeef01', answers)
            await screencap(page, testInfo)
            expect(await copyLines(page)).toEqual([
                'Juxtastat Infinite 14/∞',
                '',
                '🟩🟩🟩🟩🟩🟩🟥🟩🟩🟩',
                '🟩🟥🟩🟩🟩🟩🟥🟥',
                '',
                '🥇 Personal Best!',
                '',
                `https://juxtastat.org/#mode=infinite&seed=deadbeef01&v=${version}`,
            ])
            await expect(friends(page)).toHaveText(['On This SeedOverall Best', 'You1414Copy Link'])
            // go back to first
            await goto(page, `${target}/quiz.html#mode=infinite&seed=${seedStr}&v=${version}`)
            expect(await copyLines(page)).toEqual([
                'Juxtastat Infinite 12/∞',
                '',
                '🟩🟩🟩🟩🟥🟩🟩🟩🟩🟥',
                '🟩🟩🟩🟩🟥',
                '',
                '🥈 Personal 2nd Best!',
                '',
                `https://juxtastat.org/${param}`,
            ])
            await expectYourBestScores(page, 'Your Best Scores\n14\n#1\n12\n#2')
            await expect(friends(page)).toHaveText(['On This SeedOverall Best', 'You1214Copy Link'])
            // go to third, third score is 8
            await goto(page, `${target}/quiz.html#mode=infinite&seed=deadbeef02&v=${version}`)
            await provideAnswers(page, 0, '11110111100', 'deadbeef02', answers)
            await screencap(page, testInfo)
            expect(await copyLines(page)).toEqual([
                'Juxtastat Infinite 8/∞',
                '',
                '🟩🟩🟩🟩🟥🟩🟩🟩🟩🟥',
                '🟥',
                '',
                '🥉 Personal 3rd Best!',
                '',
                `https://juxtastat.org/#mode=infinite&seed=deadbeef02&v=${version}`,
            ])
            await expectYourBestScores(page, 'Your Best Scores\n14\n#1\n12\n#2\n8\n#3')
            await expect(friends(page)).toHaveText(['On This SeedOverall Best', 'You814Copy Link'])
            // click on the link for first
            await clickAmount(page, '12', 0)
            await expect(page).toHaveURL(`${target}/quiz.html#mode=infinite&seed=${seedStr}&v=${version}`)
            // fourth score ties with first entered
            await goto(page, `${target}/quiz.html#mode=infinite&seed=deadbeef03&v=${version}`)
            await provideAnswers(page, 0, '11110' + '11110' + '11110', 'deadbeef03', answers)
            await screencap(page, testInfo)
            expect(await copyLines(page)).toEqual([
                'Juxtastat Infinite 12/∞',
                '',
                '🟩🟩🟩🟩🟥🟩🟩🟩🟩🟥',
                '🟩🟩🟩🟩🟥',
                '',
                '🥈 Personal 2nd Best!',
                '',
                `https://juxtastat.org/#mode=infinite&seed=deadbeef03&v=${version}`,
            ])
            await expect(friends(page)).toHaveText(['On This SeedOverall Best', 'You1214Copy Link'])
            await expectYourBestScores(page, 'Your Best Scores\n14\n#1\n12\n#2\n12\n#2\n8\n#3')
            await clickAmount(page, '12', 0)
            await expect(page).toHaveURL(`${target}/quiz.html#mode=infinite&seed=deadbeef00&v=${version}`)
            await clickAmount(page, '12', 1)
            await expect(page).toHaveURL(`${target}/quiz.html#mode=infinite&seed=deadbeef03&v=${version}`)
            await clickAmount(page, '12', 1)
            await expect(page).toHaveURL(`${target}/quiz.html#mode=infinite&seed=deadbeef03&v=${version}`)
            // fifth score is 7
            await goto(page, `${target}/quiz.html#mode=infinite&seed=deadbeef04&v=${version}`)
            await provideAnswers(page, 0, '1111011100', 'deadbeef04', answers)
            await screencap(page, testInfo)
            expect(await copyLines(page)).toEqual([
                'Juxtastat Infinite 7/∞',
                '',
                '🟩🟩🟩🟩🟥🟩🟩🟩🟥🟥',
                '',
                `https://juxtastat.org/#mode=infinite&seed=deadbeef04&v=${version}`,
            ])
            await expect(friends(page)).toHaveText(['On This SeedOverall Best', 'You714Copy Link'])
            await expectYourBestScores(page, 'Your Best Scores\n14\n#1\n12\n#2\n12\n#2\n8\n#3\n7\n#4')
            // sixth score is 6
            await goto(page, `${target}/quiz.html#mode=infinite&seed=deadbeef05&v=${version}`)
            await provideAnswers(page, 0, '111011100', 'deadbeef05', answers)
            await screencap(page, testInfo)
            expect(await copyLines(page)).toEqual([
                'Juxtastat Infinite 6/∞',
                '',
                '🟩🟩🟩🟥🟩🟩🟩🟥🟥',
                '',
                `https://juxtastat.org/#mode=infinite&seed=deadbeef05&v=${version}`,
            ])
            await expect(friends(page)).toHaveText(['On This SeedOverall Best', 'You614Copy Link'])
            await expectYourBestScores(page, 'Your Best Scores\n14\n#1\n12\n#2\n12\n#2\n8\n#3\n6\n#5')
            await clickAmount(page, '12', 0)
            await expect(page).toHaveURL(`${target}/quiz.html#mode=infinite&seed=deadbeef00&v=${version}`)
            await expectYourBestScores(page, 'Your Best Scores\n14\n#1\n12\n#2\n12\n#2\n8\n#3')
        })
    })
}

export function quizInfiniteTest2(testFn: typeof test.only): void {
    quizFixture('generate link', `${target}/quiz.html${param}`, localStorageDefault, () => {
        const answers = collectCorrectAnswers([seedStr], version)

        testFn('19-correct', async ({ page }, testInfo) => {
            await provideAnswers(page, 0, Array<boolean>(20).fill(true), seedStr, answers)
            // should have 7 lives
            await expect.poll(() => lives(page)).toEqual(['Y', 'Y', 'Y', 'Y', 'Y', 'Y', 'Y'])
            await provideAnswers(page, 20, Array<boolean>(7).fill(false), seedStr, answers)
            await expect.poll(() => correctIncorrect(page)).toEqual([...Array<boolean>(20).fill(true), ...Array<boolean>(7).fill(false)])

            expect(await copyLines(page)).toEqual([
                'Juxtastat Infinite 20/∞',
                '',
                '🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩',
                '🟩🟩🟩🟩🟩🟩🟩🟩🟩🟩',
                '🟥🟥🟥🟥🟥🟥🟥',
                '',
                '🥇 Personal Best!',
                '',
                `https://juxtastat.org/${param}`,
            ])
            // low bit order first: 1111,1111 1111,1111 1111,0000 000[0,0000] This becomes FF FF 0F 00
            await expect.poll(juxtastatInfiniteTable).toBe(`7|${seedStr}|FFFF0F00|20|27\n`)
            await quizScreencap(page, testInfo, { suffix: '' })
            await page.locator('[data-test-id=juxtastatCompactEmoji]').click()
            await quizScreencap(page, testInfo, { suffix: '' })
            await safeReload(page) // Copied! -> Copy Link
            await expect.poll(() => summaryEmoji(page).innerText()).toBe('🟩2️⃣0️⃣🟥7️⃣')
            expect(await copyLines(page)).toEqual([
                'Juxtastat Infinite 20/∞',
                '',
                '🟩2️⃣0️⃣🟥7️⃣',
                '',
                '🥇 Personal Best!',
                '',
                `https://juxtastat.org/${param}`,
            ])
        })

        testFn('18-correct-emoji-compact', async ({ page }, testInfo) => {
            await provideAnswers(page, 0, Array<boolean>(18).fill(true), seedStr, answers)
            await provideAnswers(page, 18, Array<boolean>(6).fill(false), seedStr, answers)
            await page.locator('[data-test-id=juxtastatCompactEmoji]').click()
            await quizScreencap(page, testInfo, { suffix: '' })
            await safeReload(page) // Copied! -> Copy Link
            await expect.poll(() => summaryEmoji(page).innerText()).toBe('🟩1️⃣8️⃣🟥6️⃣')
            expect(await copyLines(page)).toEqual([
                'Juxtastat Infinite 18/∞',
                '',
                '🟩1️⃣8️⃣🟥6️⃣',
                '',
                '🥇 Personal Best!',
                '',
                `https://juxtastat.org/${param}`,
            ])
            await goto(page, `${target}/quiz.html#date=99`)
            await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
            await expect.poll(() => summaryEmoji(page).innerText()).toBe('🟩🟩🟩🟩🟥')
            expect(await copyLines(page)).toEqual([
                'Juxtastat 99 4/5',
                '',
                '🟩🟩🟩🟩🟥',
                '',
                `https://juxtastat.org/#date=99`,
            ])
        })
    })
}
