import fs from 'fs'
import path from 'path'

import { test as base, expect, Page, TestInfo } from '@playwright/test'
import chalkTemplate from 'chalk-template'

import { port } from '../port'
import type { TestWindow } from '../src/utils/TestUtils'

import { AxeViolation, axeSource, runAxeInPage } from './axe'
import { getA11yOnlyFailures, setA11yOnlyFailures } from './scripts/util'

// The same as test_utils.ts's, which imports TestCafe
export const target = process.env.URBANSTATS_TEST_TARGET ?? `http://localhost:${port()}`

export function comparisonPage(locations: string[]): string {
    const params = new URLSearchParams()
    params.set('longnames', JSON.stringify(locations))
    return `${target}/comparison.html?${params.toString()}`
}

let screenshotNumber = 0
let a11yViolations: { state: string, violations: AxeViolation[] }[] = []
let a11yCheckMs = 0

// Violations fail the test once its body is done, so they don't hide failures later in the test
async function checkA11y(page: Page, state: string): Promise<void> {
    if (!page.url().startsWith(target)) {
        return
    }
    const start = Date.now()
    const violations = [
        ...await page.evaluate(runAxeInPage, { axeSource, contrast: false }),
        ...await page.evaluate(runAxeInPage, { axeSource, contrast: true }),
    ]
    a11yCheckMs += Date.now() - start
    if (violations.length > 0) {
        a11yViolations.push({ state, violations })
    }
}

export const test = base.extend({
    page: async ({ page }, runTest, testInfo) => {
        screenshotNumber = 0
        a11yViolations = []
        a11yCheckMs = 0
        const failTestConsoleMessages: string[] = []
        const pageErrors: Error[] = []

        page.on('console', (message) => {
            if (message.text().includes('[failtest]')) {
                failTestConsoleMessages.push(message.text())
            }
            let text: string
            switch (message.type()) {
                case 'error':
                    text = chalkTemplate`{red ${message.text()}}`
                    break
                case 'warning':
                    text = chalkTemplate`{yellow ${message.text()}}`
                    break
                default:
                    text = message.text()
            }
            console.warn(chalkTemplate`{gray ${new Date().toISOString()} From Browser:} ${text}`)
        })
        page.on('pageerror', (error) => {
            if (!page.url().includes('google.com')) {
                pageErrors.push(error)
            }
        })
        page.on('requestfailed', (request) => {
            const errorText = request.failure()?.errorText
            if (errorText !== 'net::ERR_ABORTED') {
                console.error(chalkTemplate`{red Request failed} ${request.method()} ${request.url()}: ${errorText}`)
            }
        })
        await page.addInitScript(() => { (window as unknown as TestWindow).playwrightTest = true })

        await runTest(page)

        if (testInfo.status !== testInfo.expectedStatus || pageErrors.length > 0 || failTestConsoleMessages.length > 0) {
            await page.screenshot({ path: path.join(snapshotsFolder(testInfo), `${testInfo.title}.error.png`), fullPage: true })
        }
        expect(pageErrors).toEqual([])
        expect(failTestConsoleMessages).toEqual([])

        await checkA11y(page, 'end of test')
        console.warn(chalkTemplate`{gray a11y checks took ${a11yCheckMs}ms}`)
        if (a11yViolations.length > 0 && testInfo.status === testInfo.expectedStatus) {
            const testName = path.basename(testInfo.titlePath[0], '.spec.ts')
            await setA11yOnlyFailures(testName, await getA11yOnlyFailures(testName) + 1)
        }
        expect(a11yViolations).toEqual([])
    },
})

/** A group of tests that each start on `url`, with local storage cleared. */
export function urbanstatsFixture(name: string, url: string, { beforeEach }: { beforeEach?: (page: Page) => Promise<void> }, body: () => void): void {
    test.describe(name, () => {
        test.beforeEach(async ({ page }) => {
            await page.goto(url)
            await page.evaluate(() => { (window as unknown as TestWindow).testUtils.safeClearLocalStorage() })
            await beforeEach?.(page)
        })
        body()
    })
}

// `Chrome` is the browser folder TestCafe writes, so both frameworks share the reference snapshots
function snapshotsFolder(testInfo: TestInfo): string {
    // Not `testInfo.file`, which is the template for a test declared in one
    return path.join('test_snapshots', path.basename(testInfo.titlePath[0], '.spec.ts'), 'Chrome')
}

function screenshotPath(testInfo: TestInfo, suffix = ''): string {
    screenshotNumber++
    return path.join(snapshotsFolder(testInfo), `${testInfo.title}${suffix}-${screenshotNumber}.png`)
}

/** Puts a file the browser never wrote in front of the snapshot comparison. */
export function saveSnapshot(testInfo: TestInfo, fileName: string, contents: Buffer | string): void {
    const dest = path.join(snapshotsFolder(testInfo), fileName)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, contents)
}

export async function waitForLoading(page: Page): Promise<void> {
    await page.evaluate(() => (window as unknown as TestWindow).testUtils.waitForLoading('playwright_utils'))
}

async function waitForMapsToRender(page: Page): Promise<void> {
    await page.evaluate(() => (window as unknown as TestWindow).testUtils.waitForMapsToRender())
}

export async function screencap(page: Page, testInfo: TestInfo, { fullPage = true, removeEntireMap = true, suffix = '' } = {}): Promise<void> {
    await waitForLoading(page)
    await checkA11y(page, `screenshot ${screenshotNumber + 1}`)
    if (fullPage) {
        // Ensure the mouse pointer isn't hovering over any elements that change appearance when hovered over
        await page.mouse.move(0, 0)
    }
    await page.evaluate((removeMap) => {
        if (removeMap) {
            // disable the map, so that we're not testing the tiles
            for (const container of document.getElementsByClassName('maplibregl-canvas-container')) {
                if (container instanceof HTMLElement) {
                    container.style.visibility = 'hidden'
                }
            }
        }
        else {
            // disable the basemap layers, so that we're not testing the tiles
            (window as unknown as TestWindow).testUtils.disableBasemapLayers()
        }

        for (const userId of document.getElementsByClassName('juxtastat-user-id')) {
            userId.innerHTML = '&lt;USER ID&gt;'
        }

        // remove the flashing text caret
        document.querySelectorAll('input[type=text],textarea,[contenteditable]:not([contenteditable="false"])').forEach((element) => { element.setAttribute('style', `${element.getAttribute('style') ?? ''} caret-color: transparent;`) })

        // stop all animations (intended for moving spinners)
        document.querySelectorAll('[style*=animation]').forEach((element) => { (element as HTMLElement).style.animation = 'none' })

        // A pane with its own scrollbar would otherwise photograph wherever the last click left it
        document.querySelectorAll('[data-test=split-left]').forEach((pane) => { (pane as HTMLElement).scrollTop = 0 })
    }, removeEntireMap)
    if (!removeEntireMap) {
        await waitForMapsToRender(page)
    }
    // Switching theme changes image URLs, and the old image shows until the new one loads
    await page.evaluate(() => Promise.allSettled(Array.from(document.images, image => image.decode())))
    // Finishes the transitions still running, such as an edit tree category's expansion
    await page.screenshot({ path: screenshotPath(testInfo, suffix), fullPage, animations: 'disabled' })
}

async function download(page: Page, buttonLabel: string): Promise<string> {
    // Drawing a large comparison's image can take longer than actionTimeout on a busy machine
    const downloading = page.waitForEvent('download', { timeout: 0 })
    await page.locator(`button[aria-label="${buttonLabel}"]`).click()
    return await (await downloading).path()
}

export async function downloadImage(page: Page, testInfo: TestInfo): Promise<void> {
    // Map content layers are only drawn once something waits for the maps
    await waitForMapsToRender(page)
    const dest = screenshotPath(testInfo)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(await download(page, 'Take screenshot'), dest)
}

export async function downloadCSV(page: Page): Promise<string> {
    return fs.readFileSync(await download(page, 'Export as CSV'), 'utf-8')
}

export async function waitForSelectedSearchResult(page: Page): Promise<void> {
    await waitForLoading(page)
    // The search worker can take longer than the default 5s when another lane shares the runner's CPUs
    await expect(page.locator('[data-test-id=selected-search-result]')).toBeAttached({ timeout: 20_000 })
}

/** Edit mode is ephemeral, so it has to be reopened after a reload or navigation. */
export async function enterEditMode(page: Page): Promise<void> {
    await page.locator('[data-test-id=edit-mode-edit]').click()
    await expect(page.locator('[data-test-id=edit-mode-filter]')).toBeVisible()
    // Categories are always on the tree, so counting a checkbox after this doesn't see a half-rendered one
    await expect(page.locator('input[data-test-id^=edit_category_]').first()).toBeAttached()
}

export async function exitEditMode(page: Page): Promise<void> {
    await page.locator('[data-test-id=edit-mode-done]').click()
    await expect(page.locator('[data-test-id=edit-mode-edit]')).toBeVisible()
}

export async function withEditMode<T>(page: Page, block: () => Promise<T>): Promise<T> {
    await enterEditMode(page)
    const result = await block()
    await exitEditMode(page)
    return result
}

/** Categories, years and sources are always reachable on the edit tree; a group inside a collapsed category is not. */
export async function checkTextboxes(page: Page, names: string[]): Promise<void> {
    await page.locator('[data-test-id=edit-mode-edit]').click()
    for (const name of names) {
        // Rows with `for` are a group's statistics, which can repeat the name of a checkbox further up
        await page.locator('label:not([for])').getByRole('checkbox', { name, exact: true }).click()
    }
    await page.locator('[data-test-id=edit-mode-done]').click()
}

export async function uncheckAllCategories(page: Page): Promise<void> {
    for (const category of await page.locator('input[data-test-id^=edit_category_]').all()) {
        if (await category.isChecked()) {
            await category.click()
        }
    }
}
