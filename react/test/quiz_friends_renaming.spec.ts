import { expect, Locator, Page } from '@playwright/test'

import { target, test } from './playwright_utils'
import { friends, quizFixture, restoreUser, safeReload, setupMultipleFriends } from './quiz_playwright_utils'

const today = 'quiz.html#date=99'

const divWithText = (page: Page, text: string): Locator => page.locator('div', { hasText: text }).first()

const divWithExactText = (page: Page, text: string): Locator => page.locator('div', { hasText: new RegExp(`^${text}$`) }).first()

async function rename(page: Page, nth: number, name: string): Promise<void> {
    const field = page.locator('span.editable_content').nth(nth)
    await field.click()
    await field.fill(name)
    await field.press('Enter')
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
