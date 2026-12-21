import { exec } from 'child_process'
import fs from 'fs/promises'
import { promisify } from 'util'

import { expect, Page, TestInfo } from '@playwright/test'

import type { TestWindow } from '../src/utils/TestUtils'

import { screencap, urbanstatsFixture, waitForLoading } from './playwright_utils'
import { quizDatabase, runForTest } from './quiz_test_shared'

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
    urbanstatsFixture(name, url, {
        beforeEach: async (page) => {
            await fs.rm(quizDatabase, { force: true })
            await runForTest()
            await replaceLocalStorage(page, newLocalStorage)
        },
    }, body)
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

export async function safeReload(page: Page): Promise<void> {
    await page.reload()
    await waitForLoading(page)
}

export async function goto(page: Page, url: string): Promise<void> {
    await page.goto(url)
    await waitForLoading(page)
}

/** Returns what `action` copied to the clipboard, once it has copied something */
export async function withMockedClipboard(page: Page, action: () => Promise<void>): Promise<string[]> {
    const copies = await page.evaluateHandle(() => {
        const calls: string[] = []
        navigator.clipboard.writeText = (text) => {
            calls.push(text)
            return Promise.resolve()
        }
        return calls
    })
    await action()
    await expect.poll(() => copies.evaluate(calls => calls.length)).toBeGreaterThan(0)
    return copies.jsonValue()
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

export async function addFriend(page: Page, friendName: string, friendID: string): Promise<void> {
    await page.getByPlaceholder('Friend Name').fill(friendName)
    await page.getByPlaceholder('Friend ID or Email').fill(friendID)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
}
