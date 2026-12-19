import { expect, Page } from '@playwright/test'

import { comparisonPage, downloadImage, enterEditMode, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

/** Screenshots should leave out the edit tree and staging banner, which the reference images check. */

/** Takes a link with an extra year selected back to a page saved without it, which stages that year. */
async function enterStagingMode(page: Page): Promise<void> {
    await enterEditMode(page)
    const year2010 = page.locator('input[data-test-id=edit_year_2010]')
    const linkWithout2010 = page.url()
    await year2010.click()
    await expect.poll(() => page.url()).not.toBe(linkWithout2010)
    const linkWith2010 = page.url()
    await year2010.click()
    await expect.poll(() => page.url()).not.toBe(linkWith2010)

    await page.goto(linkWith2010)
    await waitForLoading(page)
    await expect(page.locator('[data-test-id=staging_controls]'), 'the page should be showing the staging banner to leave out').toBeVisible()
}

export function editStagingScreenshotTests(platform: 'mobile' | 'desktop'): void {
    const platformFixture = (name: string, url: string, body: () => void): void => {
        urbanstatsFixture(name, url, {
            beforeEach: async (page) => {
                if (platform === 'mobile') {
                    await page.setViewportSize({ width: 400, height: 800 })
                }
                await waitForLoading(page)
            },
        }, body)
    }

    platformFixture('article edit and staging screenshots', `${target}/article.html?longname=San+Francisco+city%2C+California%2C+USA`, () => {
        test('article-edit-mode-absent-from-screenshot', async ({ page }, testInfo) => {
            await enterEditMode(page)
            await downloadImage(page, testInfo)
        })

        test('article-staging-absent-from-screenshot', async ({ page }, testInfo) => {
            await enterStagingMode(page)
            await downloadImage(page, testInfo)
        })
    })

    platformFixture('comparison edit and staging screenshots', comparisonPage([
        'San Francisco city, California, USA',
        'Boston city, Massachusetts, USA',
    ]), () => {
        test('comparison-edit-mode-absent-from-screenshot', async ({ page }, testInfo) => {
            await enterEditMode(page)
            await downloadImage(page, testInfo)
        })

        test('comparison-staging-absent-from-screenshot', async ({ page }, testInfo) => {
            await enterStagingMode(page)
            await downloadImage(page, testInfo)
        })
    })
}
