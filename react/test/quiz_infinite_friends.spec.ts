import { expect } from '@playwright/test'

import { target, test } from './playwright_utils'
import { collectCorrectAnswers, goto, provideAnswers } from './quiz_infinite_test_template'
import { addFriend, clickButtons, createUser, quizFixture, quizScreencap, restoreUser, startingState } from './quiz_playwright_utils'

const seeds = ['abc', 'def']
const version = 1

quizFixture(`infinite friends test`, `${target}/quiz.html?mode=infinite&seed=abc&v=${version}`, {}, () => {
    const answers = collectCorrectAnswers(seeds, version)

    test(`basic-friends-test`, async ({ page }, testInfo) => {
        const friends = page.locator('.testing-friends-section')
        const state = startingState()
        // Alice does the quiz, gets a 4
        await createUser(page, 'Alice', '000000a', state)
        await provideAnswers(page, 0, '1111000', 'abc', answers)
        await expect(friends).toHaveText(['On This SeedOverall Best', `You44Copy Link`])
        // Bob does the quiz, gets a 2
        await createUser(page, 'Bob', '000000b', state)
        await provideAnswers(page, 0, '11000', 'abc', answers)
        await expect(friends).toHaveText(['On This SeedOverall Best', `You22Copy Link`])
        await addFriend(page, 'Alice', '000000a')
        await expect(friends).toHaveText(['On This SeedOverall Best', `You22Copy Link`, 'AliceAsk\u00a0Alice\u00a0to add youRemove'])
        await quizScreencap(page, testInfo, { suffix: '' }) // screencap of pending friend request
        await restoreUser(page, 'Alice', state)
        await addFriend(page, 'Bob', '000000b')
        // Alice and Bob are now friends
        await expect(friends).toHaveText(['On This SeedOverall Best', `You44Copy Link`, `Bob22Remove`])
        await quizScreencap(page, testInfo, { suffix: '' }) // screencap of friends' score
        await goto(page, `${target}/quiz.html?mode=infinite&seed=def&v=${version}`)
        // Alice does the quiz, gets a 3
        await restoreUser(page, 'Alice', state)
        await provideAnswers(page, 0, '111000', 'def', answers)
        await expect(friends).toHaveText(['On This SeedOverall Best', `You34Copy Link`, `Bob-2Remove`])
        await quizScreencap(page, testInfo, { suffix: '' }) // screencap of dash
        // Charlie just does a normal juxta
        await createUser(page, 'Charlie', '000000c', state)
        await goto(page, `${target}/quiz.html?date=99`)
        await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
        await addFriend(page, 'Alice', '000000a')
        // Wait for the friend to be stored before switching users, or the late write lands in the next user's localStorage
        await expect(friends).toHaveText([/^You/, /^Alice/])
        await restoreUser(page, 'Alice', state)
        await goto(page, `${target}/quiz.html?mode=infinite&seed=def&v=${version}`)
        await addFriend(page, 'Charlie', '000000c')
        await expect(friends).toHaveText(['On This SeedOverall Best', `You34Copy Link`, `Bob-2Remove`, 'Charlie--Remove'])
        await quizScreencap(page, testInfo, { suffix: '' }) // screencap of Charlie's lack of score
        // switch to Bob's view
        await restoreUser(page, 'Bob', state)
        await provideAnswers(page, 0, '1000', 'def', answers)
        await expect(friends).toHaveText(['On This SeedOverall Best', `You12Copy Link`, `Alice34Remove`])
        await quizScreencap(page, testInfo, { suffix: '' }) // screencap of Bob's view of Alice's score
    })
})
