import { expect } from '@playwright/test'

import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'
import { loadSitemap } from './sitemap_test_template'

urbanstatsFixture('home page', target, { beforeEach: waitForLoading }, () => {
    test('sitemap contains all links in sidebar', async ({ page, request }) => {
        const sidebarLinks = page.locator('.left_panel a[href]')
        await expect(sidebarLinks.first()).toBeVisible()
        const sidebarLinksWithoutTarget = await sidebarLinks.evaluateAll(links => links.map(link => link.getAttribute('href')!))
        const remap = (link: string): string => link === '/' ? target : target + link
        const sitemap = await loadSitemap(request)
        const missingFromSitemap = sidebarLinksWithoutTarget.map(remap).filter(link => !sitemap.includes(link))
        expect(missingFromSitemap).toEqual([])
    })
})
