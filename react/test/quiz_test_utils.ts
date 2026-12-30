import { exec } from 'child_process'
import fs from 'fs/promises'
import path from 'path'
import { promisify } from 'util'

import { expect, Locator, Page, TestInfo } from '@playwright/test'
import { execa } from 'execa'

import { persistentPort, port } from '../port'
import type { TestWindow } from '../src/utils/TestUtils'

import { screencap, target, test, waitForLoading } from './test_utils'

export const quizBackendPort = persistentPort(port())
const quizDatabase = path.resolve(`../urbanstats-persistent-data/test-${port()}.sqlite3`)

export async function runForTest(): Promise<void> {
    if (quizBackendPort > 65535) {
        throw new Error(`PORT=${port()} puts the quiz backend on ${quizBackendPort}, which doesn't exist. Use a site port up to 18956.`)
    }
    if (!(await isServerAvailable())) {
        console.warn(`No quiz server found on port ${quizBackendPort}. Starting new quiz server...`)
        // The script execs uvicorn, so cleanup kills the server itself
        void execa('bash', ['../urbanstats-persistent-data/run_for_test.sh', `${quizBackendPort}`], {
            stdio: 'inherit',
            cleanup: true,
            env: { URBANSTATS_PERSISTENT_DB: quizDatabase },
        })
        await waitForServerToBeAvailable()
        console.warn('Quiz server started.')
    }
    else {
        console.warn(`Quiz server found on port ${quizBackendPort}. Using existing quiz server.`)
    }
}

async function isServerAvailable(): Promise<boolean> {
    try {
        await fetch(`http://localhost:${quizBackendPort}`)
        return true
    }
    catch {
        return false
    }
}
async function waitForServerToBeAvailable(): Promise<void> {
    while (!(await isServerAvailable())) {
        await new Promise(resolve => setTimeout(resolve, 100))
    }
}

// eslint-disable-next-line no-restricted-syntax -- Persisted data
type QuizHistory = Record<string | number, { choices: ('A' | 'B')[], correct_pattern: [boolean, boolean, boolean, boolean, boolean] }>

export function exampleQuizHistory(minQuiz: number, maxQuiz: number, minRetro?: number, maxRetro?: number): QuizHistory {
    const quizHistory: QuizHistory = {}
    for (let i = minQuiz; i <= maxQuiz; i++) {
        quizHistory[i] = {
            choices: ['A', 'A', 'A', 'A', 'A'],
            correct_pattern: [true, true, true, i % 3 === 1, i % 4 === 1],
        }
    }
    if (minQuiz <= 62 && maxQuiz >= 62) {
        quizHistory[62] = {
            choices: ['A', 'A', 'A', 'A', 'A'],
            correct_pattern: [false, false, false, false, false],
        }
    }
    if (minRetro && maxRetro) {
        for (let i = minRetro; i <= maxRetro; i++) {
            quizHistory[`W${i}`] = {
                choices: ['A', 'A', 'A', 'A', 'A'],
                correct_pattern: [true, true, true, i % 3 === 1, i % 4 === 1],
            }
        }
    }
    return quizHistory
}

export async function replaceLocalStorage(page: Page, newLocalStorage: Record<string, string>): Promise<void> {
    await page.evaluate((items) => {
        (window as unknown as TestWindow).testUtils.safeClearLocalStorage()
        for (const [key, value] of Object.entries({ testHostname: 'testproxy.nonexistent', ...items })) {
            localStorage.setItem(key, value)
        }
    }, newLocalStorage)
    // Must reload after setting localStorage so page picks it up
    await page.reload()
}

/** Each test starts with an empty quiz database. */
export function quizFixture(name: string, url: string, newLocalStorage: Record<string, string>, body: () => void): void {
    seededQuizFixture(name, url, newLocalStorage, '', 'desktop', body)
}

/** Each test starts with a quiz database made from `sqlStatements`. */
export function seededQuizFixture(name: string, url: string, newLocalStorage: Record<string, string>, sqlStatements: string, platform: 'desktop' | 'mobile', body: () => void): void {
    test.describe(name, () => {
        test.beforeEach(async ({ page }) => {
            // Not `url` yet, since the site's requests would open the database while it's being replaced
            await page.goto(`${target}/robots.txt`)
            await fs.rm(quizDatabase, { force: true })
            await execa('sqlite3', [quizDatabase], { input: sqlStatements })
            await runForTest()
            await page.evaluate((items) => {
                for (const [key, value] of Object.entries(items)) {
                    localStorage.setItem(key, value)
                }
            }, { testHostname: 'testproxy.nonexistent', ...newLocalStorage })
            await page.goto(url)
            if (platform === 'mobile') {
                await page.setViewportSize({ width: 400, height: 800 })
            }
            await waitForLoading(page)
        })
        body()
    })
}

export async function clickButtons(page: Page, whichs: ('a' | 'b')[]): Promise<void> {
    for (const which of whichs) {
        // The quiz ignores clicks until the next question has loaded
        await waitForLoading(page)
        // Retrostat also shows the two questions being compared, whose buttons reuse these ids
        await page.locator(`#quiz-answer-button-${which}`).first().click()
    }
}

export async function quizScreencap(page: Page, testInfo: TestInfo, options: { suffix: string }): Promise<void> {
    await page.evaluate(() => { document.getElementById('quiz-timer')?.remove() })
    await screencap(page, testInfo, options)
}

/** Returns a function that reads the texts written to the clipboard since this call. */
export async function mockClipboard(page: Page): Promise<() => Promise<string[]>> {
    const calls = await page.evaluateHandle(() => {
        const texts: string[] = []
        navigator.clipboard.writeText = (text) => {
            texts.push(text)
            return Promise.resolve()
        }
        return texts
    })
    return () => calls.jsonValue()
}

export async function safeReload(page: Page): Promise<void> {
    await page.reload()
    await waitForLoading(page)
}

export async function runQuery(query: string): Promise<string> {
    // The CLI's default busy timeout is zero, so without this it gives up the instant the quiz
    // server happens to be holding the write lock.
    const commandLine = `sqlite3 -cmd ".timeout 10000" '${quizDatabase}' "${query}"`
    await new Promise(resolve => setTimeout(resolve, 500))
    return (await promisify(exec)(commandLine)).stdout
}

interface JuxtastatUserState {
    currentUser?: string
    allUserState: Map<string, Record<string, string>>
}

export async function safeClearLocalStorage(page: Page): Promise<void> {
    await page.evaluate(() => { (window as unknown as TestWindow).testUtils.safeClearLocalStorage() })
}

async function switchAwayFromUser(page: Page, state: JuxtastatUserState): Promise<void> {
    // The next reload would cancel a score that's still being sent to the server
    await waitForLoading(page)
    if (state.currentUser !== undefined) {
        state.allUserState.set(state.currentUser, await page.evaluate(() => Object.fromEntries(Object.entries<string>(localStorage))))
    }
    await safeClearLocalStorage(page)
    state.currentUser = undefined
}

export async function createUser(page: Page, user: string, userId: string, state: JuxtastatUserState): Promise<void> {
    await switchAwayFromUser(page, state)
    expect(state.allUserState.has(user)).toBe(false)
    await page.evaluate((id) => { localStorage.setItem('persistent_id', id) }, userId)
    await safeReload(page)
    state.currentUser = user
}

export async function restoreUser(page: Page, user: string, state: JuxtastatUserState): Promise<void> {
    await switchAwayFromUser(page, state)
    const storage = state.allUserState.get(user)
    expect(storage).toBeDefined()
    await page.evaluate((items) => {
        for (const [key, value] of Object.entries(items)) {
            localStorage.setItem(key, value)
        }
    }, storage!)
    await safeReload(page)
    state.currentUser = user
}

export function startingState(): JuxtastatUserState {
    return { currentUser: undefined, allUserState: new Map() }
}

export const friends = (page: Page): Locator => page.locator('.testing-friends-section')

async function ownPattern(page: Page): Promise<string> {
    await expect(friends(page)).toHaveText([/^You[yn]{5}Copy Link$/])
    return (await friends(page).textContent())!.replace(/You/g, '').replace(/Copy Link/g, '')
}

export async function setupMultipleFriends(page: Page): Promise<{ state: ReturnType<typeof startingState>, patterns: Record<'alice' | 'bob' | 'charlie' | 'david' | 'eve', string> }> {
    const state = startingState()

    await createUser(page, 'Alice', '000000a', state)
    await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
    const alice = await ownPattern(page)

    await createUser(page, 'Bob', '000000b', state)
    await clickButtons(page, ['b', 'b', 'b', 'b', 'b'])
    const bob = await ownPattern(page)
    await addFriend(page, 'Alice', '000000a')
    // Wait for the friend to be stored before switching users, or the late write lands in the next user's localStorage
    await expect(friends(page)).toHaveText([/^You/, /^Alice/])
    await restoreUser(page, 'Alice', state)
    await addFriend(page, 'Bob', '000000b')
    await expect(friends(page)).toHaveText([/You/, /Bob/])

    await createUser(page, 'Charlie', '000000c', state)
    await clickButtons(page, ['a', 'b', 'a', 'b', 'a'])
    const charlie = await ownPattern(page)
    await addFriend(page, 'Alice', '000000a')
    await expect(friends(page)).toHaveText([/^You/, /^Alice/])
    await restoreUser(page, 'Alice', state)
    await addFriend(page, 'Charlie', '000000c')
    await expect(friends(page)).toHaveText([/./, /Bob/, /Charlie/])

    await createUser(page, 'David', '000000d', state)
    await clickButtons(page, ['b', 'a', 'b', 'a', 'b'])
    const david = await ownPattern(page)
    await addFriend(page, 'Alice', '000000a')
    await expect(friends(page)).toHaveText([/^You/, /^Alice/])
    await restoreUser(page, 'Alice', state)
    await addFriend(page, 'David', '000000d')
    await expect(friends(page)).toHaveText([/./, /./, /./, /David/])

    await createUser(page, 'Eve', '000000e', state)
    await clickButtons(page, ['a', 'a', 'b', 'b', 'a'])
    const eve = await ownPattern(page)
    await addFriend(page, 'Alice', '000000a')
    await expect(friends(page)).toHaveText([/^You/, /^Alice/])
    await restoreUser(page, 'Alice', state)
    await addFriend(page, 'Eve', '000000e')
    await expect(friends(page)).toHaveText([/./, /./, /./, /./, /Eve/])

    return { state, patterns: { alice, bob, charlie, david, eve } }
}

export const divWithText = (page: Page, text: string): Locator => page.locator('div', { hasText: text }).first()

export const divWithExactText = (page: Page, text: string): Locator => page.locator('div', { hasText: new RegExp(`^${text}$`) }).first()

export async function rename(page: Page, nth: number, name: string): Promise<void> {
    const field = page.locator('span.editable_content').nth(nth)
    await field.click()
    await field.fill(name)
    await field.press('Enter')
}

export async function submitFriend(page: Page, friendName: string, friendID: string): Promise<void> {
    await page.getByPlaceholder('Friend Name').fill(friendName)
    await page.getByPlaceholder('Friend ID or Email').fill(friendID)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
}

export async function addFriend(page: Page, friendName: string, friendID: string): Promise<void> {
    await submitFriend(page, friendName, friendID)
    // The friend is only added after a server request, which clears the fields
    await expect(page.getByPlaceholder('Friend Name')).toHaveValue('')
}

export const removeButtons = (page: Page): Locator => page.getByRole('button', { name: 'Remove', exact: true })

export async function removeFriend(page: Page, nth: number): Promise<void> {
    const count = await removeButtons(page).count()
    await removeButtons(page).nth(nth).click()
    await expect(removeButtons(page)).toHaveCount(count - 1)
}
