import { Selector } from 'testcafe'

// eslint-disable-next-line no-restricted-syntax -- One of the two auth files
import { corruptTokens, email, quizAuthFixture, signInLink, signOutLink, urbanStatsGoogleSignIn, waitForSync } from './quiz_auth_test_utils'
import { addFriend, createUser, restoreUser, startingState } from './quiz_friends_test_utils'
import { exampleQuizHistory } from './quiz_test_shared'
import { runQuery } from './quiz_test_template'
import { clickButtons, friendsText, withMockedClipboard } from './quiz_test_utils'
import { safeClearLocalStorage, safeReload, target, withInterceptedRequests } from './test_utils'

quizAuthFixture('existing state', `${target}/quiz.html#enableAuth=true`, {
    quiz_history: JSON.stringify(exampleQuizHistory(600, 650)),
}, '', 'desktop')

test('sign in to google, clear local storage, sign in again, syncs', async (t) => {
    await urbanStatsGoogleSignIn(t)
    await t.expect(signOutLink.exists).ok()
    await t.expect(Selector('div').withText(`Signed in with ${email}.`).exists).ok()

    await t.click(signOutLink)
    await safeClearLocalStorage(t)
    await safeReload(t)
    await t.expect(signInLink.exists).ok()
    await urbanStatsGoogleSignIn(t)
    await t.navigateTo(`${target}/quiz.html#date=650`)

    await t.expect(Selector('div').withExactText('51\nPlayed').exists).ok()
})

test('sign in to google, corrupt tokens, should require sign in, and can sign in again', async (t) => {
    await urbanStatsGoogleSignIn(t)
    await corruptTokens(t)
    await urbanStatsGoogleSignIn(t)
    await t.expect(Selector('div').withText(`Signed in with ${email}.`).exists).ok()
})

test('sign in to google, corrupt tokens, choose to sign out, quiz history is maintained', async (t) => {
    await t.navigateTo(`${target}/quiz.html#date=650`)
    await t.expect(Selector('div').withExactText('51\nPlayed').exists).ok()
    await t.expect(signInLink.count).eql(2) // Nag banner
    await urbanStatsGoogleSignIn(t)
    await t.navigateTo(`${target}/quiz.html#date=650`)
    await t.expect(Selector('div').withExactText('51\nPlayed').exists).ok()
    await corruptTokens(t)
    await t.click(Selector('button').withExactText('Sign Out'))
    // Quiz history should still be present
    await t.expect(Selector('div').withExactText('51\nPlayed').exists).ok()
})

test('sign in to google, clear local storage, reload, should require sign in', async (t) => {
    await urbanStatsGoogleSignIn(t)
    await safeClearLocalStorage(t)
    await safeReload(t)
    await t.expect(signInLink.exists).ok()
    await t.expect(signOutLink.exists).notOk()
})

test('sign in to google, sign out, quiz history is maintained, sign in again, quiz history is still maintained', async (t) => {
    await t.navigateTo(`${target}/quiz.html#date=650`)
    await t.expect(Selector('div').withExactText('51\nPlayed').exists).ok()
    await t.expect(signInLink.count).eql(2) // Nag banner
    await t.click('div[title="Dismiss"]')
    await urbanStatsGoogleSignIn(t)
    await t.navigateTo(`${target}/quiz.html#date=650`)
    await t.expect(Selector('div').withExactText('51\nPlayed').exists).ok()
    await t.click(signOutLink)
    await t.expect(Selector('div').withExactText('51\nPlayed').exists).ok()
    await t.expect(signInLink.count).eql(1) // No Nag banner
    await urbanStatsGoogleSignIn(t)
    await t.navigateTo(`${target}/quiz.html#date=650`)
    await t.expect(Selector('div').withExactText('51\nPlayed').exists).ok()
})

test(`friends with email`, async (t) => {
    const state = startingState()
    // Alice and Bob are linked together
    await createUser(t, 'Alice', '0a', state)
    await urbanStatsGoogleSignIn(t)
    await createUser(t, 'Bob', '0b', state)
    await urbanStatsGoogleSignIn(t)

    // Charlie adds Alice
    await createUser(t, 'Charlie', '0c', state)
    await t.navigateTo(`${target}/quiz.html#date=650`)
    await clickButtons(t, ['a', 'a', 'a', 'a', 'a']) // 3 / 5
    await addFriend(t, 'Alice', email)
    await t.expect(friendsText()).eql([
        'YounynyyCopy Link',
        'AliceAsk\u00a0Alice\u00a0to add youRemove',
    ])

    // But Bob completes the quiz, adds charlie
    await restoreUser(t, 'Bob', state)
    await t.navigateTo(`${target}/quiz.html#date=650`)
    await clickButtons(t, ['b', 'b', 'b', 'b', 'b']) // 2 / 5
    await addFriend(t, 'Charlie', '0c')

    // Bob can see charlie's score
    await t.expect(friendsText()).eql([
        'YouynynnCopy Link',
        'CharlienynyyRemove',
    ])
    await waitForSync(t)

    // Charlie should see bob's score
    await restoreUser(t, 'Charlie', state)
    await t.expect(friendsText()).eql([
        'YounynyyCopy Link',
        'AliceynynnRemove',
    ])
})

const friendEmailLinkHash = '#name=spudwaffle&id=urban.stats.test%40pavonine.co'
const friendEmailLink = `https://juxtastat.org/${friendEmailLinkHash}`

test('copy friend email link', async (t) => {
    await urbanStatsGoogleSignIn(t)
    await t.navigateTo(`${target}/quiz.html#date=650`)
    await t.setNativeDialogHandler(() => 'spudwaffle')
    const copies = await withMockedClipboard(t, async () => {
        await t.click('[data-test-id=friend-link-button]')
    })
    await t.expect(await t.getNativeDialogHistory()).eql([
        {
            text: 'Link copied to clipboard!',
            type: 'alert',
            url: `${target}/quiz.html#date=650`,
        },
        {
            text: 'Enter your name:',
            type: 'prompt',
            url: `${target}/quiz.html#date=650`,
        },
    ])
    await t.expect(copies).eql([friendEmailLink])
})

test('paste friend email link', async (t) => {
    await t.setNativeDialogHandler(() => true)
    await t.navigateTo(`${target}/quiz.html${friendEmailLinkHash}&date=650`)
    await t.expect(await t.getNativeDialogHistory()).eql([
        {
            text: 'Friend added: spudwaffle !',
            type: 'alert',
            url: `${target}/quiz.html#date=650`,
        },
    ])
    const friends = await friendsText()
    await t.expect(friends.length).eql(2)
    await t.expect(friends[1]).eql('spudwaffleAsk\u00a0spudwaffle\u00a0to add youRemove')
})

test('a sign out the server never receives says so, rather than looking like it worked', async (t) => {
    await urbanStatsGoogleSignIn(t)
    await t.setNativeDialogHandler(() => true)
    await withInterceptedRequests(t, request => request.url.includes('/juxtastat/dissociate_email') ? 'fail' : 'continue', async () => {
        await t.click(signOutLink)
        await t.expect(Selector('div').withText(`Signed in with ${email}.`).exists).ok()
    })
    await t.expect((await t.getNativeDialogHistory()).map(dialog => dialog.type)).eql(['alert'])
})

test('a stored sign-in state we cannot read leaves the email association alone', async (t) => {
    await urbanStatsGoogleSignIn(t)
    await t.expect(await runQuery(t, 'SELECT email FROM EmailUsers')).eql(`${email}\n`)

    // Valid JSON of the wrong shape, which is what changing the stored schema would produce
    await t.eval(() => { localStorage.setItem('quizAuthenticationState', '{}') })
    await safeReload(t)
    await waitForSync(t)
    await t.expect(signInLink.exists).ok()
    await t.expect(await runQuery(t, 'SELECT email FROM EmailUsers')).eql(`${email}\n`)

    // Not JSON at all, which used to throw out of the state machine's constructor
    await t.eval(() => { localStorage.setItem('quizAuthenticationState', 'not json') })
    await safeReload(t)
    await waitForSync(t)
    await t.expect(signInLink.exists).ok()
    await t.expect(await runQuery(t, 'SELECT email FROM EmailUsers')).eql(`${email}\n`)
})
