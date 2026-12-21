import { gunzipSync } from 'zlib'

import { APIRequestContext, expect } from '@playwright/test'

import { DefaultMap } from '../src/utils/DefaultMap'

import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

export async function loadSitemap(request: APIRequestContext): Promise<string[]> {
    // The server gzips robots.txt with a Content-Encoding the client undoes, but the sitemaps are .gz files
    const robotsResponse = await request.get(`${target}/robots.txt`)
    await expect(robotsResponse).toBeOK()
    const robots = await robotsResponse.text()
    const sitemapUrls = Array.from(robots.matchAll(/Sitemap: (.+)/g)).map(matches => matches[1])
    expect(sitemapUrls).not.toEqual([])
    const sitemapsContents = await Promise.all(sitemapUrls.map(async (sitemapUrl) => {
        const response = await request.get(sitemapUrl.replaceAll('https://urbanstats.org', target))
        await expect(response).toBeOK()
        return gunzipSync(await response.body()).toString()
    }))
    const sitemapContents = sitemapsContents.flatMap(string => string.replaceAll('https://urbanstats.org', target).split('\n'))
    console.warn(`Sitemap has ${sitemapContents.length} entries`)
    return sitemapContents
}

// Each shard samples independently and then visits its share, so the number of pages
// visited per run stays the same as when this was one test.
export function visitSitemapLinks(testFn: typeof test.only, shard: number, numShards: number): void {
    urbanstatsFixture(`sitemap links ${shard}`, target, {}, () => {
        testFn(`can visit sitemap links ${shard}`, async ({ page, request }) => {
            // Each shard takes 2-4 minutes, close to the default limit
            test.setTimeout(600_000)
            // Visit at least 10 of each base url
            // Meant to be random so our test starts flaking if some links are bad

            const sitemap = await loadSitemap(request)
            const byBase = new DefaultMap<string, string[]>(() => [])
            for (const url of sitemap) {
                const base = url.split('?')[0]
                byBase.get(base).push(url)
            }

            const visitUrls: string[] = []
            const numToSample = 90
            for (const urls of byBase.values()) {
                for (let sampled = 0; sampled < numToSample && urls.length > 0; sampled++) {
                    const index = Math.floor(Math.random() * urls.length)
                    visitUrls.push(urls[index])
                    urls.splice(index, 1)
                }
            }

            for (const [index, url] of visitUrls.entries()) {
                if (index % numShards !== shard) {
                    continue
                }
                console.warn(url)
                await page.goto(url)
                await waitForLoading(page)
                const descriptorKind = page.locator('#pageState_current_descriptor_kind')
                await expect(descriptorKind).toBeAttached()
                await expect(descriptorKind).not.toHaveValue('error')
                await expect(page.locator('[data-test-id=article-warning]')).toHaveCount(0)
            }
        })
    })
}
