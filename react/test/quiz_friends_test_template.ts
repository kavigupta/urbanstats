import { Selector } from 'testcafe'

import { addFriend, createUser, JuxtastatUserState, makeAliceBobFriends, removeFriend, restoreUser, startingState } from './quiz_friends_test_utils'
import { quizFixture, clickButtons, quizScreencap, friendsText } from './quiz_test_utils'
import { safeReload, target, useColorblindMode, useDarkMode } from './test_utils'

function toBobPattern(alicePattern: string): string {
    return alicePattern.split('').map((c: string) => (c === 'y' ? 'n' : 'y')).join('')
}

function toCharliePattern(alicePattern: string): string {
    const bobPattern = toBobPattern(alicePattern)
    return alicePattern[0] + bobPattern[1] + alicePattern[2] + bobPattern[3] + alicePattern[4]
}

export function quizFriendsTest(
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

    quizFixture(
        `${props.name} friends test`,
        `${target}/${today}`,
        {},
        '',
        props.platform,
    )

    async function aliceBobFriends(t: TestController, screenshots: boolean, startState?: JuxtastatUserState): Promise<JuxtastatUserState> {
        return makeAliceBobFriends(t, screenshots, alicePattern, bobPattern, startState)
    }

    test(`${props.name}-basic-friends-test`, async (t) => {
        const state = await aliceBobFriends(t, true)
        // Charlie hasn't done the quiz yet (they register on #98 instead)
        await createUser(t, 'Charlie', '000000c', state)
        await t.navigateTo(`${target}/${yesterday}`)
        await clickButtons(t, ['a', 'b', 'a', 'b', 'a'])
        await addFriend(t, 'Alice', '000000a')
        await t.expect(friendsText()).eql([`You${charliePatternPrev}Copy Link`, 'AliceAsk\u00a0Alice\u00a0to add youRemove'])
        await restoreUser(t, 'Alice', state)
        await t.navigateTo(`${target}/${today}`)
        await addFriend(t, 'Charlie', '000000c')
        // Alice and Charlie are now friends
        await quizScreencap(t) // screencap of friend who hasn't done the quiz yet
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`, 'CharlieNot Done YetRemove'])
        // Charlie now does the quiz
        await restoreUser(t, 'Charlie', state)
        await clickButtons(t, ['a', 'b', 'a', 'b', 'a'])
        await t.expect(friendsText()).eql([`You${charliePattern}Copy Link`, `Alice${alicePattern}Remove`])
        await restoreUser(t, 'Alice', state)
        await quizScreencap(t) // multiple friends who have done the quiz
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`, `Charlie${charliePattern}Remove`])
        // Alice unfriends Bob
        await removeFriend(t, 0)
        // wait until there's only one Remove button. up to 1 second
        await t.expect(Selector('button').withExactText('Remove').count).eql(1, { timeout: 1000 })
        await quizScreencap(t) // unfriended Bob
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Charlie${charliePattern}Remove`])
        // Bob no longer sees Alice's score
        await restoreUser(t, 'Bob', state)
        await quizScreencap(t) // Bob no longer sees Alice's score
        await t.expect(friendsText()).eql([`You${bobPattern}Copy Link`, 'AliceAsk\u00a0Alice\u00a0to add youRemove'])
        // rename Alice to Alice2 by clicking on the Alice name and changing it
        const aliceName = Selector('span').withAttribute('class', 'editable_content').nth(0)
        await t.click(aliceName)
        await t.pressKey('ctrl+a')
        await t.typeText(aliceName, 'Alice2')
        await t.pressKey('enter')
        await t.expect(friendsText()).eql([`You${bobPattern}Copy Link`, 'Alice2Ask\u00a0Alice2\u00a0to add youRemove'])
        await safeReload(t)
        await t.expect(friendsText()).eql([`You${bobPattern}Copy Link`, 'Alice2Ask\u00a0Alice2\u00a0to add youRemove'])
    })

    test(`${props.name}-friends-dark-mode`, async (t) => {
        await aliceBobFriends(t, false)
        await useDarkMode(t)
        await quizScreencap(t)
    })

    test(`${props.name}-friends-colorblind-mode`, async (t) => {
        await aliceBobFriends(t, false)
        await useColorblindMode(t)
        await quizScreencap(t)
    })

    test(`${props.name}-friends-bad-naming-test`, async (t) => {
        const state = await aliceBobFriends(t, false)
        await restoreUser(t, 'Alice', state)
        // should error because we are attempting to add the same user under a different name
        await addFriend(t, 'Bob2', '000000b')
        // Bob2 not added
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
        // check that the text 'Friend ID or Email 000000b already exists as Bob' is displayed
        await t.expect(Selector('div').withExactText('Friend ID or Email 000000b already exists as Bob').exists).ok()
        // should error because we are attempting to add a duplicate name
        await addFriend(t, 'Bob', 'abc')
        // Bob not added
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
        // check that the text 'Friend Name Bob already exists' is displayed
        await t.expect(Selector('div').withExactText('Friend name already exists').exists).ok()
        // should error because we are attempting to add an empty name
        await addFriend(t, '', 'abc')
        // empty name not added
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
        // check that the text 'Friend name cannot be empty' is displayed
        await t.expect(Selector('div').withExactText('Friend name cannot be empty').exists).ok()
        // should error because we are attempting to add an empty ID
        await addFriend(t, 'Bob2', '')
        // empty ID not added
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
        // check that the text 'Friend ID or Email cannot be empty' is displayed
        await t.expect(Selector('div').withExactText('Friend ID or Email cannot be empty').exists).ok()
        // add an additional friend
        await addFriend(t, 'Charlie', '000000c')
        // Charlie added
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`, 'CharlieAsk\u00a0Charlie\u00a0to add youRemove'])
        // attempting to rename Charlie to Bob should error
        const charlieName = Selector('span').withAttribute('class', 'editable_content').nth(1)
        await t.click(charlieName)
        await t.pressKey('ctrl+a')
        await t.typeText(charlieName, 'Bob')
        await t.pressKey('enter')
        // Charlie not renamed
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`, 'CharlieAsk\u00a0Charlie\u00a0to add youRemove'])
        // check that the text 'Friend name already exists' is displayed
        await t.expect(Selector('div').withExactText('Friend name already exists').exists).ok()
    })

    test(`${props.name}-friends-invalid-id`, async (t) => {
        const state = await aliceBobFriends(t, false)
        await restoreUser(t, 'Alice', state)
        await addFriend(t, 'Bob2', 'this id does not work')
        await t.expect(Selector('div').withExactText('Invalid Friend ID or Email').exists).ok()
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
        // after a reload, user is not there
        await safeReload(t)
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
        await addFriend(t, 'Bob3', '000000b   ')
        // duplicate error
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
        await t.expect(Selector('div').withExactText('Friend ID or Email 000000b already exists as Bob').exists).ok()
        // remove Bob
        await removeFriend(t, 0)
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`])
        // add Bob3
        await addFriend(t, 'Bob3', '000000b    ')
        // Bob3 added
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob3${bobPattern}Remove`])
    })

    test(`${props.name}-friends-previous-quiz`, async (t) => {
        const state = startingState()
        // Alice and Bob each play the previous quiz before today's, so the server has both results
        for (const [user, id, choice] of [['Alice', '000000a', 'a'], ['Bob', '000000b', 'b']] as const) {
            await createUser(t, user, id, state)
            await t.navigateTo(`${target}/${yesterday}`)
            await clickButtons(t, [choice, choice, choice, choice, choice])
            await t.navigateTo(`${target}/${today}`)
            await clickButtons(t, [choice, choice, choice, choice, choice])
        }
        // Bob is the current user
        await addFriend(t, 'Alice', '000000a')
        await restoreUser(t, 'Alice', state)
        await addFriend(t, 'Bob', '000000b')
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
        // the previous quiz's scores, rather than today's
        await t.click(Selector('button').withExactText(yesterdayLabel))
        await t.expect(friendsText()).eql([`You${alicePatternPrev}Copy Link`, `Bob${bobPatternPrev}Remove`])
        await quizScreencap(t) // scores on the previous quiz
        await t.click(Selector('button').withExactText(todayLabel))
        await t.expect(friendsText()).eql([`You${alicePattern}Copy Link`, `Bob${bobPattern}Remove`])
    })

    test(`${props.name}-friends-previous-quiz-not-done`, async (t) => {
        // Neither Alice nor Bob has played the previous quiz
        const state = await aliceBobFriends(t, false)
        await restoreUser(t, 'Alice', state)
        await t.click(Selector('button').withExactText(yesterdayLabel))
        await t.expect(friendsText()).eql(['YouNot Done YetCopy Link', 'BobNot Done YetRemove'])
    })

    test(`${props.name}-same-on-juxta-and-retro`, async (t) => {
        await aliceBobFriends(t, false)
        // same on retrostat
        await t.navigateTo(`${target}/${other}`)
        await clickButtons(t, ['a', 'a', 'a', 'a', 'a'])
        await t.expect(friendsText()).eql([`You${aliceOtherPattern}Copy Link`, 'BobNot Done YetRemove'])
    })
}
