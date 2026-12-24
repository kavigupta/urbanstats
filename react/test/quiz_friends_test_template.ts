import { expect, Locator, Page, TestInfo } from '@playwright/test'

import { target, test, waitForLoading } from './playwright_utils'
import { addFriend, clickButtons, createUser, divWithExactText, friends, quizScreencap, rename, restoreUser, safeReload, seededQuizFixture, startingState } from './quiz_playwright_utils'

function toBobPattern(alicePattern: string): string {
    return alicePattern.split('').map((c: string) => (c === 'y' ? 'n' : 'y')).join('')
}

function toCharliePattern(alicePattern: string): string {
    const bobPattern = toBobPattern(alicePattern)
    return alicePattern[0] + bobPattern[1] + alicePattern[2] + bobPattern[3] + alicePattern[4]
}

async function navigateTo(page: Page, url: string): Promise<void> {
    await page.goto(url)
    await waitForLoading(page)
}

const removeButtons = (page: Page): Locator => page.getByRole('button', { name: 'Remove', exact: true })

export function quizFriendsTest(
    testFn: typeof test.only,
    props: {
        name: string
        alicePattern: string
        alicePatternPrev: string
        aliceOtherPattern: string
        today: string
        yesterday: string
        other: string
        // labels of the friends panel toggle for today's quiz and the preceding one
        todayLabel: string
        yesterdayLabel: string
        platform: 'desktop' | 'mobile'
    },
): void {
    const {
        alicePattern,
        alicePatternPrev,
        aliceOtherPattern,
        today,
        yesterday,
        other,
        todayLabel,
        yesterdayLabel,
    } = props

    const bobPattern = toBobPattern(alicePattern)
    const bobPatternPrev = toBobPattern(alicePatternPrev)
    const charliePattern = toCharliePattern(alicePattern)
    const charliePatternPrev = toCharliePattern(alicePatternPrev)

    async function aliceBobFriends(page: Page, screenshots: TestInfo | undefined): Promise<ReturnType<typeof startingState>> {
        const state = startingState()
        await createUser(page, 'Alice', '000000a', state)
        await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
        await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`])
        await createUser(page, 'Bob', '000000b', state)
        await clickButtons(page, ['b', 'b', 'b', 'b', 'b'])
        await expect(friends(page)).toHaveText([`You${bobPattern}Copy Link`])
        await addFriend(page, 'Alice', '000000a')
        await expect(friends(page)).toHaveText([`You${bobPattern}Copy Link`, 'AliceAsk\u00a0Alice\u00a0to add youRemove'])
        if (screenshots) {
            await quizScreencap(page, screenshots, { suffix: '' }) // pending friend request
        }
        await restoreUser(page, 'Alice', state)
        await addFriend(page, 'Bob', '000000b')
        // Alice and Bob are now friends
        await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
        if (screenshots) {
            await quizScreencap(page, screenshots, { suffix: '' }) // friends' score
        }
        return state
    }

    seededQuizFixture(`${props.name} friends test`, `${target}/${today}`, {}, '', props.platform, () => {
        testFn(`${props.name}-basic-friends-test`, async ({ page }, testInfo) => {
            const state = await aliceBobFriends(page, testInfo)
            // Charlie hasn't done the quiz yet (they register on the previous quiz instead)
            await createUser(page, 'Charlie', '000000c', state)
            await navigateTo(page, `${target}/${yesterday}`)
            await clickButtons(page, ['a', 'b', 'a', 'b', 'a'])
            await addFriend(page, 'Alice', '000000a')
            await expect(friends(page)).toHaveText([`You${charliePatternPrev}Copy Link`, 'AliceAsk\u00a0Alice\u00a0to add youRemove'])
            await restoreUser(page, 'Alice', state)
            await navigateTo(page, `${target}/${today}`)
            await addFriend(page, 'Charlie', '000000c')
            // Alice and Charlie are now friends
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`, 'CharlieNot Done YetRemove'])
            await quizScreencap(page, testInfo, { suffix: '' }) // friend who hasn't done the quiz yet
            // Charlie now does the quiz
            await restoreUser(page, 'Charlie', state)
            await clickButtons(page, ['a', 'b', 'a', 'b', 'a'])
            await expect(friends(page)).toHaveText([`You${charliePattern}Copy Link`, `Alice${alicePattern}Remove`])
            await restoreUser(page, 'Alice', state)
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`, `Charlie${charliePattern}Remove`])
            await quizScreencap(page, testInfo, { suffix: '' }) // multiple friends who have done the quiz
            // Alice unfriends Bob
            await removeButtons(page).nth(0).click()
            await expect(removeButtons(page)).toHaveCount(1)
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Charlie${charliePattern}Remove`])
            await quizScreencap(page, testInfo, { suffix: '' }) // unfriended Bob
            // Bob no longer sees Alice's score
            await restoreUser(page, 'Bob', state)
            await expect(friends(page)).toHaveText([`You${bobPattern}Copy Link`, 'AliceAsk\u00a0Alice\u00a0to add youRemove'])
            await quizScreencap(page, testInfo, { suffix: '' })
            await rename(page, 0, 'Alice2')
            await expect(friends(page)).toHaveText([`You${bobPattern}Copy Link`, 'Alice2Ask\u00a0Alice2\u00a0to add youRemove'])
            await safeReload(page)
            await expect(friends(page)).toHaveText([`You${bobPattern}Copy Link`, 'Alice2Ask\u00a0Alice2\u00a0to add youRemove'])
        })

        testFn(`${props.name}-friends-bad-naming-test`, async ({ page }) => {
            const state = await aliceBobFriends(page, undefined)
            await restoreUser(page, 'Alice', state)
            // the same user under a different name
            await addFriend(page, 'Bob2', '000000b')
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
            await expect(divWithExactText(page, 'Friend ID or Email 000000b already exists as Bob')).toBeVisible()
            // a duplicate name
            await addFriend(page, 'Bob', 'abc')
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
            await expect(divWithExactText(page, 'Friend name already exists')).toBeVisible()
            await addFriend(page, '', 'abc')
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
            await expect(divWithExactText(page, 'Friend name cannot be empty')).toBeVisible()
            await addFriend(page, 'Bob2', '')
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
            await expect(divWithExactText(page, 'Friend ID or Email cannot be empty')).toBeVisible()
            await addFriend(page, 'Charlie', '000000c')
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`, 'CharlieAsk\u00a0Charlie\u00a0to add youRemove'])
            // renaming Charlie to Bob should fail
            await rename(page, 1, 'Bob')
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`, 'CharlieAsk\u00a0Charlie\u00a0to add youRemove'])
            await expect(divWithExactText(page, 'Friend name already exists')).toBeVisible()
        })

        testFn(`${props.name}-friends-invalid-id`, async ({ page }) => {
            const state = await aliceBobFriends(page, undefined)
            await restoreUser(page, 'Alice', state)
            await addFriend(page, 'Bob2', 'this id does not work')
            await expect(divWithExactText(page, 'Invalid Friend ID or Email')).toBeVisible()
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
            await safeReload(page)
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
            await addFriend(page, 'Bob3', '000000b   ')
            // duplicate error
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
            await expect(divWithExactText(page, 'Friend ID or Email 000000b already exists as Bob')).toBeVisible()
            await removeButtons(page).nth(0).click()
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`])
            await addFriend(page, 'Bob3', '000000b    ')
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob3${bobPattern}Remove`])
        })

        testFn(`${props.name}-friends-previous-quiz`, async ({ page }, testInfo) => {
            const state = startingState()
            // Alice and Bob each play the previous quiz before today's, so the server has both results
            for (const [user, id, choice] of [['Alice', '000000a', 'a'], ['Bob', '000000b', 'b']] as const) {
                await createUser(page, user, id, state)
                await navigateTo(page, `${target}/${yesterday}`)
                await clickButtons(page, [choice, choice, choice, choice, choice])
                await navigateTo(page, `${target}/${today}`)
                await clickButtons(page, [choice, choice, choice, choice, choice])
            }
            // Bob is the current user
            await addFriend(page, 'Alice', '000000a')
            // Wait for the friend to be stored before switching users, or the late write lands in Alice's localStorage
            await expect(friends(page)).toHaveText([/^You/, /^Alice/])
            await restoreUser(page, 'Alice', state)
            await addFriend(page, 'Bob', '000000b')
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
            // the previous quiz's scores, rather than today's
            await page.getByRole('button', { name: yesterdayLabel, exact: true }).click()
            await expect(friends(page)).toHaveText([`You${alicePatternPrev}Copy Link`, `Bob${bobPatternPrev}Remove`])
            await quizScreencap(page, testInfo, { suffix: '' })
            await page.getByRole('button', { name: todayLabel, exact: true }).click()
            await expect(friends(page)).toHaveText([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
        })

        testFn(`${props.name}-friends-previous-quiz-not-done`, async ({ page }) => {
            // Neither Alice nor Bob has played the previous quiz
            const state = await aliceBobFriends(page, undefined)
            await restoreUser(page, 'Alice', state)
            await page.getByRole('button', { name: yesterdayLabel, exact: true }).click()
            await expect(friends(page)).toHaveText(['YouNot Done YetCopy Link', 'BobNot Done YetRemove'])
        })

        testFn(`${props.name}-same-on-juxta-and-retro`, async ({ page }) => {
            await aliceBobFriends(page, undefined)
            await navigateTo(page, `${target}/${other}`)
            await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
            await expect(friends(page)).toHaveText([`You${aliceOtherPattern}Copy Link`, 'BobNot Done YetRemove'])
            // The friends section is dimmed while it loads, which axe reports as low contrast
            await waitForLoading(page)
        })
    })
}
