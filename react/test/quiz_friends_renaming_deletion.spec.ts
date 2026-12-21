import { expect, Locator, Page } from '@playwright/test'

import { target, test } from './playwright_utils'
import { friends, quizFixture, restoreUser, safeReload, setupMultipleFriends } from './quiz_playwright_utils'

const today = 'quiz.html#date=99'

const removeButtons = (page: Page): Locator => page.getByRole('button', { name: 'Remove', exact: true })

const divWithText = (page: Page, text: string): Locator => page.locator('div', { hasText: text }).first()

async function rename(page: Page, nth: number, name: string): Promise<void> {
    const field = page.locator('span.editable_content').nth(nth)
    await field.click()
    await field.fill(name)
    await field.press('Enter')
}

quizFixture('friends renaming test', `${target}/${today}`, {}, () => {
    test('friends-renaming-after-deletion', async ({ page }) => {
        const { state, patterns } = await setupMultipleFriends(page)
        await restoreUser(page, 'Alice', state)

        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob${patterns.bob}Remove`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        // Deleting a middle friend leaves a tombstone
        await removeButtons(page).nth(1).click()
        await expect(removeButtons(page)).toHaveCount(3)
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob${patterns.bob}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await rename(page, 0, 'Bob2')
        await expect(divWithText(page, 'Bob2')).toBeVisible()
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        // Must not rename Eve through a stale index
        await rename(page, 1, 'David2')
        await expect(divWithText(page, 'David2')).toBeVisible()
        await expect(divWithText(page, 'Bob2')).toBeVisible()
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `David2${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await rename(page, 2, 'Eve2')
        await expect(divWithText(page, 'Eve2')).toBeVisible()
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `David2${patterns.david}Remove`, `Eve2${patterns.eve}Remove`])

        await safeReload(page)
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Bob2${patterns.bob}Remove`, `David2${patterns.david}Remove`, `Eve2${patterns.eve}Remove`])
    })

    test('friends-renaming-after-multiple-deletions', async ({ page }) => {
        const { state, patterns } = await setupMultipleFriends(page)
        await restoreUser(page, 'Alice', state)

        await removeButtons(page).nth(0).click()
        await expect(removeButtons(page)).toHaveCount(3)
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await removeButtons(page).nth(1).click()
        await expect(removeButtons(page)).toHaveCount(2)
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Charlie${patterns.charlie}Remove`, `Eve${patterns.eve}Remove`])

        await rename(page, 0, 'Charlie2')
        await expect(divWithText(page, 'Charlie2')).toBeVisible()
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Charlie2${patterns.charlie}Remove`, `Eve${patterns.eve}Remove`])

        await rename(page, 1, 'Eve2')
        await expect(divWithText(page, 'Eve2')).toBeVisible()
        await expect(divWithText(page, 'Charlie2')).toBeVisible()
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Charlie2${patterns.charlie}Remove`, `Eve2${patterns.eve}Remove`])

        await safeReload(page)
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Charlie2${patterns.charlie}Remove`, `Eve2${patterns.eve}Remove`])
    })

    test('friends-renaming-after-deletion-first-and-last', async ({ page }) => {
        const { state, patterns } = await setupMultipleFriends(page)
        await restoreUser(page, 'Alice', state)

        await removeButtons(page).nth(0).click()
        await expect(removeButtons(page)).toHaveCount(3)
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`, `Eve${patterns.eve}Remove`])

        await removeButtons(page).nth(2).click()
        await expect(removeButtons(page)).toHaveCount(2)
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Charlie${patterns.charlie}Remove`, `David${patterns.david}Remove`])

        await rename(page, 0, 'Charlie2')
        await expect(divWithText(page, 'Charlie2')).toBeVisible()
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Charlie2${patterns.charlie}Remove`, `David${patterns.david}Remove`])

        await rename(page, 1, 'David2')
        await expect(divWithText(page, 'David2')).toBeVisible()
        await expect(divWithText(page, 'Charlie2')).toBeVisible()
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Charlie2${patterns.charlie}Remove`, `David2${patterns.david}Remove`])

        await safeReload(page)
        await expect(friends(page)).toHaveText([`You${patterns.alice}Copy Link`, `Charlie2${patterns.charlie}Remove`, `David2${patterns.david}Remove`])
    })
})
