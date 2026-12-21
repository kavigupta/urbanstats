import { exec } from 'child_process'
import { writeFileSync } from 'fs'
import { promisify } from 'util'

import { ClientFunction, Selector } from 'testcafe'

import { quizDatabase, runForTest } from './quiz_test_shared'
import { safeClearLocalStorage, safeReload, screencap, urbanstatsFixture, waitForQuizLoading } from './test_utils'

export async function quizScreencap(t: TestController): Promise<void> {
    await t.eval(() => {
        const elem = document.getElementById('quiz-timer')
        if (elem) {
            elem.remove()
        }
    })
    await screencap(t)
}

export async function clickButtons(t: TestController, whichs: string[]): Promise<void> {
    for (const which of whichs) {
        await clickButton(t, which)
    }
}
// click the kth button with id quiz-answer-button-$which

export async function clickButton(t: TestController, which: string): Promise<TestControllerPromise> {
    await waitForQuizLoading(t)
    return t.click(Selector('div').withAttribute('id', `quiz-answer-button-${which}`))
}

export function quizFixture(
    fixName: string,
    url: string,
    newLocalstorage: Record<string, string>,
    sqlStatements: string,
    platform: 'desktop' | 'mobile',
    beforeEach?: (t: TestController) => Promise<void>,
    afterEach?: (t: TestController) => Promise<void>,
): void {
    urbanstatsFixture(fixName, url, async (t) => {
        const tempfile = `${tempfileName()}.sql`
        // Delete the database and recreate it with the given SQL statements
        writeFileSync(tempfile, sqlStatements)
        await promisify(exec)(`rm -f '${quizDatabase}'; sqlite3 '${quizDatabase}' < ${tempfile}`)
        await runForTest()
        await safeClearLocalStorage(t)
        await t.eval(() => {
            for (const k of Object.keys(newLocalstorage)) {
                localStorage.setItem(k, newLocalstorage[k])
            }
        }, { dependencies: { newLocalstorage } })
        await t.eval(() => {
            localStorage.setItem('testHostname', 'testproxy.nonexistent')
        })
        // Must reload after setting localstorage so page picks it up
        await safeReload(t)
        switch (platform) {
            case 'mobile':
                await t.resizeWindow(400, 800)
                break
            case 'desktop':
                await t.resizeWindow(1400, 800)
                break
        }
        await beforeEach?.(t)
    }, { afterEach })
}

export function tempfileName(): string {
    return `/tmp/quiz_test_${Math.floor(Math.random() * 1000000)}`
}

export async function withMockedClipboard(t: TestController, runner: () => Promise<void>): Promise<string[]> {
    await t.eval(() => {
        const mock: ((text: string) => Promise<void>) & { calls: string[] } = function (text: string) {
            mock.calls.push(text)
            return Promise.resolve()
        }
        mock.calls = []
        navigator.clipboard.writeText = mock
    })
    await runner()
    const calls = await t.eval(() => (navigator.clipboard.writeText as unknown as { calls: string[] }).calls) as string[]
    return calls
}

export const friendsText = ClientFunction<string[], []>(() => {
    const elements = document.getElementsByClassName('testing-friends-section')
    const results: string[] = []
    // eslint-disable-next-line @typescript-eslint/prefer-for-of -- No need to convert to array
    for (let i = 0; i < elements.length; i++) {
        results.push(elements[i].textContent!)
    }
    return results
})
