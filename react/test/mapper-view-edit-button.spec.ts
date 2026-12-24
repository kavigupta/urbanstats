import { expect } from '@playwright/test'

import { urlFromCode } from './mapper_test_shared'
import { mainCode, screencap, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

const code = `pMap(
    data=density_pw_1km,
    scale=logScale(),
    ramp=rampUridis,
    relativeArea=population,
    maxRadius=20,
    basemap=noBasemap()
)`

urbanstatsFixture('mapper view mode', urlFromCode('Urban Center', 'Argentina', code), { beforeEach: waitForLoading }, () => {
    test('view opens a viewer whose edit button returns to the editor', async ({ page }, testInfo) => {
        const popup = page.waitForEvent('popup')
        await page.locator('button', { hasText: /^View$/ }).click()
        const viewer = await popup
        await expect(viewer).toHaveURL(/view=true/)
        await viewer.waitForLoadState()
        await waitForLoading(viewer)
        const editButton = viewer.locator('a[role=button]', { hasText: /^Edit$/ })
        await expect(editButton).toBeVisible()
        await screencap(viewer, testInfo, { fullPage: false, removeEntireMap: false })
        await editButton.click()
        await waitForLoading(viewer)
        await expect(editButton).toHaveCount(0)
        await expect.poll(async () => (await mainCode(viewer).textContent())?.trim()).toBe(code)
        await expect(viewer).not.toHaveURL(/view=true/)
    })
})
