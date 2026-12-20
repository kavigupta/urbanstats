import { expect, Page } from '@playwright/test'

import { target, test, waitForLoading } from './playwright_utils'
// eslint-disable-next-line no-restricted-syntax -- One of the two auth files
import { email, quizAuthFixture, signOutLink, urbanStatsGoogleSignIn, waitForSync } from './quiz_auth_playwright_utils'
import { addFriend, clickButtons, createUser, removeFriend, restoreUser, safeReload, startingState } from './quiz_playwright_utils'

const played = (page: Page, count: number): ReturnType<Page['locator']> => page.locator('div', { hasText: new RegExp(`^${count}Played$`) }).first()

const friendName = (page: Page, name: string): ReturnType<Page['locator']> => page.locator('b', { hasText: new RegExp(`^${name}$`) })

const scoreRow = (page: Page, emojis: string): ReturnType<Page['locator']> => page.locator('div', { hasText: new RegExp(`^${emojis}$`) }).first()

const friends = (page: Page): ReturnType<Page['locator']> => page.locator('.testing-friends-section')

async function goto(page: Page, url: string): Promise<void> {
    await page.goto(url)
    await waitForLoading(page)
}

quizAuthFixture('no state', `${target}/quiz.html#enableAuth=true`, {}, () => {
    test('sync quiz progress two devices', async ({ page }) => {
        const state = startingState()
        await createUser(page, 'Alice', '0a', state)
        await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
        await urbanStatsGoogleSignIn(page)
        await expect(played(page, 1)).toBeAttached()
        await createUser(page, 'Bob', '0b', state)
        await urbanStatsGoogleSignIn(page)
        await goto(page, `${target}/quiz.html#date=650`)
        await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
        await goto(page, `${target}/quiz.html`)
        await expect(played(page, 2)).toBeAttached()
        await waitForSync(page)
        await restoreUser(page, 'Alice', state)
        await waitForSync(page)
        await expect(played(page, 2)).toBeAttached()
    })

    test('sync friends two devices', async ({ page }) => {
        const state = startingState()
        await createUser(page, 'Alice', '0a', state)
        await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
        await addFriend(page, 'Charlie', '0c')
        await urbanStatsGoogleSignIn(page)
        await expect(friendName(page, 'Charlie')).toBeAttached()
        await goto(page, target) // So quiz stuff isn't loaded and we aren't watching as we create user
        await createUser(page, 'Bob', '0b', state)
        await goto(page, `${target}/quiz.html`)
        await clickButtons(page, ['b', 'b', 'b', 'b', 'b'])
        await urbanStatsGoogleSignIn(page)
        await expect(friendName(page, 'Charlie')).toBeAttached()
        await addFriend(page, 'Darlene', '0d')
        await waitForSync(page)
        await restoreUser(page, 'Alice', state)
        await waitForSync(page)
        await expect(friendName(page, 'Charlie')).toBeAttached()
        await expect(friendName(page, 'Darlene')).toBeAttached()

        await removeFriend(page, 1)
        await waitForSync(page)
        await restoreUser(page, 'Bob', state)
        await waitForSync(page)
        await expect(friends(page).first()).toBeAttached()
        await expect(friendName(page, 'Darlene')).toHaveCount(0)
    })

    test('merge lowest score', async ({ page }) => {
        const state = startingState()
        await createUser(page, 'Alice', '0a', state)
        // Play and get a higher score
        await goto(page, `${target}/quiz.html#date=650`)
        await clickButtons(page, ['a', 'a', 'a', 'a', 'a']) // 3 / 5
        await expect(scoreRow(page, '🟥🟩🟥🟩🟩')).toBeAttached()
        await urbanStatsGoogleSignIn(page)

        // Simulate playing on another device with a lower score
        await createUser(page, 'Bob', '0b', state)
        await goto(page, `${target}/quiz.html#date=650`)
        await clickButtons(page, ['b', 'b', 'b', 'b', 'b']) // 2 / 5
        await expect(scoreRow(page, '🟩🟥🟩🟥🟥')).toBeAttached()
        await urbanStatsGoogleSignIn(page)
        await goto(page, `${target}/quiz.html#date=650`)
        await expect(scoreRow(page, '🟩🟥🟩🟥🟥')).toBeAttached()

        // Restore original user and check merged score is the lowest
        await restoreUser(page, 'Alice', state)
        await waitForSync(page)
        await expect(scoreRow(page, '🟩🟥🟩🟥🟥')).toBeAttached()
    })

    test(`friends with associated pair of ids`, async ({ page }) => {
        const state = startingState()
        // Alice and Bob are linked together
        await createUser(page, 'Alice', '0a', state)
        await urbanStatsGoogleSignIn(page)
        await createUser(page, 'Bob', '0b', state)
        await urbanStatsGoogleSignIn(page)

        // Charlie adds Alice
        await createUser(page, 'Charlie', '0c', state)
        await goto(page, `${target}/quiz.html#date=650`)
        await clickButtons(page, ['a', 'a', 'a', 'a', 'a']) // 3 / 5
        await addFriend(page, 'Alice', '0a')
        // toHaveText would treat the non-breaking spaces as ordinary ones
        await expect.poll(() => friends(page).allTextContents()).toEqual([
            'YounynyyCopy Link',
            'AliceAsk\u00a0Alice\u00a0to add youRemove',
        ])

        // But Bob completes the quiz, adds charlie
        await restoreUser(page, 'Bob', state)
        await goto(page, `${target}/quiz.html#date=650`)
        await clickButtons(page, ['b', 'b', 'b', 'b', 'b']) // 2 / 5
        await addFriend(page, 'Charlie', '0c')

        // Bob can see charlie's score
        await expect(friends(page)).toHaveText([
            'YouynynnCopy Link',
            'CharlienynyyRemove',
        ])
        await waitForSync(page)

        // Charlie should see bob's score
        await restoreUser(page, 'Charlie', state)
        await expect(friends(page)).toHaveText([
            'YounynyyCopy Link',
            'AliceynynnRemove',
        ])
    })

    // Balances the two shards. Nothing here reads quiz history, so it doesn't need the seeded
    // fixture it used to sit under.
    test('sign in to google, reload page, remains signed in', async ({ page }) => {
        await urbanStatsGoogleSignIn(page)
        await expect(signOutLink(page)).toBeAttached()
        await safeReload(page)
        await expect(signOutLink(page)).toBeAttached()
        await expect(page.locator('div', { hasText: `Signed in with ${email}.` }).first()).toBeAttached()
    })
})
