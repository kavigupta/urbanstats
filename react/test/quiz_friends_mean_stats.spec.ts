import { expect, Locator, Page } from '@playwright/test'

import { screencap, target, test, waitForLoading } from './playwright_utils'
import { addFriend, clickButtons, quizFixture, restoreUser, startingState } from './quiz_playwright_utils'

const friends = (page: Page): Locator => page.locator('.testing-friends-section')

const meanStatisticsButton = (page: Page): Locator => page.locator('button', { hasText: /^Mean Statistics$/ })

// Expects both users to be in `state` already
async function makeAliceBobFriends(page: Page, alicePattern: string, bobPattern: string, state: ReturnType<typeof startingState>): Promise<void> {
    await restoreUser(page, 'Alice', state)
    await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
    await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`])
    await restoreUser(page, 'Bob', state)
    await clickButtons(page, ['b', 'b', 'b', 'b', 'b'])
    await expect(friends(page)).toHaveText([`You${bobPattern}Copy Link`])
    await addFriend(page, 'Alice', '000000a')
    await expect(friends(page)).toHaveText([`You${bobPattern}Copy Link`, 'AliceAsk\u00a0Alice\u00a0to add youRemove'])
    await restoreUser(page, 'Alice', state)
    await addFriend(page, 'Bob', '000000b')
    await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
}

function quizFriendsMeanStatsTestTemplate(
    testFn: typeof test.only,
    props: {
        name: string
        isRetro: boolean
        alicePattern: string
        bobPattern: string
    },
): void {
    const today = props.isRetro ? 'quiz.html?date=1&mode=retro' : 'quiz.html?date=1'
    quizFixture(`${props.name} friends test`, `${target}/${today}`, {}, () => {
        testFn(`${props.name}-basic-friends-test-summary`, async ({ page }, testInfo) => {
            const quizHistoryAlice: Record<string, unknown> = {}
            const quizHistoryBob: Record<string, unknown> = {}
            for (let i = 2; i <= 50; i++) {
                const key = props.isRetro ? `W${i}` : i
                quizHistoryAlice[key] = quizHistoryBob[key] = {
                    choices: ['A', 'B', 'A', 'B', 'A'],
                    correct_pattern: [true, false, true, false, true],
                }
                if (i === 40) {
                    quizHistoryAlice[key] = {
                        choices: ['A', 'A', 'A', 'A', 'A'],
                        correct_pattern: [false, false, false, false, true],
                    }
                }
                if (i === 20) {
                    quizHistoryBob[key] = {
                        choices: ['A', 'A', 'A', 'A', 'A'],
                        correct_pattern: [false, false, false, false, true],
                    }
                }
            }
            const state = startingState()
            state.allUserState.set('Alice', {
                quiz_history: JSON.stringify(quizHistoryAlice),
                secure_id: '2522ef71e8e4677',
                testIterationId: '6dad9a39-86b5-44aa-af87-475bfa931e15',
                persistent_id: '000000a',
            })
            state.allUserState.set('Bob', {
                quiz_history: JSON.stringify(quizHistoryBob),
                secure_id: 'c8014842a4e49eb',
                testIterationId: '6dad9a39-86b5-44aa-af87-475bfa931e15',
                persistent_id: '000000b',
            })

            await makeAliceBobFriends(page, props.alicePattern, props.bobPattern, state)
            await restoreUser(page, 'Alice', state)
            await page.goto(`${target}/${today.replaceAll('1', '50')}`)
            await waitForLoading(page)
            await meanStatisticsButton(page).click()
            await expect(friends(page)).toHaveText([`You2.945010/38`, `Bob2.965030/30Remove`])
            await screencap(page, testInfo)
            await restoreUser(page, 'Bob', state)
            await meanStatisticsButton(page).click()
            await expect(friends(page)).toHaveText([`You2.965030/30`, `Alice2.945010/38Remove`])
            await screencap(page, testInfo)
        })
    })
}

quizFriendsMeanStatsTestTemplate(test, {
    name: 'retro',
    isRetro: true,
    alicePattern: 'ynnyn',
    bobPattern: 'nyyny',
})

quizFriendsMeanStatsTestTemplate(test, {
    name: 'juxta',
    isRetro: false,
    alicePattern: 'nyynn',
    bobPattern: 'ynnyy',
})
