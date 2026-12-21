import { expect } from '@playwright/test'

import { linkWithExactText, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

// California has 58 counties, so the "County" relationship group
// will have >10 regions and show the expand/collapse button.
urbanstatsFixture('related expand collapse', `${target}/article.html?longname=California%2C+USA`, { beforeEach: waitForLoading }, () => {
    test('related group with more than 10 regions shows More button initially', async ({ page }) => {
        await expect(linkWithExactText(page, 'More').first()).toBeVisible()
        await expect(linkWithExactText(page, 'Less')).toHaveCount(0)
        await expect(linkWithExactText(page, 'Yuba County')).toHaveCount(0)
    })

    test('clicking More shows all regions and Less button', async ({ page }) => {
        const moreButton = linkWithExactText(page, 'More')
        await expect(moreButton.first()).toBeVisible()
        const initialMoreButtonCount = await moreButton.count()
        await moreButton.first().click()
        await expect(linkWithExactText(page, 'Less').first()).toBeVisible()
        await expect(moreButton).toHaveCount(initialMoreButtonCount - 1)
        await expect(linkWithExactText(page, 'Yuba County')).toBeVisible()
    })

    test('clicking Less collapses back to initial state', async ({ page }) => {
        await linkWithExactText(page, 'More').first().click()
        await linkWithExactText(page, 'Less').first().click()
        await expect(linkWithExactText(page, 'More').first()).toBeVisible()
        await expect(linkWithExactText(page, 'Less')).toHaveCount(0)
        await expect(linkWithExactText(page, 'Yuba County')).toHaveCount(0)
    })

    test('clicking More/Less maintains button position in viewport', async ({ page }) => {
        await linkWithExactText(page, 'More').first().scrollIntoViewIfNeeded()

        const getButtonTop = (text: string): Promise<number> => linkWithExactText(page, text).first().evaluate(el => el.getBoundingClientRect().top)

        const topBeforeExpand = await getButtonTop('More')
        await linkWithExactText(page, 'More').first().click()
        const topAfterExpand = await getButtonTop('Less')
        expect(topAfterExpand).toBe(topBeforeExpand)

        const topBeforeCollapse = await getButtonTop('Less')
        await linkWithExactText(page, 'Less').first().click()
        const topAfterCollapse = await getButtonTop('More')
        expect(topAfterCollapse).toBe(topBeforeCollapse)
    })

    test('navigating to a new article does not reset expanded state', async ({ page }) => {
        await linkWithExactText(page, 'More').first().click()
        await expect(linkWithExactText(page, 'Less').first()).toBeVisible()
        await page.locator('button[data-test-id="1"]').first().click()
        await waitForLoading(page)
        await expect(linkWithExactText(page, 'Less').first()).toBeVisible()
        await expect(linkWithExactText(page, 'Zavala County')).toBeVisible()
    })
})
