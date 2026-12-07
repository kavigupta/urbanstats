import fs from 'fs/promises'

import { Page, TestInfo } from '@playwright/test'

import type { TestWindow } from '../src/utils/TestUtils'

import { screencap, urbanstatsFixture, waitForLoading } from './playwright_utils'
import { runForTest } from './quiz_test_shared'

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
            await fs.rm('../urbanstats-persistent-data/db.sqlite3', { force: true })
            await runForTest()
            await replaceLocalStorage(page, newLocalStorage)
        },
    }, body)
}

export async function clickButtons(page: Page, whichs: ('a' | 'b')[]): Promise<void> {
    for (const which of whichs) {
        // The quiz ignores clicks until the next question has loaded
        await waitForLoading(page)
        await page.locator(`#quiz-answer-button-${which}`).click()
    }
}

export async function quizScreencap(page: Page, testInfo: TestInfo, options: { suffix: string }): Promise<void> {
    await page.evaluate(() => { document.getElementById('quiz-timer')?.remove() })
    await screencap(page, testInfo, options)
}
