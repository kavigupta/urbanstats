import fs from 'fs/promises'
import { gzipSync } from 'zlib'

import { expect, Locator, Page } from '@playwright/test'
import { execa } from 'execa'

import { download, screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'
import { clickButtons, quizScreencap, replaceLocalStorage, runQuery, safeClearLocalStorage, safeReload } from './quiz_playwright_utils'
import { exampleQuizHistory, quizBackendPort, quizDatabase, runForTest } from './quiz_test_shared'

type Platform = 'desktop' | 'mobile'

/** Each test starts with a quiz database made from `sqlStatements`. */
function seededQuizFixture(name: string, url: string, newLocalStorage: Record<string, string>, sqlStatements: string, platform: Platform, body: () => void): void {
    urbanstatsFixture(name, url, {
        beforeEach: async (page) => {
            await fs.rm(quizDatabase, { force: true })
            await execa('sqlite3', [quizDatabase], { input: sqlStatements })
            await runForTest()
            await replaceLocalStorage(page, newLocalStorage)
            if (platform === 'mobile') {
                await page.setViewportSize({ width: 400, height: 800 })
            }
            await waitForLoading(page)
        },
    }, body)
}

function juxtastatTable(): Promise<string> {
    return runQuery('SELECT user, day, corrects from JuxtaStatIndividualStats')
}

function retrostatTable(): Promise<string> {
    return runQuery('SELECT user, week, corrects from JuxtaStatIndividualStatsRetrostat')
}

function secureIdTable(): Promise<string> {
    return runQuery('SELECT user, secure_id from JuxtaStatUserSecureID')
}

function quizHistory(page: Page): Promise<unknown> {
    return page.evaluate(() => JSON.parse(localStorage.getItem('quiz_history')!) as unknown)
}

// innerText rather than toHaveText, which reads textContent and so misses the line break in a long emoji row
async function expectInnerText(locator: Locator, expected: string): Promise<void> {
    await expect.poll(() => locator.innerText()).toBe(expected)
}

async function checkText(page: Page, words: string, emoji: string): Promise<void> {
    await expectInnerText(page.locator('#quiz-result-summary-words'), words)
    await expectInnerText(page.locator('#quiz-result-summary-emoji'), emoji)
}

async function goto(page: Page, path: string): Promise<void> {
    await page.goto(`${target}${path}`)
    await waitForLoading(page)
}

function buttonWithText(page: Page, text: string): Locator {
    return page.locator('button', { hasText: new RegExp(`^${text}$`) })
}

function nextQuizLink(page: Page): Locator {
    return page.locator('a', { hasText: /^Next Quiz$/ })
}

/** Returns the texts written to the clipboard from now on. */
async function mockClipboard(page: Page): Promise<() => Promise<string[]>> {
    const calls = await page.evaluateHandle(() => {
        const writes: string[] = []
        navigator.clipboard.writeText = (text) => {
            writes.push(text)
            return Promise.resolve()
        }
        return writes
    })
    return () => calls.jsonValue()
}

async function copyShareLink(page: Page): Promise<string> {
    const copies = await mockClipboard(page)
    await buttonWithText(page, 'Copy').click()
    await expect.poll(copies).toHaveLength(1)
    return (await copies())[0]
}

async function uploadQuizHistory(page: Page, contents: unknown): Promise<void> {
    const fileChooser = page.waitForEvent('filechooser')
    await buttonWithText(page, 'Import Quiz History').click()
    await (await fileChooser).setFiles({ name: 'quiz_history.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(contents, null, 2)) })
}

function customQuizURL(quiz: object): string {
    const quizStr = JSON.stringify(quiz)
    const quizBuffer = Buffer.from(quizStr)
    const quizBufferGzip = gzipSync(quizBuffer)
    const quizBase64 = quizBufferGzip.toString('base64')
    const params = new URLSearchParams()
    params.set('mode', 'custom')
    params.set('quizContent', quizBase64)
    const url = `${target}/quiz.html#${params.toString()}`
    return url
}

export function quizTest(testFn: typeof test.only, { platform }: { platform: Platform }): void {
    seededQuizFixture(
        'quiz clickthrough test on empty background',
        `${target}/quiz.html#date=99`,
        { persistent_id: '000000000000007' },
        '',
        platform,
        () => {
            testFn('quiz-clickthrough-test', async ({ page }, testInfo) => {
                for (const which of ['a', 'b', 'a', 'b'] as const) {
                    await clickButtons(page, [which])
                    await page.waitForTimeout(2000)
                    await quizScreencap(page, testInfo, { suffix: '' })
                }
                await clickButtons(page, ['a'])
                await page.waitForTimeout(2000)
                await page.evaluate(() => { document.getElementById('quiz-timer')!.remove() })
                await page.waitForTimeout(3000)
                await quizScreencap(page, testInfo, { suffix: '' })
                await expect.poll(() => page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('quiz_history')!))))
                    .toBe('{"99":{"choices":["A","B","A","B","A"],"correct_pattern":[true,false,true,false,false]}}')
                await expect.poll(juxtastatTable).toBe('7|99|5\n')
            })
        },
    )

    seededQuizFixture(
        'report old quiz results too',
        `${target}/quiz.html#date=99`,
        { persistent_id: '000000000000007', secure_id: '00000003', quiz_history: JSON.stringify(exampleQuizHistory(87, 90)) },
        '',
        platform,
        () => {
            testFn('quiz-report-old-results', async ({ page }) => {
                await safeReload(page)
                await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
                const expectedQuizHistory = exampleQuizHistory(87, 90)
                expectedQuizHistory[99] = {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [true, true, true, true, false],
                }
                await expect.poll(() => quizHistory(page)).toEqual(expectedQuizHistory)
                await expect.poll(juxtastatTable).toBe('7|87|7\n7|88|15\n7|89|23\n7|90|7\n7|99|15\n')
                // check that the user was registered
                await expect.poll(secureIdTable).toBe('7|3\n')
            })

            testFn('loading indicator', async ({ page }, testInfo) => {
                // Loading indicator appears when shape load fails or is delayed
                await page.route(url => url.href.includes('shape'), route => route.abort())
                // Unlike TestCafe, Playwright fails the test on the unhandled rejections from the aborted fetches
                await page.evaluate(() => {
                    addEventListener('unhandledrejection', (event) => {
                        if (event.reason instanceof TypeError && event.reason.message === 'Failed to fetch') {
                            event.preventDefault()
                        }
                    })
                })
                await clickButtons(page, ['a'])
                // Loaders are always rendered, hidden until they are loading
                await expect.poll(() => page.locator('[data-test-id=longLoad]').evaluateAll(loaders => loaders.some(loader => getComputedStyle(loader).opacity === '1'))).toBe(true)

                await screencap(page, testInfo, { wait: false })
            })
        },
    )

    seededQuizFixture(
        'trust on first use',
        `${target}/quiz.html#date=99`,
        { persistent_id: '000000000000007', secure_id: '00000003', quiz_history: JSON.stringify(exampleQuizHistory(87, 90)) },
        `
    CREATE TABLE IF NOT EXISTS JuxtaStatIndividualStats
        (user integer, day integer, corrects integer, time integer, PRIMARY KEY (user, day));
    INSERT INTO JuxtaStatIndividualStats VALUES (7, 30, 0, 0);
    `,
        platform,
        () => {
            testFn('quiz-trust-on-first-use', async ({ page }) => {
                await safeReload(page)
                await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
                await expect.poll(juxtastatTable).toBe('7|30|0\n7|87|7\n7|88|15\n7|89|23\n7|90|7\n7|99|15\n')
                await expect.poll(secureIdTable).toBe('7|3\n')
            })
        },
    )

    seededQuizFixture(
        'auth failure',
        `${target}/quiz.html#date=99`,
        { persistent_id: '000000000000007', secure_id: '00000003', quiz_history: JSON.stringify(exampleQuizHistory(87, 90)) },
        `
    CREATE TABLE IF NOT EXISTS JuxtaStatIndividualStats
        (user integer, day integer, corrects integer, time integer, PRIMARY KEY (user, day));
    INSERT INTO JuxtaStatIndividualStats VALUES (7, 30, 0, 0);
    CREATE TABLE IF NOT EXISTS JuxtaStatUserSecureID (user integer PRIMARY KEY, secure_id int);
    INSERT INTO JuxtaStatUserSecureID VALUES (7, 4);
    `,
        platform,
        () => {
            testFn('quiz-auth-failure', async ({ page }, testInfo) => {
                await safeReload(page)
                await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
                // Before the tables, so that they're read after the server has refused the results
                await expect(page.locator('b', { hasText: /attempting to hijack your account/ })).toBeVisible()
                // authentication failure, so no change to the database
                expect(await juxtastatTable()).toBe('7|30|0\n')
                expect(await secureIdTable()).toBe('7|4\n')
                await quizScreencap(page, testInfo, { suffix: '' })
            })
        },
    )

    seededQuizFixture(
        'do not report stale quiz results',
        `${target}/quiz.html#date=99`,
        { persistent_id: '000000000000007', quiz_history: JSON.stringify(exampleQuizHistory(87, 92)) },
        `
    CREATE TABLE IF NOT EXISTS JuxtaStatIndividualStats
        (user integer, day integer, corrects integer, time integer, PRIMARY KEY (user, day));
    INSERT INTO JuxtaStatIndividualStats VALUES (7, 87, 0, 0);
    INSERT INTO JuxtaStatIndividualStats VALUES (7, 88, 0, 0);
    INSERT INTO JuxtaStatIndividualStats VALUES (7, 89, 0, 0);
    INSERT INTO JuxtaStatIndividualStats VALUES (7, 90, 0, 0);
    `,
        platform,
        () => {
            testFn('quiz-do-not-report-stale-results', async ({ page }) => {
                await safeReload(page)
                await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
                const expectedQuizHistory = exampleQuizHistory(87, 92)
                expectedQuizHistory[99] = {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [true, true, true, true, false],
                }
                await expect.poll(() => quizHistory(page)).toEqual(expectedQuizHistory)
                await expect.poll(juxtastatTable).toBe('7|87|0\n7|88|0\n7|89|0\n7|90|0\n7|91|15\n7|92|7\n7|99|15\n')
            })
        },
    )

    seededQuizFixture(
        'do not report incomplete quiz results',
        `${target}/quiz.html#date=99`,
        {
            persistent_id: '000000000000007',
            // Day 95 was only partially answered (1 of 5 questions), e.g. the user
            // answered the first question correctly then closed the tab.
            quiz_history: JSON.stringify({ 95: { choices: ['A'], correct_pattern: [true] } }),
        },
        `
    CREATE TABLE IF NOT EXISTS JuxtaStatIndividualStats
        (user integer, day integer, corrects integer, time integer, PRIMARY KEY (user, day));
    `,
        platform,
        () => {
            testFn('quiz-do-not-report-incomplete-results', async ({ page }) => {
                await safeReload(page)
                await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
                // Completing day 99 must not sweep the in-progress day 95 to the server.
                // Reporting it persists [true], which the server pads to 5 bits and decodes
                // to green/red/red/red/red even though the user never finished day 95 (#1900).
                await expect.poll(juxtastatTable).toBe('7|99|15\n')
            })
        },
    )

    const otherUsers = `${Array.from(Array(29).keys()).map(i => `${i + 30}|99|101`).join('\n')}\n`

    seededQuizFixture(
        'percentage correct test',
        `${target}/quiz.html#date=99`,
        { persistent_id: '000000000000007' },
        `
    CREATE TABLE IF NOT EXISTS JuxtaStatIndividualStats
        (user integer, day integer, corrects integer, time integer, PRIMARY KEY (user, day));
    CREATE TABLE IF NOT EXISTS JuxtaStatUserDomain (user integer PRIMARY KEY, domain text);

    INSERT INTO JuxtastatUserDomain VALUES (7, 'testproxy.nonexistent');
    INSERT INTO JuxtastatUserDomain VALUES (8, 'testproxy.nonexistent');
    
    ${Array.from(Array(29).keys()).map(
        i => `INSERT INTO JuxtaStatIndividualStats VALUES(${i + 30}, 99, 101, 0); INSERT INTO JuxtaStatUserDomain VALUES(${i + 30}, 'testproxy.nonexistent');`,
    ).join('\n')}`,
        platform,
        () => {
            // The result page fetches audience statistics while reporting this user's result, so assertions
            // that depend on whether they count this user are made after a reload.
            testFn('quiz-percentage-correct', async ({ page }, testInfo) => {
                const audienceStatistics = page.locator('#quiz-audience-statistics')
                const becomeUser = async (persistentId: string): Promise<void> => {
                    await safeClearLocalStorage(page)
                    await page.evaluate((id) => {
                        localStorage.setItem('persistent_id', id)
                        localStorage.setItem('testHostname', 'testproxy.nonexistent')
                    }, persistentId)
                    await safeReload(page)
                }
                await safeReload(page)
                await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
                await expect.poll(juxtastatTable).toBe(`${otherUsers}7|99|15\n`)
                await safeReload(page)
                await quizScreencap(page, testInfo, { suffix: '' })
                // 30 users is not enough to show the statistics
                await expect(audienceStatistics).toHaveCount(0)
                await becomeUser('000000000000008')
                await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
                await expect.poll(juxtastatTable).toBe(`${otherUsers}7|99|15\n8|99|15\n`)
                await safeReload(page)
                await expect(audienceStatistics).toBeVisible()
                await quizScreencap(page, testInfo, { suffix: '' })
                await expectInnerText(audienceStatistics, 'Question Difficulty\n100%\nQ1 Correct\n6%\nQ2 Correct\n100%\nQ3 Correct\n6%\nQ4 Correct\n0%\nQ5 Correct')
                // now become user 9, for whom there is enough data either way the race goes,
                // so the statistics show up without a reload
                await becomeUser('000000000000009')
                await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
                await expect(audienceStatistics).toBeVisible()
                // Whether user 9 is one of the 31 or one of the 32 is the race
                await expect.poll(() => audienceStatistics.innerText()).toMatch(/^Question Difficulty\n100%\nQ1 Correct\n(6|9)%\nQ2 Correct\n100%\nQ3 Correct\n\1%\nQ4 Correct\n0%\nQ5 Correct$/)
            })
        },
    )

    function hexToDec(hex: string): string {
        // https://stackoverflow.com/a/53751162/1549476
        if (hex.length % 2) { hex = `0${hex}` }

        const bn = BigInt(`0x${hex}`)

        const d = bn.toString(10)
        return d
    }

    seededQuizFixture(
        'new user',
        `${target}/quiz.html#date=99`,
        {},
        '',
        platform,
        () => {
            testFn('quiz-new-user', async ({ page }) => {
                await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
                const [userId, secureId] = await page.evaluate(() => [localStorage.getItem('persistent_id'), localStorage.getItem('secure_id')])
                expect(userId).not.toBeNull()
                expect(secureId).not.toBeNull()
                const userIdInt = hexToDec(userId!)
                const secureIdInt = hexToDec(secureId!)
                await expect.poll(juxtastatTable).toBe(`${userIdInt}|99|15\n`)
                await expect.poll(() => runQuery('SELECT user from JuxtastatUserDomain')).toBe(`${userIdInt}\n`)
                await expect.poll(secureIdTable).toBe(`${userIdInt}|${secureIdInt}\n`)
            })
        },
    )

    seededQuizFixture(
        'retrostat',
        `${target}/quiz.html#date=99`,
        { persistent_id: '000000000000007', quiz_history: JSON.stringify(exampleQuizHistory(87, 93, 27, 33)) },
        `
    CREATE TABLE IF NOT EXISTS JuxtaStatIndividualStats
        (user integer, day integer, corrects integer, time integer, PRIMARY KEY (user, day));
    
    CREATE TABLE IF NOT EXISTS JuxtaStatIndividualStatsRetrostat
        (user integer, week integer, corrects integer, time integer, PRIMARY KEY (user, week));

    INSERT INTO JuxtaStatIndividualStats VALUES (7, 90, 0, 0);
    INSERT INTO JuxtaStatIndividualStatsRetrostat VALUES (7, 30, 0, 0);
    `,
        platform,
        () => {
            testFn('quiz-retrostat-regular-quiz-reporting', async ({ page }) => {
                await safeReload(page)
                await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
                const expectedQuizHistory = exampleQuizHistory(87, 93, 27, 33)
                expectedQuizHistory[99] = {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [true, true, true, true, false],
                }
                await expect.poll(() => quizHistory(page)).toEqual(expectedQuizHistory)
                await expect.poll(juxtastatTable).toBe('7|90|0\n7|87|7\n7|88|15\n7|89|23\n7|91|15\n7|92|7\n7|93|23\n7|99|15\n')
                expect(await retrostatTable()).toBe('7|30|0\n')
            })

            testFn('quiz-retrostat-retrostat-reporting', async ({ page }) => {
                await goto(page, '/quiz.html#mode=retro&date=38')
                await safeReload(page)
                await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
                const expectedQuizHistory = exampleQuizHistory(87, 93, 27, 33)
                expectedQuizHistory.W38 = {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [false, false, true, false, true],
                }
                await expect.poll(() => quizHistory(page)).toEqual(expectedQuizHistory)
                await expect.poll(retrostatTable).toBe('7|30|0\n7|27|7\n7|28|15\n7|29|23\n7|31|15\n7|32|7\n7|33|23\n7|38|20\n')
                expect(await juxtastatTable()).toBe('7|90|0\n')
            })
        },
    )

    seededQuizFixture(
        'quiz result test',
        `${target}/quiz.html#date=100`,
        { quiz_history: JSON.stringify(exampleQuizHistory(2, 100)) },
        '',
        platform,
        () => {
            testFn('quiz-results-test', async ({ page }, testInfo) => {
                await safeReload(page)
                await quizScreencap(page, testInfo, { suffix: '' })
                await checkText(page, 'Excellent! 😊 4/5', '🟩🟩🟩🟩🟥')
            })

            testFn('share button copy', async ({ page }) => {
                expect(await copyShareLink(page)).toBe('Juxtastat 100 4/5\n\n🟩🟩🟩🟩🟥\n\nhttps://juxtastat.org/#date=100')
            })
        },
    )

    seededQuizFixture(
        'several quiz results',
        `${target}/quiz.html#date=90`,
        {
            quiz_history: JSON.stringify({
                90: {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [true, true, true, true, false],
                },
                91: {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [true, false, true, false, true],
                },
                92: {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [true, true, true, true, true],
                },
                93: {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [false, false, false, false, false],
                },
                94: {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [false, false, false, true, true],
                },
                95: {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [true, true, true, true, false],
                },
            }),
        },
        '',
        platform,
        () => {
            testFn('several-quiz-results-test', async ({ page }, testInfo) => {
                await safeReload(page)
                await quizScreencap(page, testInfo, { suffix: '' })
                // true true true true false
                await checkText(page, 'Excellent! 😊 4/5', '🟩🟩🟩🟩🟥')
                // go to the next quiz via changing the href
                await goto(page, '/quiz.html#date=91')
                await checkText(page, 'Good! 🙃 3/5', '🟩🟥🟩🟥🟩')
                await goto(page, '/quiz.html#date=92')
                await checkText(page, 'Perfect! 🔥 5/5', '🟩🟩🟩🟩🟩')
                await goto(page, '/quiz.html#date=93')
                await checkText(page, 'Impressively Bad Job! 🤷 0/5', '🟥🟥🟥🟥🟥')
                await goto(page, '/quiz.html#date=94')
                await checkText(page, 'Better luck next time! 🫤 2/5', '🟥🟥🟥🟩🟩')
                await goto(page, '/quiz.html#date=95')
                await checkText(page, 'Excellent! 😊 4/5', '🟩🟩🟩🟩🟥')
            })
        },
    )

    seededQuizFixture('custom quiz long names', customQuizURL({
        name: 'long names',
        questions: [
            {
                stat_column: 'Population',
                stat_path: 'population',
                question: 'higher population',
                longname_a: 'Thiruvananthapuram Urban Center, India',
                longname_b: 'Massachusetts, USA',
                stat_a: 2787000,
                stat_b: 7029917,
                kind: 'juxtastat',
            },
        ],
    }), {}, '', platform, () => {
        testFn('custom-quiz-long-names', async ({ page }, testInfo) => {
            await screencap(page, testInfo)
        })
    })
}

export function quizTestImportExport(testFn: typeof test.only, { platform }: { platform: Platform }): void {
    const expectedExportWithoutDate = {
        persistent_id: 'b0bacafe',
        secure_id: 'baddecaf',
        quiz_history: {
            90: {
                choices: [
                    'A',
                    'A',
                    'A',
                    'A',
                    'A',
                ],
                correct_pattern: [
                    true,
                    true,
                    true,
                    true,
                    false,
                ],
            },
            W38: {
                choices: [
                    'A',
                    'A',
                    'A',
                    'A',
                    'A',
                ],
                correct_pattern: [
                    true,
                    false,
                    true,
                    false,
                    true,
                ],
                archive: true,
            },
        },
        quiz_friends: [
            ['name', 'id'],
            [null, 'id2', 1234],
        ],
    }

    seededQuizFixture('export quiz progress', `${target}/quiz.html#date=90`,
        {
            quiz_history: JSON.stringify({
                90: {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [true, true, true, true, false],
                },
                W38: {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [true, false, true, false, true],
                    archive: true,
                },
            }),
            persistent_id: 'b0bacafe',
            secure_id: 'baddecaf',
            quiz_friends: JSON.stringify([
                ['name', 'id'],
                [null, 'id2', 1234],
            ]),
        },
        '',
        platform,
        () => {
            testFn('export quiz progress', async ({ page }) => {
                const exported = await fs.readFile(await download(page, buttonWithText(page, 'Export Quiz History')), 'utf-8')
                const { date_exported, ...downloadContents } = JSON.parse(exported) as Record<string, unknown>

                expect(typeof date_exported).toBe('string')

                expect(JSON.stringify(downloadContents, null, 2)).toBe(JSON.stringify(expectedExportWithoutDate, null, 2))
            })
        },
    )

    seededQuizFixture('import quiz progress', `${target}/quiz.html#date=90`,
        {
            quiz_history: JSON.stringify({
                91: {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [true, true, true, true, true],
                },
                W39: {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [false, false, false, false, false],
                },
                W40: {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [true, false, false, false, false],
                },
            }),
            persistent_id: 'deadbeef',
            secure_id: 'decea5ed',
            quiz_friends: '[]',
        },
        '',
        platform,
        () => {
            testFn('import quiz progress', async ({ page }) => {
                await uploadQuizHistory(page, expectedExportWithoutDate)
                await checkText(page, 'Excellent! 😊 4/5', '🟩🟩🟩🟩🟥')

                await goto(page, '/quiz.html#mode=retro&date=38')
                // Should transfer over retro results
                await checkText(page, 'Good! 🙃 3/5', '🟩🟥🟩🟥🟩')
                expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('quiz_history')!) as Record<string, { archive?: true }>).W38.archive)).toBe(true)

                // Should transfer over the user id
                await expect(page.locator('.juxtastat-user-id', { hasText: /^b0bacafe$/ })).toBeVisible()

                // Should transfer over secure id
                expect(await page.evaluate(() => localStorage.getItem('secure_id'))).toBe('baddecaf')

                // Quiz 91 should still be there
                await goto(page, '/quiz.html#date=91')
                await checkText(page, 'Perfect! 🔥 5/5', '🟩🟩🟩🟩🟩')

                // Retro 39 should still be there
                await goto(page, '/quiz.html#mode=retro&date=39')
                await checkText(page, 'Impressively Bad Job! 🤷 0/5', '🟥🟥🟥🟥🟥')
            })

            testFn('import quiz progress conflict', async ({ page }) => {
                await goto(page, '/quiz.html#date=91')
                await checkText(page, 'Perfect! 🔥 5/5', '🟩🟩🟩🟩🟩')

                const dialogs: { type: string, message: string, url: string }[] = []
                page.on('dialog', (dialog) => {
                    dialogs.push({ type: dialog.type(), message: dialog.message(), url: page.url() })
                    void dialog.accept()
                })
                await uploadQuizHistory(page, {
                    ...expectedExportWithoutDate,
                    quiz_history: {
                        90: expectedExportWithoutDate.quiz_history[90],
                        91: {
                            choices: [
                                'A',
                                'A',
                                'A',
                                'A',
                                'A',
                            ],
                            correct_pattern: [
                                true,
                                true,
                                true,
                                true,
                                false,
                            ],
                        },
                        W39: {
                            choices: [
                                'A',
                                'A',
                                'A',
                                'A',
                                'A',
                            ],
                            correct_pattern: [
                                true,
                                false,
                                true,
                                false,
                                true,
                            ],
                        },
                    },
                })
                await expect.poll(() => dialogs).toEqual([
                    {
                        type: 'confirm',
                        message: 'The following quiz results exist both locally and in the uploaded file, and are different:\n'
                        + '\n'
                        + '• Juxtastat 91\n'
                        + '• Retrostat W39\n'
                        + '\n'
                        + 'Are you sure you want to merge them? (Whichever result is further along will be used, and otherwise the lowest score)',
                        url: `${target}/quiz.html#date=91`,
                    },
                ])

                // Score decreased becaues upload is less
                await checkText(page, 'Excellent! 😊 4/5', '🟩🟩🟩🟩🟥')

                // Score not increased although import is better
                await goto(page, '/quiz.html#mode=retro&date=39')
                await checkText(page, 'Impressively Bad Job! 🤷 0/5', '🟥🟥🟥🟥🟥')

                // Non-conflicing imported quizes exist
                await goto(page, '/quiz.html#date=90')
                await checkText(page, 'Excellent! 😊 4/5', '🟩🟩🟩🟩🟥')

                await goto(page, '/quiz.html#mode=retro&date=40')
                await checkText(page, 'No! No!! 😠 1/5', '🟩🟥🟥🟥🟥')

                // Should transfer over the user id
                await expect(page.locator('.juxtastat-user-id', { hasText: /^b0bacafe$/ })).toBeVisible()

                // Should transfer over secure id
                expect(await page.evaluate(() => localStorage.getItem('secure_id'))).toBe('baddecaf')
            })

            testFn('support old retro links', async ({ page }) => {
                await goto(page, '/quiz.html?mode=retro')
                await expect(page.locator('[class*=headertext]', { hasText: /Retrostat W\d*/ }).first()).toBeVisible()
            })
        },
    )

    const expectedExportWithoutDateNumbers = {
        persistent_id: 'b0bacafe',
        secure_id: 'baddecaf',
        quiz_history: {
            90: {
                choices: [
                    'A',
                    'A',
                    'A',
                    'A',
                    'A',
                ],
                correct_pattern: [
                    1,
                    1,
                    1,
                    1,
                    0,
                ],
            },
        },
        quiz_friends: [],
    }

    seededQuizFixture('import quiz progress with numbers', `${target}/quiz.html#date=90`,
        {},
        '',
        platform,
        () => {
            testFn('import quiz progress with numbers', async ({ page }) => {
                await uploadQuizHistory(page, expectedExportWithoutDateNumbers)
                await checkText(page, 'Excellent! 😊 4/5', '🟩🟩🟩🟩🟥')
            })
        },
    )

    seededQuizFixture('completed juxta 468', `${target}/quiz.html#date=468`,
        {
            quiz_history: JSON.stringify({
                468: {
                    choices: ['A', 'A', 'A', 'A', 'A'],
                    correct_pattern: [false, false, true, false, true],
                },
            }),
            persistent_id: 'b0bacafe',
            secure_id: 'baddecaf',
        },
        '',
        platform,
        () => {
            testFn('quiz results go to compare pages', async ({ page }, testInfo) => {
                // only using the image tests because the links are not stable across versions
                await page.locator('.quiz_result_cell', { hasText: /Colorado, USA/ }).first().click()
                await screencap(page, testInfo)
                await page.goBack()
                await waitForLoading(page)
                await page.locator('.quiz_result_cell', { hasText: /Toronto CDR, Ontario, Canada/ }).first().click()
                await screencap(page, testInfo)
            })
        },
    )

    seededQuizFixture('current juxta', `${target}/quiz.html`, {}, '', platform, () => {
        testFn('share link current juxta', async ({ page }) => {
            await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
            // Emoji are double length
            expect(await copyShareLink(page)).toMatch(/^Juxtastat [0-9]+ [012345]\/5\n\n[🟩🟥]{10}\n\nhttps:\/\/juxtastat\.org$/)
        })
    })

    const debugTime = 25

    seededQuizFixture(`current juxta ending in ${debugTime}s`, `${target}/quiz.html`, {
        debug_quiz_transition: `${debugTime * 1000}`,
    }, '', platform, () => {
        testFn('next quiz button when quiz ends', async ({ page }) => {
            await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
            // So the absence below is checked on the results page, not one still loading
            await expect(page.locator('#quiz-result-summary-words')).toBeVisible()
            await expect(nextQuizLink(page)).toHaveCount(0)
            await nextQuizLink(page).click({ timeout: debugTime * 1000 })
            await waitForLoading(page)
            await expect(nextQuizLink(page)).toHaveCount(0)
        })
    })

    seededQuizFixture('current retro', `${target}/quiz.html#mode=retro`, {}, '', platform, () => {
        testFn('share link current retro', async ({ page }) => {
            await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
            // Emoji are double length
            expect(await copyShareLink(page)).toMatch(/^Retrostat Week [0-9]+ [012345]\/5\n\n[🟩🟥]{10}\n\nhttps:\/\/juxtastat\.org\/#mode=retro$/)
        })
    })

    const quiz5Q = {
        name: 'this is a testing quiz',
        questions: [
            {
                stat_column: 'PW Density (r=1km) Change (2010-2020)',
                stat_path: 'ad_1_change_2010',
                question: 'higher % increase in population-weighted density (r=1km) from 2010 to 2020!TOOLTIP Population-weighted density is computed by computing the density within the given radius for each person in the region and then averaging the results. This is a better measure of the density that people actually experience.',
                longname_a: 'Wichita-Hutchinson KS Media Market, USA',
                longname_b: 'Colorado Springs-Pueblo CO Media Market, USA',
                stat_a: -0.013566195644550461,
                stat_b: 0.052631086846664205,
                kind: 'juxtastat',
            },
            {
                stat_column: '2BR Rent < $750 %',
                stat_path: 'rent_2br_under_750',
                question: 'higher % of units with 2br rent under $750',
                longname_a: 'Urban Honolulu MSA, HI, USA',
                longname_b: 'Springfield MSA, MA, USA',
                stat_a: 0.05628738569130583,
                stat_b: 0.19354157872520084,
                kind: 'juxtastat',
            },
            {
                stat_column: 'Within 1mi of a grocery store %',
                stat_path: 'lapop1share_usda_fra_1',
                question: '!FULL Which has more access to grocery stores (higher % of people within 1mi of a grocery store)?!TOOLTIP The USDA defines a grocery store as a \'supermarket, supercenter, or large grocery store.\'',
                longname_a: 'TX-09, USA',
                longname_b: 'WI-07, USA',
                stat_a: 0.786293727440369,
                stat_b: 0.300920896509278,
                kind: 'juxtastat',
            },
            {
                stat_column: 'Obesity %',
                stat_path: 'OBESITY_cdc_2',
                question: 'higher % of adults with obesity',
                longname_a: 'Philadelphia city, Pennsylvania, USA',
                longname_b: 'San Francisco city, California, USA',
                stat_a: 0.3105878164213836,
                stat_b: 0.19007954296263044,
                kind: 'juxtastat',
            },
            {
                stat_column: 'Gen Alpha %',
                stat_path: 'generation_genalpha',
                question: 'higher % of people who are gen alpha!TOOLTIP born between 2012 and 2021',
                longname_a: 'Washoe County, Nevada, USA',
                longname_b: 'Cumberland County, North Carolina, USA',
                stat_a: 0.11647330529141768,
                stat_b: 0.14569730980688378,
                kind: 'juxtastat',
            },
        ],
    }

    seededQuizFixture('custom quiz', customQuizURL(quiz5Q), {}, `
    CREATE TABLE IF NOT EXISTS JuxtaStatIndividualStats
        (user integer, day integer, corrects integer, time integer, PRIMARY KEY (user, day));

    CREATE TABLE IF NOT EXISTS JuxtaStatIndividualStatsRetrostat
        (user integer, week integer, corrects integer, time integer, PRIMARY KEY (user, week));
`, platform, () => {
        testFn('custom-quiz', async ({ page }, testInfo) => {
            const checkFirstQuestionPage = async (): Promise<void> => {
                await expectInnerText(page.locator('[class*=quiztext]').first(), 'Which has a higher % increase in population-weighted density (r=1km) from 2010 to 2020?ⓘ\ufe0e')
            }

            await checkFirstQuestionPage()

            await screencap(page, testInfo)
            await clickButtons(page, ['a', 'b', 'a', 'b', 'a'])
            await checkText(page, 'Better luck next time! 🫤 2/5', '🟥🟩🟩🟥🟥')
            await screencap(page, testInfo)
            // no change to the database
            expect(await juxtastatTable()).toBe('')
            // refreshing brings us back to the same quiz
            await safeReload(page)
            await checkFirstQuestionPage()
        })

        testFn('custom-quiz-sharelink', async ({ page }) => {
            await clickButtons(page, ['a', 'b', 'a', 'b', 'a'])
            const copy = await copyShareLink(page)
            // split by line
            const lines = copy.split('\n')
            expect(lines.length).toBe(5)
            expect(lines[0]).toBe('Juxtastat Custom this is a testing quiz 2/5')
            expect(lines[1]).toBe('')
            expect(lines[2]).toBe('🟥🟩🟩🟥🟥')
            expect(lines[3]).toBe('')
            expect(lines[4]).toMatch(/^https:\/\/s\.urbanstats\.org\/s\?c=.*$/)
            // navigate to the url, should bring us back to the same quiz
            const response = await fetch(lines[4].replaceAll('https://s.urbanstats.org', `http://localhost:${quizBackendPort}`), { redirect: 'manual' })
            expect(response.status).toBe(302)
            expect(response.headers.get('Location')).toBe(customQuizURL(quiz5Q).replaceAll(target, 'https://urbanstats.org'))
        })
    })

    const quiz3Q = {
        name: 'this is a testing quiz with 3 questions',
        questions: [
            {
                stat_column: 'PW Density (r=1km) Change (2010-2020)',
                stat_path: 'ad_1_change_2010',
                question: 'higher % increase in population-weighted density (r=1km) from 2010 to 2020!TOOLTIP Population-weighted density is computed by computing the density within the given radius for each person in the region and then averaging the results. This is a better measure of the density that people actually experience.',
                longname_a: 'Wichita-Hutchinson KS Media Market, USA',
                longname_b: 'Colorado Springs-Pueblo CO Media Market, USA',
                stat_a: -0.013566195644550461,
                stat_b: 0.052631086846664205,
                kind: 'juxtastat',
            },
            {
                stat_column: '2BR Rent < $750 %',
                stat_path: 'rent_2br_under_750',
                question: 'higher % of units with 2br rent under $750',
                longname_a: 'Urban Honolulu MSA, HI, USA',
                longname_b: 'Springfield MSA, MA, USA',
                stat_a: 0.05628738569130583,
                stat_b: 0.19354157872520084,
                kind: 'juxtastat',
            },
            {
                stat_column: 'Within 1mi of a grocery store %',
                stat_path: 'lapop1share_usda_fra_1',
                question: '!FULL Which has more access to grocery stores (higher % of people within 1mi of a grocery store)?!TOOLTIP The USDA defines a grocery store as a \'supermarket, supercenter, or large grocery store.\'',
                longname_a: 'TX-09, USA',
                longname_b: 'WI-07, USA',
                stat_a: 0.786293727440369,
                stat_b: 0.300920896509278,
                kind: 'juxtastat',
            },
        ],
    }

    seededQuizFixture('custom quiz 3q', customQuizURL(quiz3Q), {}, '', platform, () => {
        testFn('custom-quiz-3q', async ({ page }, testInfo) => {
            await screencap(page, testInfo)
            await clickButtons(page, ['a', 'b'])
            await screencap(page, testInfo)
            await clickButtons(page, ['a'])
            await screencap(page, testInfo)
            await checkText(page, 'Excellent! 😊 2/3', '🟥🟩🟩')
        })
    })

    const quiz11Q = {
        name: 'this is a testing quiz with 11 questions',
        questions: [
            {
                stat_column: 'Spanish at Home %',
                stat_path: 'language_spanish',
                question: 'higher % of people who speak spanish at home',
                longname_a: 'New Orleans Urban Center, USA',
                longname_b: 'Miami Urban Center, USA',
                stat_a: 0.08249346084500632,
                stat_b: 0.426731964114955,
                kind: 'juxtastat',
            },
            {
                stat_column: 'Manufacturing %',
                stat_path: 'industry_manufacturing',
                question: 'higher % of workers employed in the manufacturing industry!TOOLTIP metal manufacturing, machinery manufacturing, cement and concrete product manufacturing, sawmills, wood product manufacturing, food and beverage manufacturing, textile mills, apparel manufacturing, paper manufacturing, printing, chemical manufacturing, plastics and rubber products manufacturing, etc.',
                longname_a: 'Hamilton City, Hamilton CDR, Ontario, Canada',
                longname_b: 'San Juan zona urbana, Puerto Rico, USA',
                stat_a: 0.11584687291342102,
                stat_b: 0.031900753259022634,
                kind: 'juxtastat',
            },
            {
                stat_column: 'PW Mean % of parkland within 1km',
                stat_path: 'park_percent_1km_v2',
                question: '!FULL Which has more access to parks (higher % of area within 1km of a park, population weighted)?',
                longname_a: 'Winston-Salem MSA, NC, USA',
                longname_b: 'Urban Honolulu MSA, HI, USA',
                stat_a: 0.009619555985026298,
                stat_b: 0.02761836938665365,
                kind: 'juxtastat',
            },
            {
                stat_column: 'Transportation occupations %',
                stat_path: 'occupation_transportation_occupations',
                question: 'higher % of workers employed in transportation occupations!TOOLTIP truck drivers, bus drivers, taxi drivers, pilots, flight attendants, sailors, etc.',
                longname_a: 'Ottawa County, Michigan, USA',
                longname_b: 'Howard County, Maryland, USA',
                stat_a: 0.037622607635908606,
                stat_b: 0.017356676805907068,
                kind: 'juxtastat',
            },
            {
                stat_column: 'Smoking %',
                stat_path: 'CSMOKING_cdc_2',
                question: 'higher % of adults who smoke',
                longname_a: 'Bergen County, New Jersey, USA',
                longname_b: 'Kent County, Michigan, USA',
                stat_a: 0.11535737384866114,
                stat_b: 0.15343243012184765,
                kind: 'juxtastat',
            },
            {
                stat_column: '% units built pre-1970',
                stat_path: 'year_built_1969_or_earlier',
                question: 'higher % units built pre-1970',
                longname_a: 'MA-04, USA',
                longname_b: 'NC-02, USA',
                stat_a: 0.5536152460351866,
                stat_b: 0.12210186690953195,
                kind: 'juxtastat',
            },
            {
                stat_column: '2020 Presidential Election',
                stat_path: '2020 Presidential Election-margin',
                question: '!FULL Which voted more for Biden in the 2020 presidential election?',
                longname_a: 'Lexington-Fayette MSA, KY, USA',
                longname_b: 'Scranton--Wilkes-Barre--Hazleton MSA, PA, USA',
                stat_a: 0.021793516915771013,
                stat_b: -0.06216567621988598,
                kind: 'juxtastat',
            },
            {
                stat_column: 'Renter %',
                stat_path: 'rent_or_own_rent',
                question: 'higher % of people who are renters',
                longname_a: 'TX-30, USA',
                longname_b: 'MD-05, USA',
                stat_a: 0.48848916779183443,
                stat_b: 0.20997575115596062,
                kind: 'juxtastat',
            },
            {
                stat_column: 'Commute Walk %',
                stat_path: 'transportation_means_walk',
                question: 'higher % of people who commute by walking',
                longname_a: 'Boston Urban Center, USA',
                longname_b: 'Dayton Urban Center, USA',
                stat_a: 0.0844202827410501,
                stat_b: 0.03195903153111631,
                kind: 'juxtastat',
            },
            {
                stat_column: 'Citizen by Birth %',
                stat_path: 'citizenship_citizen_by_birth',
                question: 'higher % of residents who are citizens by birth',
                longname_a: 'Texas, USA',
                longname_b: 'South Dakota, USA',
                stat_a: 0.8300810867944861,
                stat_b: 0.9617763967407014,
                kind: 'juxtastat',
            },
            {
                stat_column: 'PW Mean % of parkland within 1km',
                stat_path: 'park_percent_1km_v2',
                question: '!FULL Which has more access to parks (higher % of area within 1km of a park, population weighted)?',
                longname_a: 'Indio Urban Center, USA',
                longname_b: 'Washington D.C. Urban Center, USA',
                stat_a: 0.011169369218126281,
                stat_b: 0.052825856965525185,
                kind: 'juxtastat',
            },
        ],
    }

    seededQuizFixture('custom quiz 11q', customQuizURL(quiz11Q), {}, '', platform, () => {
        testFn('custom-quiz-11q', async ({ page }, testInfo) => {
            await screencap(page, testInfo)
            await clickButtons(page, ['a', 'b', 'a', 'b', 'a', 'b', 'a', 'b', 'a', 'b'])
            await screencap(page, testInfo)
            await clickButtons(page, ['a'])
            await screencap(page, testInfo)
            await checkText(page, 'Better luck next time! 🫤 3/11', '🟥🟥🟥🟥🟥🟥🟩🟥🟩🟩\n🟥')
        })
    })
}
