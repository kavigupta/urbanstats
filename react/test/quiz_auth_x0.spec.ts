import { expect, Page } from '@playwright/test'

import { target, test, waitForLoading } from './playwright_utils'
// eslint-disable-next-line no-restricted-syntax -- One of the two auth files
import { corruptTokens, email, quizAuthFixture, signInLink, signOutLink, urbanStatsGoogleSignIn, waitForSync } from './quiz_auth_playwright_utils'
import { addFriend, clickButtons, createUser, restoreUser, runQuery, safeClearLocalStorage, safeReload, startingState } from './quiz_playwright_utils'
import { exampleQuizHistory } from './quiz_test_shared'

const played = (page: Page): ReturnType<Page['locator']> => page.locator('div', { hasText: /^51Played$/ }).first()

const signedInText = (page: Page): ReturnType<Page['locator']> => page.locator('div', { hasText: `Signed in with ${email}.` }).first()

const friends = (page: Page): ReturnType<Page['locator']> => page.locator('.testing-friends-section')

async function goto(page: Page, url: string): Promise<void> {
    await page.goto(url)
    await waitForLoading(page)
}

function recordDialogs(page: Page): { type: string, message: string }[] {
    const dialogs: { type: string, message: string }[] = []
    page.on('dialog', (dialog) => {
        dialogs.push({ type: dialog.type(), message: dialog.message() })
        void dialog.accept('spudwaffle')
    })
    return dialogs
}

const quiz650 = `${target}/quiz.html#date=650`

quizAuthFixture('existing state', `${target}/quiz.html#enableAuth=true`, {
    quiz_history: JSON.stringify(exampleQuizHistory(600, 650)),
}, () => {
    test('sign in to google, clear local storage, sign in again, syncs', async ({ page }) => {
        await urbanStatsGoogleSignIn(page)
        await expect(signOutLink(page)).toBeVisible()
        await expect(signedInText(page)).toBeVisible()

        await signOutLink(page).click()
        await safeClearLocalStorage(page)
        await safeReload(page)
        await expect(signInLink(page).first()).toBeVisible()
        await urbanStatsGoogleSignIn(page)
        await goto(page, quiz650)

        await expect(played(page)).toBeVisible()
    })

    test('sign in to google, corrupt tokens, should require sign in, and can sign in again', async ({ page }) => {
        await urbanStatsGoogleSignIn(page)
        await corruptTokens(page)
        await urbanStatsGoogleSignIn(page)
        await expect(signedInText(page)).toBeVisible()
    })

    test('sign in to google, corrupt tokens, choose to sign out, quiz history is maintained', async ({ page }) => {
        await goto(page, quiz650)
        await expect(played(page)).toBeVisible()
        await expect(signInLink(page)).toHaveCount(2) // Nag banner
        await urbanStatsGoogleSignIn(page)
        await goto(page, quiz650)
        await expect(played(page)).toBeVisible()
        await corruptTokens(page)
        await page.locator('button', { hasText: /^Sign Out$/ }).click()
        // Quiz history should still be present
        await expect(played(page)).toBeVisible()
        await waitForLoading(page)
    })

    test('sign in to google, clear local storage, reload, should require sign in', async ({ page }) => {
        await urbanStatsGoogleSignIn(page)
        await safeClearLocalStorage(page)
        await safeReload(page)
        await expect(signInLink(page).first()).toBeVisible()
        await expect(signOutLink(page)).toHaveCount(0)
    })

    test('sign in to google, sign out, quiz history is maintained, sign in again, quiz history is still maintained', async ({ page }) => {
        await goto(page, quiz650)
        await expect(played(page)).toBeVisible()
        await expect(signInLink(page)).toHaveCount(2) // Nag banner
        await page.locator('div[title="Dismiss"]').click()
        await urbanStatsGoogleSignIn(page)
        await goto(page, quiz650)
        await expect(played(page)).toBeVisible()
        await signOutLink(page).click()
        await expect(played(page)).toBeVisible()
        await expect(signInLink(page)).toHaveCount(1) // No Nag banner
        await urbanStatsGoogleSignIn(page)
        await goto(page, quiz650)
        await expect(played(page)).toBeVisible()
    })

    test(`friends with email`, async ({ page }) => {
        const state = startingState()
        // Alice and Bob are linked together
        await createUser(page, 'Alice', '0a', state)
        await urbanStatsGoogleSignIn(page)
        await createUser(page, 'Bob', '0b', state)
        await urbanStatsGoogleSignIn(page)

        // Charlie adds Alice
        await createUser(page, 'Charlie', '0c', state)
        await goto(page, quiz650)
        await clickButtons(page, ['a', 'a', 'a', 'a', 'a']) // 3 / 5
        await addFriend(page, 'Alice', email)
        // toHaveText would treat the non-breaking spaces as ordinary ones
        await expect.poll(() => friends(page).allTextContents()).toEqual([
            'YounynyyCopy Link',
            'AliceAsk\u00a0Alice\u00a0to add youRemove',
        ])

        // But Bob completes the quiz, adds charlie
        await restoreUser(page, 'Bob', state)
        await goto(page, quiz650)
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

    const friendEmailLinkHash = '#name=spudwaffle&id=urban.stats.test%40pavonine.co'
    const friendEmailLink = `https://juxtastat.org/${friendEmailLinkHash}`

    test('copy friend email link', async ({ page }) => {
        await urbanStatsGoogleSignIn(page)
        await goto(page, quiz650)
        const dialogs = recordDialogs(page)
        const copies = await page.evaluateHandle(() => {
            const calls: string[] = []
            navigator.clipboard.writeText = (text) => {
                calls.push(text)
                return Promise.resolve()
            }
            return calls
        })
        await page.locator('[data-test-id=friend-link-button]').click()
        await expect.poll(() => dialogs).toEqual([
            { type: 'prompt', message: 'Enter your name:' },
            { type: 'alert', message: 'Link copied to clipboard!' },
        ])
        expect(await copies.jsonValue()).toEqual([friendEmailLink])
    })

    test('paste friend email link', async ({ page }) => {
        const dialogs = recordDialogs(page)
        await goto(page, `${target}/quiz.html${friendEmailLinkHash}&date=650`)
        await expect.poll(() => dialogs).toEqual([
            { type: 'alert', message: 'Friend added: spudwaffle !' },
        ])
        await expect(friends(page)).toHaveText([/^You.*Copy Link$/, 'spudwaffleAsk spudwaffle to add youRemove'])
        expect(await friends(page).nth(1).textContent()).toBe('spudwaffleAsk\u00a0spudwaffle\u00a0to add youRemove')
    })

    test('a sign out the server never receives says so, rather than looking like it worked', async ({ page }) => {
        await urbanStatsGoogleSignIn(page)
        const dialogs = recordDialogs(page)
        await page.route(url => url.href.includes('/juxtastat/dissociate_email'), route => route.abort())
        await signOutLink(page).click()
        await expect(signedInText(page)).toBeVisible()
        await expect.poll(() => dialogs.map(dialog => dialog.type)).toEqual(['alert'])
    })

    test('a stored sign-in state we cannot read leaves the email association alone', async ({ page }) => {
        await urbanStatsGoogleSignIn(page)
        expect(await runQuery('SELECT email FROM EmailUsers')).toBe(`${email}\n`)

        // Valid JSON of the wrong shape, which is what changing the stored schema would produce
        await page.evaluate(() => { localStorage.setItem('quizAuthenticationState', '{}') })
        await safeReload(page)
        await waitForSync(page)
        await expect(signInLink(page).first()).toBeVisible()
        expect(await runQuery('SELECT email FROM EmailUsers')).toBe(`${email}\n`)

        // Not JSON at all, which used to throw out of the state machine's constructor
        await page.evaluate(() => { localStorage.setItem('quizAuthenticationState', 'not json') })
        await safeReload(page)
        await waitForSync(page)
        await expect(signInLink(page).first()).toBeVisible()
        expect(await runQuery('SELECT email FROM EmailUsers')).toBe(`${email}\n`)
    })
})
