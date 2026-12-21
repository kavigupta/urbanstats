import { expect, Locator, Page } from '@playwright/test'

import { target, test } from './playwright_utils'
import { addFriend, clickButtons, createUser, quizFixture, restoreUser, safeReload, startingState } from './quiz_playwright_utils'

const today = 'quiz.html#date=99'

const friends = (page: Page): Locator => page.locator('.testing-friends-section')

const divWithText = (page: Page, text: string): Locator => page.locator('div', { hasText: text }).first()

const divWithExactText = (page: Page, text: string): Locator => page.locator('div', { hasText: new RegExp(`^${text}$`) }).first()

async function rename(page: Page, nth: number, name: string): Promise<void> {
    const field = page.locator('span.editable_content').nth(nth)
    await field.click()
    // The field's select-on-focus timer throws if it fires after an error message has remounted the field
    await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 0)))
    await field.fill(name)
    await field.press('Enter')
}

async function ownPattern(page: Page): Promise<string> {
    await expect(friends(page)).toHaveText([/^You[yn]{5}Copy Link$/])
    return (await friends(page).textContent())!.replace(/You/g, '').replace(/Copy Link/g, '')
}

async function setupMultipleFriends(page: Page): Promise<{ state: ReturnType<typeof startingState>, patterns: Record<'alice' | 'bob' | 'charlie' | 'david' | 'eve', string> }> {
    const state = startingState()

    await createUser(page, 'Alice', '000000a', state)
    await clickButtons(page, ['a', 'a', 'a', 'a', 'a'])
    const alice = await ownPattern(page)

    await createUser(page, 'Bob', '000000b', state)
    await clickButtons(page, ['b', 'b', 'b', 'b', 'b'])
    const bob = await ownPattern(page)
    await addFriend(page, 'Alice', '000000a')
    // Wait for the friend to be stored before switching users, or the late write lands in the next user's localStorage
    await expect(friends(page)).toHaveText([/^You/, /^Alice/])
    await restoreUser(page, 'Alice', state)
    await addFriend(page, 'Bob', '000000b')
    await expect(friends(page)).toHaveText([/You/, /Bob/])

    await createUser(page, 'Charlie', '000000c', state)
    await clickButtons(page, ['a', 'b', 'a', 'b', 'a'])
    const charlie = await ownPattern(page)
    await addFriend(page, 'Alice', '000000a')
    await expect(friends(page)).toHaveText([/^You/, /^Alice/])
    await restoreUser(page, 'Alice', state)
    await addFriend(page, 'Charlie', '000000c')
    await expect(friends(page)).toHaveText([/./, /Bob/, /Charlie/])

    await createUser(page, 'David', '000000d', state)
    await clickButtons(page, ['b', 'a', 'b', 'a', 'b'])
    const david = await ownPattern(page)
    await addFriend(page, 'Alice', '000000a')
    await expect(friends(page)).toHaveText([/^You/, /^Alice/])
    await restoreUser(page, 'Alice', state)
    await addFriend(page, 'David', '000000d')
    await expect(friends(page)).toHaveText([/./, /./, /./, /David/])

    await createUser(page, 'Eve', '000000e', state)
    await clickButtons(page, ['a', 'a', 'b', 'b', 'a'])
    const eve = await ownPattern(page)
    await addFriend(page, 'Alice', '000000a')
    await expect(friends(page)).toHaveText([/^You/, /^Alice/])
    await restoreUser(page, 'Alice', state)
    await addFriend(page, 'Eve', '000000e')
    await expect(friends(page)).toHaveText([/./, /./, /./, /./, /Eve/])

    return { state, patterns: { alice, bob, charlie, david, eve } }
}

quizFixture('friends renaming test', `${target}/${today}`, {}, () => {
    test('friends-renaming-basic', async ({ page }) => {
        const { state, patterns } = await setupMultipleFriends(page)
        await restoreUser(page, 'Alice', state)

        await rename(page, 0, 'Bob2')
        await expect(divWithText(page, 'Bob2')).toBeVisible()
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await rename(page, 1, 'Charlie2')
        await expect(divWithText(page, 'Charlie2')).toBeVisible()
        await expect(divWithText(page, 'Bob2')).toBeVisible() // Verify Bob2 didn't revert
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `Charlie2${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await rename(page, 2, 'David2')
        await expect(divWithText(page, 'David2')).toBeVisible()
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `Charlie2${patterns.charlie}Remove`, `David2${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await rename(page, 3, 'Eve2')
        await expect(divWithText(page, 'Eve2')).toBeVisible()
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `Charlie2${patterns.charlie}Remove`, `David2${patterns.david}Remove`, `Eve2${patterns.eve}Remove`])

        await safeReload(page)
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `Charlie2${patterns.charlie}Remove`, `David2${patterns.david}Remove`, `Eve2${patterns.eve}Remove`])
    })

    test('friends-renaming-empty-name', async ({ page }) => {
        const { state, patterns } = await setupMultipleFriends(page)
        await restoreUser(page, 'Alice', state)

        await rename(page, 0, '')
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob${patterns.bob}Remove`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])
        await expect(divWithExactText(page, 'Friend name cannot be empty')).toBeVisible()

        await rename(page, 1, '')
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob${patterns.bob}Remove`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])
        await expect(divWithExactText(page, 'Friend name cannot be empty')).toBeVisible()
    })

    test('friends-renaming-duplicate-name', async ({ page }) => {
        const { state, patterns } = await setupMultipleFriends(page)
        await restoreUser(page, 'Alice', state)

        await rename(page, 1, 'Bob')
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob${patterns.bob}Remove`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])
        await expect(divWithExactText(page, 'Friend name already exists')).toBeVisible()

        await rename(page, 0, 'Bob2')
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        // Bob is free now
        await rename(page, 1, 'Bob')
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `Bob${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await rename(page, 2, 'Bob')
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `Bob${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])
        await expect(divWithExactText(page, 'Friend name already exists')).toBeVisible()
    })

    test('friends-renaming-special-characters', async ({ page }) => {
        const { state, patterns } = await setupMultipleFriends(page)
        await restoreUser(page, 'Alice', state)

        await rename(page, 0, 'Bob The Builder')
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob The Builder${patterns.bob}Remove`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await rename(page, 1, 'Charlie123')
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob The Builder${patterns.bob}Remove`, `Charlie123${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await rename(page, 2, 'David With A Very Long Name That Has Many Words')
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob The Builder${patterns.bob}Remove`, `Charlie123${patterns.charlie}Remove`, `David With A Very Long Name That Has Many Words${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await safeReload(page)
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob The Builder${patterns.bob}Remove`, `Charlie123${patterns.charlie}Remove`, `David With A Very Long Name That Has Many Words${patterns.david}Remove`, `Eve${patterns.eve}Remove`])
    })

    test('friends-renaming-stats-view', async ({ page }) => {
        const { state, patterns } = await setupMultipleFriends(page)
        await restoreUser(page, 'Alice', state)

        await page.getByRole('button', { name: 'Mean Statistics', exact: true }).click()

        await rename(page, 0, 'Bob2')
        await expect(divWithText(page, 'Bob2')).toBeVisible()

        await rename(page, 1, 'Charlie2')
        await expect(divWithText(page, 'Charlie2')).toBeVisible()

        await page.getByRole('button', { name: 'Today', exact: true }).click()
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `Charlie2${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await page.getByRole('button', { name: 'Mean Statistics', exact: true }).click()

        await rename(page, 2, 'Bob2')
        await expect(divWithText(page, 'David')).toBeVisible()
        await expect(divWithExactText(page, 'Friend name already exists')).toBeVisible()

        await rename(page, 3, '')
        await expect(divWithText(page, 'Eve')).toBeVisible()
        await expect(divWithExactText(page, 'Friend name cannot be empty')).toBeVisible()
    })

    test('friends-renaming-multiple-changes', async ({ page }) => {
        const { state, patterns } = await setupMultipleFriends(page)
        await restoreUser(page, 'Alice', state)

        await rename(page, 0, 'Bob1')
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob1${patterns.bob}Remove`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await rename(page, 0, 'Bob2')
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await rename(page, 0, 'Bob3')
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob3${patterns.bob}Remove`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await rename(page, 0, 'Bob')
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob${patterns.bob}Remove`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await safeReload(page)
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob${patterns.bob}Remove`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])
    })
})
