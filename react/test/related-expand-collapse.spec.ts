import { expect, Locator, Page } from '@playwright/test'

import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const link = (page: Page, text: string): Locator => page.locator('a', { hasText: new RegExp(`^${text}$`) })

// California has 58 counties, so the "County" relationship group
// will have >10 regions and show the expand/collapse button.
urbanstatsFixture('related expand collapse', `${target}/article.html?longname=California%2C+USA`, { beforeEach: waitForLoading }, () => {
    test('related group with more than 10 regions shows More button initially', async ({ page }) => {
        await expect(link(page, 'More').first()).toBeVisible()
        await expect(link(page, 'Less')).toHaveCount(0)
        await expect(link(page, 'Yuba County')).toHaveCount(0)
    })

    test('clicking More shows all regions and Less button', async ({ page }) => {
        const moreButton = link(page, 'More')
        await expect(moreButton.first()).toBeVisible()
        const initialMoreButtonCount = await moreButton.count()
        await moreButton.first().click()
        await expect(link(page, 'Less').first()).toBeVisible()
        await expect(moreButton).toHaveCount(initialMoreButtonCount - 1)
        await expect(link(page, 'Yuba County')).toBeVisible()
    })

    test('clicking Less collapses back to initial state', async ({ page }) => {
        await link(page, 'More').first().click()
        await link(page, 'Less').first().click()
        await expect(link(page, 'More').first()).toBeVisible()
        await expect(link(page, 'Less')).toHaveCount(0)
        await expect(link(page, 'Yuba County')).toHaveCount(0)
    })

    test('clicking More/Less maintains button position in viewport', async ({ page }) => {
        await link(page, 'More').first().scrollIntoViewIfNeeded()

        const getButtonTop = (text: string): Promise<number> => link(page, text).first().evaluate(el => el.getBoundingClientRect().top)

        const topBeforeExpand = await getButtonTop('More')
        await link(page, 'More').first().click()
        const topAfterExpand = await getButtonTop('Less')
        expect(topAfterExpand).toBe(topBeforeExpand)

        const topBeforeCollapse = await getButtonTop('Less')
        await link(page, 'Less').first().click()
        const topAfterCollapse = await getButtonTop('More')
        expect(topAfterCollapse).toBe(topBeforeCollapse)
    })

    test('navigating to a new article does not reset expanded state', async ({ page }) => {
        await link(page, 'More').first().click()
        await expect(link(page, 'Less').first()).toBeVisible()
        await page.locator('button[data-test-id="1"]').first().click()
        await waitForLoading(page)
        await expect(link(page, 'Less').first()).toBeVisible()
        await expect(link(page, 'Zavala County')).toBeVisible()
    })
})
