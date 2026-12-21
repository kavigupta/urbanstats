import { expect, Page } from '@playwright/test'

import { colorThemes } from '../src/page_template/color-themes'

import { screencap, target, test, waitForLoading } from './playwright_utils'
import { clickButtons, quizFixture, runQuery, safeReload } from './quiz_playwright_utils'

const win = { choices: ['A', 'A', 'A', 'A', 'A'], correct_pattern: [true, true, true, true, true] }
const fourWins = { choices: ['A', 'A', 'A', 'A'], correct_pattern: [true, true, true, true] }

const link = (page: Page, text: string): ReturnType<Page['locator']> => page.locator('a', { hasText: new RegExp(`^${text}$`) })

const hash = (page: Page): Promise<string> => page.evaluate(() => location.hash)

function archiveTest(testFn: typeof test.only, name: string, keys: [string, string, string], liveUrl: string, table: string, column: string, archiveRow: string): void {
    quizFixture(`${name} archive`, `${target}/quiz.html#mode=archive`, {
        persistent_id: '000000000000007',
        secure_id: '00000003',
        testQuizArchive: 'true',
        quiz_history: JSON.stringify({ [keys[0]]: win, [keys[1]]: fourWins, [keys[2]]: win }),
    }, () => {
        testFn(`${name}-archive-play-is-reported-and-breaks-streak`, async ({ page }, testInfo) => {
            await waitForLoading(page)
            await expect.poll(() => page.evaluate(() => {
                const rect = Array.from(document.querySelectorAll('a[data-archive-quiz]:not([data-archive-quiz^="W"])')).at(-1)?.getBoundingClientRect()
                return rect !== undefined && rect.top >= 0 && rect.bottom <= window.innerHeight
            })).toBe(true)
            const retrostatCells = await page.evaluate(() => Array.from(document.querySelectorAll('a[data-archive-quiz^="W"]'), cell => cell.getAttribute('data-archive-quiz')))
            expect(new Set(retrostatCells).size).toBe(retrostatCells.length)
            const cell = page.locator(`a[data-archive-quiz="${keys[1]}"]`)
            const yellow = colorThemes('Light Mode', false).hueColors.yellow
            await expect(cell).toHaveCSS('background-color', `rgb(${[1, 3, 5].map(index => parseInt(yellow.slice(index, index + 2), 16)).join(', ')})`)
            await expect(cell).toHaveAttribute('aria-label', /, 4 of 5 answered$/)
            await cell.click()
            await clickButtons(page, ['a'])
            await expect(page.locator('#quiz-timer')).toHaveCount(0)
            await expect.poll(() => runQuery(`SELECT user, ${column} FROM ${table} WHERE archive = 1`)).toBe(archiveRow)
            await expect(link(page, `Play Current ${name === 'juxtastat' ? 'Juxtastat' : 'Retrostat'}`)).toBeVisible()

            const hashFor = (key: string): string => `#${key.startsWith('W') ? 'mode=retro&' : ''}date=${key.replaceAll('W', '')}`
            await link(page, 'Next Quiz').click()
            await expect.poll(() => hash(page)).toBe(hashFor(keys[2]))
            // The URL changes before the page does, and the old page's Previous Quiz link goes elsewhere
            await waitForLoading(page)
            await link(page, 'Previous Quiz').click()
            await expect.poll(() => hash(page)).toBe(hashFor(keys[1]))
            await waitForLoading(page)

            await link(page, 'Archive').click()
            await expect.poll(() => hash(page)).toBe(`#mode=archive&date=${keys[1]}`)
            await expect.poll(() => page.evaluate((key) => {
                const rect = document.querySelector(`a[data-archive-quiz="${key}"]`)?.getBoundingClientRect()
                return rect !== undefined && rect.top >= 0 && rect.bottom <= window.innerHeight
            }, keys[1])).toBe(true)
            await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-archive-quiz'))).toBe(keys[1])
            // Just the played quiz's month, since the whole archive grows every day
            await screencap(page, testInfo, { locator: cell.locator('xpath=../..') })

            await page.evaluate(() => { localStorage.removeItem('testQuizArchive') })
            await page.goto(`${target}/${liveUrl}`)
            await waitForLoading(page)
            await expect(page.locator('div', { hasText: /^Played$/ }).locator('xpath=preceding-sibling::*[1]')).toHaveText('3')
            await expect(page.locator('div', { hasText: /^Current Streak \(3\+\)$/ }).locator('xpath=preceding-sibling::*[1]')).toHaveText('1')
            // The friends section is dimmed while it loads, which axe reports as low contrast
            await waitForLoading(page)
        })
    })
}

archiveTest(test, 'juxtastat', ['98', '99', '100'], 'quiz.html#date=100', 'JuxtaStatIndividualStats', 'day', '7|99\n')
archiveTest(test, 'retrostat', ['W37', 'W38', 'W39'], 'quiz.html#mode=retro&date=39', 'JuxtaStatIndividualStatsRetrostat', 'week', '7|38\n')

// Copies of getDailyOffsetNumber and getRetrostatOffsetNumber, whose module touches window and so can't be imported here.
// Computed just before navigating so a test running across midnight can't disagree with the page about which day is live
const today = (): number => Math.round((new Date().setHours(0, 0, 0, 0) - new Date(2023, 8, 2).valueOf()) / (24 * 60 * 60 * 1000))
const thisWeek = (): number => Math.floor((today() - 1) / 7) - 11

function nextToLiveTest(testFn: typeof test.only, name: string, live: () => number, historyKey: (offset: number) => string, modeParam: string): void {
    quizFixture(`${name} next to live`, `${target}/quiz.html#mode=archive`, { testQuizArchive: 'true' }, () => {
        testFn(`${name}-next-from-latest-past-quiz-opens-the-live-one`, async ({ page }) => {
            const current = live()
            const history = JSON.stringify({ [historyKey(current - 1)]: win, [historyKey(current)]: win })
            await page.evaluate((value) => { localStorage.setItem('quiz_history', value) }, history)
            await page.goto(`${target}/quiz.html#${modeParam === '' ? '' : `${modeParam}&`}date=${current - 1}`)
            // Load the history set above, since the page holds it in memory
            await safeReload(page)

            await link(page, 'Next Quiz').click()
            await expect.poll(() => hash(page)).toBe(`#${modeParam === '' ? '' : `${modeParam}&`}date=${current}`)
            await expect(page.locator('#quiz-timer')).toBeVisible()
            await expect(link(page, 'Next Quiz')).toHaveCount(0)
            await expect(link(page, 'Previous Quiz')).toBeVisible()
            // The friends section is dimmed while it loads, which axe reports as low contrast
            await waitForLoading(page)
        })
    })
}

nextToLiveTest(test, 'juxtastat', today, offset => offset.toString(), '')
nextToLiveTest(test, 'retrostat', thisWeek, offset => `W${offset}`, 'mode=retro')
