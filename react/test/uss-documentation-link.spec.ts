import { expect, Locator, Page } from '@playwright/test'

import { checkSelector, toggleCustomScript } from './mapper_playwright_utils'
import { urlFromCode } from './mapper_test_shared'
import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

function docButton(page: Page): Locator {
    return page.locator('a[title="USS Documentation"]:not([inert] *)')
}

const code = 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)'

urbanstatsFixture(`quick-${code}`, urlFromCode('Urban Center', 'Iceland', code), { beforeEach: waitForLoading }, () => {
    test('uss documentation button links to docs page', async ({ page }) => {
        await toggleCustomScript(page)
        await expect(docButton(page)).toHaveAttribute('href', /\/uss-documentation\.html/)
        await expect(docButton(page)).toHaveAttribute('target', '_blank')
        const popup = page.waitForEvent('popup')
        await docButton(page).click()
        await expect(await popup).toHaveURL(/\/uss-documentation\.html/)
    })

    test('uss documentation button not present outside custom script mode', async ({ page }) => {
        await expect(checkSelector(page, /^Enable custom script/)).toBeVisible()
        await expect(docButton(page)).toHaveCount(0)
    })
})

urbanstatsFixture('uss docs page has no documentation button', `${target}/uss-documentation.html`, { beforeEach: waitForLoading }, () => {
    test('uss documentation button not present on docs page', async ({ page }) => {
        await expect(page.locator('#pageState_current_descriptor_kind')).toHaveValue('ussDocumentation')
        await expect(docButton(page)).toHaveCount(0)
    })
})
