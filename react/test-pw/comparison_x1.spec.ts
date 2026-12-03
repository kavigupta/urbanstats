import fs from 'fs'
import path from 'path'

import { expect, Page, test, TestInfo } from '@playwright/test'

import { port } from '../port'
import type { TestWindow } from '../src/utils/TestUtils'

// A port of test/comparison_x1.test.ts, to time Playwright against TestCafe

const target = process.env.URBANSTATS_TEST_TARGET ?? `http://localhost:${port()}`
const snapshotsFolder = 'test_snapshots/comparison_x1/Chrome'

function comparisonPage(locations: string[]): string {
    const params = new URLSearchParams()
    params.set('longnames', JSON.stringify(locations))
    return `${target}/comparison.html?${params.toString()}`
}

let screenshotNumber = 0
let failTestConsoleMessages: string[] = []

function screenshotPath(testInfo: TestInfo): string {
    screenshotNumber++
    return path.join(snapshotsFolder, `${testInfo.title}-${screenshotNumber}.png`)
}

async function waitForLoading(page: Page): Promise<void> {
    await page.evaluate(() => (window as unknown as TestWindow).testUtils.waitForLoading('test_utils'))
}

async function screencap(page: Page, testInfo: TestInfo): Promise<void> {
    await waitForLoading(page)
    await page.mouse.move(0, 0)
    await page.evaluate(() => {
        for (const container of document.getElementsByClassName('maplibregl-canvas-container')) {
            if (container instanceof HTMLElement) {
                container.style.visibility = 'hidden'
            }
        }
        document.querySelectorAll('input[type=text],textarea,[contenteditable]:not([contenteditable="false"])').forEach((element) => { element.setAttribute('style', `${element.getAttribute('style')} caret-color: transparent;`) })
        document.querySelectorAll('[style*=animation]').forEach((element) => { (element as HTMLElement).style.animation = 'none' })
        document.querySelectorAll('[data-test-hide-corners]').forEach((element) => { (element as HTMLElement).style.borderRadius = '0px' })
        document.querySelectorAll('[data-test=split-left]').forEach((pane) => { (pane as HTMLElement).scrollTop = 0 })
    })
    await page.screenshot({ path: screenshotPath(testInfo), fullPage: true })
}

async function download(page: Page, ariaLabel: string): Promise<string> {
    const [downloaded] = await Promise.all([
        page.waitForEvent('download'),
        page.locator(`button[aria-label="${ariaLabel}"]`).click(),
    ])
    return await downloaded.path()
}

async function downloadImage(page: Page, testInfo: TestInfo): Promise<void> {
    await page.evaluate(() => (window as unknown as TestWindow).testUtils.waitForMapsToRender())
    const downloaded = await download(page, 'Take screenshot')
    const dest = screenshotPath(testInfo)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(downloaded, dest)
}

async function downloadCSV(page: Page, name: string): Promise<void> {
    const downloaded = await download(page, 'Export as CSV')
    fs.mkdirSync(snapshotsFolder, { recursive: true })
    fs.copyFileSync(downloaded, path.join(snapshotsFolder, `${name}.csv`))
}

async function waitForSelectedSearchResult(page: Page): Promise<void> {
    await waitForLoading(page)
    await expect(page.locator('[data-test-id=selected-search-result]')).toBeAttached({ timeout: 20_000 })
}

function urbanstatsFixture(name: string, url: string, body: () => void, beforeEach?: (page: Page) => Promise<void>): void {
    test.describe(name, () => {
        test.beforeEach(async ({ page }) => {
            screenshotNumber = 0
            page.on('console', (message) => {
                if (message.text().includes('[failtest]')) {
                    failTestConsoleMessages.push(message.text())
                }
                console.warn(`${new Date().toISOString()} From Browser: ${message.text()}`)
            })
            // The app checks for TestCafe's global to know it's under test
            await page.addInitScript(() => { (window as unknown as TestWindow)['%hammerhead%'] = {} })
            await page.goto(url)
            await page.evaluate(() => { (window as unknown as TestWindow).testUtils.safeClearLocalStorage() })
            await page.setViewportSize({ width: 1400, height: 800 })
            await beforeEach?.(page)
        })
        test.afterEach(() => {
            const messages = failTestConsoleMessages
            failTestConsoleMessages = []
            expect(messages).toEqual([])
        })
        body()
    })
}

urbanstatsFixture('transpose comparision', `${target}/comparison.html?longnames=%5B%22China%22%2C%22USA%22%2C%22Japan%22%2C%22Indonesia%22%5D&s=6TunChiToWxwZeDP`, () => {
    test('renders transpose comparision', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })

    test('transpose screencap', async ({ page }, testInfo) => {
        await downloadImage(page, testInfo)
    })

    test('transpose csv export', async ({ page }) => {
        await downloadCSV(page, 'csv-export-transpose-comparison')
    })
})

urbanstatsFixture('scrolling transpose comparison', `${target}/comparison.html?longnames=%5B"Santa+Clarita+city%2C+California%2C+USA"%2C"Santa+Clara+city%2C+California%2C+USA"%2C"Boston+city%2C+Massachusetts%2C+USA"%2C"San+Francisco+city%2C+California%2C+USA"%2C"Denver+city%2C+Colorado%2C+USA"%5D&s=8gkGqBdgQkNpHJZ`, () => {
    test('renders scrolling transpose comparision', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })

    test('scrolling transpose csv export', async ({ page }) => {
        await downloadCSV(page, 'csv-export-scrolling-transpose-comparison')
    })
})

urbanstatsFixture('mobile transpose', `${target}/comparison.html?longnames=%5B%22California%2C+USA%22%2C%22Texas%2C+USA%22%2C%22Florida%2C+USA%22%5D&s=2EoPvra9nrE8zYq`, () => {
    test('renders mobile transpose correctly', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
    })

    test('mobile transpose screencap', async ({ page }, testInfo) => {
        await downloadImage(page, testInfo)
    })
}, async (page) => {
    await page.setViewportSize({ width: 400, height: 800 })
})

urbanstatsFixture('transpose with duplicate', `${target}/comparison.html?longnames=%5B%22California%2C+USA%22%2C%22Texas%2C+USA%22%2C%22Florida%2C+USA%22%2C%22Texas%2C+USA%22%5D&s=k32AgBaBU3tCGR`, () => {
    test('removing duplicate does not glitch out', async ({ page }, testInfo) => {
        await page.locator('[data-test-id=manipulation-button-delete]').nth(3).click()
        await screencap(page, testInfo)
    })
})

urbanstatsFixture('comparison add many cities', comparisonPage(['Los Angeles city, California, USA']), () => {
    for (const platform of ['desktop', 'mobile']) {
        test(`comparison-add-many-cities-${platform}`, async ({ page }, testInfo) => {
            if (platform === 'mobile') {
                await page.setViewportSize({ width: 400, height: 800 })
            }

            await screencap(page, testInfo)

            const citiesToAdd = [
                'New York city, New York, USA',
                'Denver city, Colorado, USA',
                'Anchorage municipality, Alaska, USA',
                'Houston city, Texas, USA',
                'Miami city, Florida, USA',
                'Chicago city, Illinois, USA',
            ]
            for (const city of citiesToAdd) {
                const input = page.locator('input[placeholder="Name"]')
                await input.click()
                await input.pressSequentially(city)
                await waitForSelectedSearchResult(page)
                await page.keyboard.press('Enter')
                await screencap(page, testInfo)
                await downloadImage(page, testInfo)
            }
        })
    }
})

urbanstatsFixture('comparison with histogram in the middle of two columns transposed', `${target}/comparison.html?longnames=%5B%22District+of+Columbia%2C+USA%22%2C%22Nevada%2C+USA%22%2C%22Arizona%2C+USA%22%2C%22Utah%2C+USA%22%2C%22New+York%2C+USA%22%2C%22Washington%2C+USA%22%2C%22Idaho%2C+USA%22%2C%22Montana%2C+USA%22%5D&s=SAaYfgWFQJBoK9dB`, () => {
    test('renders comparison with histogram in the middle of two columns transposed', async ({ page }, testInfo) => {
        await screencap(page, testInfo)
        await downloadImage(page, testInfo)
    })
})
