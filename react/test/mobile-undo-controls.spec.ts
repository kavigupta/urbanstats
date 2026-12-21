import { expect } from '@playwright/test'

import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

test.use({ viewport: { width: 400, height: 800 } })

urbanstatsFixture('mobile undo controls', `${target}/mapper.html`, {}, () => {
    test('undo is on screen once the mapper has loaded', async ({ page }) => {
        await waitForLoading(page)
        await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeInViewport({ ratio: 1 })
    })
})
