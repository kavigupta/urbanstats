import fs from 'fs'

import { expect, Page } from '@playwright/test'

import { target, test, urbanstatsFixture, waitForLoading, waitForSelectedSearchResult } from './playwright_utils'

async function downloadDebugLog(page: Page): Promise<{ tab: string, text: string }[]> {
    const downloading = page.waitForEvent('download')
    await page.getByRole('link', { name: 'Download debug log', exact: true }).click()
    const [userAgent, ...lines] = fs.readFileSync(await (await downloading).path(), 'utf-8').trim().split('\n')
    expect(userAgent).toMatch(/^User agent: Mozilla/)
    return lines.map((line) => {
        const [, tab, text] = /^\S+ (\S+) \[[^\]]*\] (.*)$/.exec(line)!
        return { tab, text }
    })
}

const isExecutedSearch = ({ text }: { text: string }): boolean => text.endsWith('ms to execute search')

urbanstatsFixture('debug log', `${target}/`, {}, () => {
    test('debug-log-persists-and-correlates-workers', async ({ page }) => {
        const searchField = page.locator('input[placeholder="Search Urban Stats"]')
        await searchField.click()
        await searchField.pressSequentially('Pasadena')
        await waitForSelectedSearchResult(page)
        // The worker's write may not have committed yet
        await expect.poll(async () => (await downloadDebugLog(page)).some(isExecutedSearch), { timeout: 20_000 }).toBe(true)

        await page.reload()
        await waitForLoading(page)

        const lines = await downloadDebugLog(page)
        // Only the search typed before the reload executes one
        const executed = lines.find(isExecutedSearch)
        expect(executed?.tab.endsWith('/search')).toBe(true)
        const pageTab = executed!.tab.slice(0, -'/search'.length)
        expect(lines.some(({ tab, text }) => tab === pageTab && text.startsWith('Requested new search worker'))).toBe(true)
    })
})
