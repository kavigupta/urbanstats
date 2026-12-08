import fs from 'fs'

import { expect, Locator, Page } from '@playwright/test'

import type { TestWindow } from '../src/utils/TestUtils'

import { checkTextboxes, doSearch, screencap, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const testLocation = `${target}/article.html?longname=San+Marino+city%2C+California%2C+USA`

async function mapFeatureNames(page: Page): Promise<string[]> {
    return await page.evaluate(() => Array.from((window as unknown as TestWindow).testUtils.clickableMaps.values()).flatMap(({ features }) => features))
}

/** Waits for the `present` feature first, since a map that hasn't loaded has no features at all. */
async function expectMapFeatures(page: Page, { present, absent = [] }: { present: string, absent?: string[] }): Promise<void> {
    await expect.poll(() => mapFeatureNames(page)).toContainEqual(expect.stringContaining(present))
    for (const name of absent) {
        await expect.poll(() => mapFeatureNames(page)).not.toContainEqual(expect.stringContaining(name))
    }
}

function spanContaining(page: Page, text: string): Locator {
    return page.locator('span', { hasText: new RegExp(text) })
}

async function expectMetric(page: Page): Promise<void> {
    await expect(spanContaining(page, 'km').first()).toBeVisible()
    await expect(spanContaining(page, 'mi')).toHaveCount(0)
}

urbanstatsFixture('settings regression test', testLocation, {
    beforeEach: async (page) => {
        const savedSettings = fs.readFileSync('test/assets/saved-settings-1.json', 'utf-8')
        await page.evaluate((settings) => { localStorage.setItem('settings', settings) }, savedSettings)
        // Not a reload, since the settings param would keep the old settings
        await page.goto(testLocation)
        await waitForLoading(page)
    },
}, () => {
    test('check-settings-loaded', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
        await expectMapFeatures(page, { present: 'Huntington Library', absent: ['Pasadena city', '91101'] })
    })

    test('check-settings-loaded-desktop', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })

    test('check-settings-persistent', async ({ page }) => {
        await expect(spanContaining(page, 'mi').first()).toBeVisible()
        await doSearch(page, 'Pasadena, CA, USA')
        await expect(page).toHaveURL(/\/article\.html\?longname=Pasadena\+city%2C\+California%2C\+USA/)
        await waitForLoading(page)

        await page.getByRole('checkbox', { name: 'Use Imperial Units', exact: true }).click()
        await expectMetric(page)

        await page.reload()
        await waitForLoading(page)
        await expectMetric(page)
    })

    test('check-related-button-checkboxes-page-specific', async ({ page }) => {
        await doSearch(page, '91108')
        await expect(page).toHaveURL(/\/article\.html\?longname=91108%2C\+USA/)
        await waitForLoading(page)
        // Units are not page specific
        await expect(spanContaining(page, 'mi').first()).toBeVisible()
        // San Marino's page shows neighborhoods, but this one shouldn't
        await expectMapFeatures(page, { present: 'San Marino city', absent: ['Huntington Library'] })
    })

    test('checkboxes-can-be-checked', async ({ page }) => {
        await expectMapFeatures(page, { present: 'Huntington Library', absent: ['Pasadena CCD'] })
        await page.locator('li', { hasText: 'Pasadena CCD' }).locator('input').click()
        await expectMapFeatures(page, { present: 'Pasadena CCD' })
        // Check that this is persistent by going to Berkeley
        await doSearch(page, 'Berkeley, CA, USA')
        await expect(page).toHaveURL(/\/article\.html\?longname=Berkeley\+city%2C\+California%2C\+USA/)
        await waitForLoading(page)
        await expectMapFeatures(page, { present: 'Briones CCD' })
    })
})

urbanstatsFixture('plot mode settings link', `${target}/article.html?longname=Germany&universe=world`, { beforeEach: waitForLoading }, () => {
    test('plot-mode-carries-over-settings-link', async ({ page }) => {
        const modeSelect = page.locator('[data-test-id=plot_mode]')
        // The distribution plot is per-day, the monthly one is a series over months
        const distributionLabel = page.locator('.histogram-svg-panel text', { hasText: '% of days' }).first()

        await checkTextboxes(page, ['Weather'])
        await page.locator('[aria-label="Expand Mean high temp"]').click()
        await expect(modeSelect).toBeVisible()
        const monthlyLink = page.url()
        await modeSelect.selectOption({ label: 'Distribution' })
        await expect(distributionLabel).toBeVisible()
        await expect.poll(() => page.url()).not.toBe(monthlyLink)

        const link = page.url()
        await page.evaluate(() => { (window as unknown as TestWindow).testUtils.safeClearLocalStorage() })
        await page.goto(link)
        await waitForLoading(page)

        await expect(modeSelect, 'link should reopen in the distribution view').toHaveValue('temperature_histogram')
        await expect(distributionLabel, 'link should restore the distribution plot, not the monthly one').toBeVisible()
    })
})
