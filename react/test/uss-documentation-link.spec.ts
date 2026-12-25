import { expect, Locator, Page } from '@playwright/test'

import { mapper } from './mapper_playwright_utils'
import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'
import { checkSelector, toggleCustomScript } from './uss_editor_playwright_utils'

function docButton(page: Page): Locator {
    return page.locator('a[title="USS Documentation"]:not([inert] *)')
}

const code = 'customNode("");\ncondition (true)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)'

mapper(test, 'uss documentation button links to docs page', { code }, async (page) => {
    await toggleCustomScript(page)
    await expect(docButton(page)).toHaveAttribute('href', /\/uss-documentation\.html/)
    await expect(docButton(page)).toHaveAttribute('target', '_blank')
    const popup = page.waitForEvent('popup')
    await docButton(page).click()
    await expect(await popup).toHaveURL(/\/uss-documentation\.html/)
})

mapper(test, 'uss documentation button not present outside custom script mode', { code }, async (page) => {
    await expect(checkSelector(page, /^Enable custom script/)).toBeVisible()
    await expect(docButton(page)).toHaveCount(0)
})

urbanstatsFixture('uss docs page has no documentation button', `${target}/uss-documentation.html`, { beforeEach: waitForLoading }, () => {
    test('uss documentation button not present on docs page', async ({ page }) => {
        await expect(page.locator('#pageState_current_descriptor_kind')).toHaveValue('ussDocumentation')
        await expect(docButton(page)).toHaveCount(0)
    })
})
