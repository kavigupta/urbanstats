import { expect } from '@playwright/test'

import { target, test, waitForLoading } from './playwright_utils'
import { clickButtons, quizFixture } from './quiz_playwright_utils'

quizFixture('buttons to other quizzes on juxta completion', `${target}/quiz.html`, {}, () => {
    test('navigate around quizzes', async ({ page }) => {
        await page.setViewportSize({ width: 400, height: 800 })
        await clickButtons(page, ['a', 'b', 'a', 'b', 'a'])

        const juxtaButton = page.locator('a', { hasText: /^Play Juxtastat$/ })
        const retroButton = page.locator('a', { hasText: /^Play Retrostat$/ })
        const infiniteButton = page.locator('a', { hasText: /^Play Juxtastat Infinite$/ })

        await expect(retroButton).toBeVisible()
        await expect(infiniteButton).toBeVisible()
        await expect(juxtaButton).toHaveCount(0)

        await retroButton.click()
        await expect(page).toHaveURL(/\/quiz\.html#mode=retro/)

        await clickButtons(page, ['a', 'b', 'a', 'b', 'a'])

        await expect(infiniteButton).toBeVisible()
        await expect(juxtaButton).toHaveCount(0)
        await expect(retroButton).toHaveCount(0)

        // Navigate back to juxta, should not show retro button
        await page.goto(`${target}/quiz.html`)
        await waitForLoading(page)

        await expect(infiniteButton).toBeVisible()
        await expect(juxtaButton).toHaveCount(0)
        await expect(retroButton).toHaveCount(0)

        await infiniteButton.click()
        await expect(page).toHaveURL(/\/quiz\.html#mode=infinite/)
        await expect(page.locator('#quiz-answer-button-a').first()).toBeVisible()

        // Eventually fail the infinite quiz
        for (let i = 0; i < 100; i++) {
            await waitForLoading(page)
            if (await page.locator('#quiz-answer-button-a').count() === 0) {
                break
            }
            await clickButtons(page, ['a'])
        }

        await expect(page.locator('#quiz-result-summary-emoji')).toBeVisible()
        await waitForLoading(page)
        await expect(juxtaButton).toHaveCount(0)
        await expect(retroButton).toHaveCount(0)
        await expect(infiniteButton).toHaveCount(0)
    })
})
