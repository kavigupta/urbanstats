import { expect, Page } from '@playwright/test'
import chalkTemplate from 'chalk-template'

import { DefaultMap } from '../src/utils/DefaultMap'

import { expectLocationWithoutSettings, target, test, urbanstatsFixture, waitForLoading, waitForSelectedSearchResult } from './playwright_utils'

async function networkUsage(page: Page): Promise<(label: string) => Promise<number>> {
    const cdpSession = await page.context().newCDPSession(page)

    await page.waitForTimeout(5000) // Wait for page to load + stabilize

    await cdpSession.send('Network.clearBrowserCache')

    // On the context, so that the search and script workers' requests count too
    let requestBytes: { url: string, bytes: number }[] = []
    let pending: Promise<void>[] = []
    page.context().on('requestfinished', (request) => {
        pending.push(request.sizes().then((sizes) => {
            requestBytes.push({ url: request.url(), bytes: sizes.responseBodySize + sizes.responseHeadersSize })
        }))
    })

    return async (label: string) => {
        await page.waitForTimeout(5000) // wait for page to finish
        await Promise.all(pending)
        pending = []

        const urlTree = new DefaultMap(() => ({ bytes: 0, folders: new DefaultMap(() => ({ bytes: 0, requests: [] as [string, number][] })) }))

        for (const { url, bytes } of requestBytes) {
            const match = /^(https?:\/\/[^\/]+)(\/[^\/]*)?(.*)$/.exec(url)
            if (match !== null) {
                const [, origin, folder, rest] = match
                urlTree.get(origin).bytes += bytes
                urlTree.get(origin).folders.get(folder).bytes += bytes
                urlTree.get(origin).folders.get(folder).requests.push([rest, bytes])
            }
        }

        const totalData = requestBytes.reduce((sum, { bytes }) => sum + bytes, 0)

        function formatBytes(bytes: number, chalkColor: string): string {
            return chalkTemplate`{${chalkColor} ${bytes.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '_').padStart(10)}}`
        }

        // eslint-disable-next-line no-restricted-syntax -- fine to use for console output
        console.warn(`${formatBytes(totalData, 'magenta')} bytes network usage ${label}`)
        for (const [originKey, originValue] of urlTree.entries()) {
            // eslint-disable-next-line no-restricted-syntax -- fine to use for console output
            console.warn(`${formatBytes(originValue.bytes, 'cyan')}    ${originKey}`)
            for (const [folderKey, folderValue] of originValue.folders) {
                // eslint-disable-next-line no-restricted-syntax -- fine to use for console output
                console.warn(`${formatBytes(folderValue.bytes, 'blue')}        ${folderKey}`)
                if (folderValue.requests.length === 1 && folderValue.requests[0][0] === '') {
                    continue
                }
                for (const [requestKey, bytes] of folderValue.requests) {
                    console.warn(`${formatBytes(bytes, 'dim')}            ${requestKey}`)
                }
            }
        }

        requestBytes = []

        return totalData
    }
}

urbanstatsFixture('home page', `${target}/`, { beforeEach: waitForLoading }, () => {
    test('under network limit home page navigate to california', async ({ page }) => {
        const flushNetworkUsage = await networkUsage(page)
        await page.goto(`${target}/`)
        expect(await flushNetworkUsage('home')).toBeLessThan(590_000)
        await page.locator('input[placeholder="Search Urban Stats"]').fill('california')
        await waitForSelectedSearchResult(page)
        expect(await flushNetworkUsage('search')).toBeLessThan(2_200_000)
        await page.keyboard.press('Enter')
        expect(await flushNetworkUsage('article')).toBeLessThan(2_800_000)
    })

    test('under network limit stat counties by population', async ({ page }) => {
        const flushNetworkUsage = await networkUsage(page)
        await page.goto(`${target}/`)
        await page.locator('input[placeholder="Search Urban Stats"]').fill('county area')
        await waitForSelectedSearchResult(page)
        expect(await flushNetworkUsage('search')).toBeLessThan(2_800_000)
        await page.keyboard.press('Enter')
        await expectLocationWithoutSettings(page, `${target}/statistic.html?statname=Area&article_type=County&start=1&amount=20&universe=USA`)
        expect(await flushNetworkUsage('stat')).toBeLessThan(1_850_000)
    })
})
