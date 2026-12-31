import fs from 'fs'
import path from 'path'
import { gzipSync } from 'zlib'

import { test as base, expect, Locator, Page, TestInfo } from '@playwright/test'
import chalkTemplate from 'chalk-template'
import type { Protocol } from 'devtools-protocol'
import type { ProtocolMapping } from 'devtools-protocol/types/protocol-mapping'
import xmlFormat from 'xml-formatter'

import { port } from '../port'
import type { TestWindow } from '../src/utils/TestUtils'

import { AxeViolation, axeSource, runAxeInPage } from './axe'
import { getA11yOnlyFailures, setA11yOnlyFailures } from './scripts/util'

export const target = process.env.URBANSTATS_TEST_TARGET ?? `http://localhost:${port()}`

export function comparisonPage(locations: string[]): string {
    const params = new URLSearchParams()
    params.set('longnames', JSON.stringify(locations))
    return `${target}/comparison.html?${params.toString()}`
}

export function createUSSStatisticsPage(uss: string, start = 1, amount = 20, universe = 'California, USA', articleType = 'County'): string {
    return `${target}/statistic.html?uss=${encodeURIComponent(uss)}&article_type=${encodeURIComponent(articleType)}&start=${start}&amount=${amount}&universe=${encodeURIComponent(universe)}`
}

/** Thirteen judicial circuits, so that a page of them is quick to draw. */
export function tableOf(values: string): string {
    return `${target}/statistic.html?uss=${encodeURIComponent(`customNode(""); condition (true); table(columns=[column(values=${values})])`)}&article_type=Judicial+Circuit&start=1&amount=3&order=descending&universe=USA`
}

export function articleUrl(longname: string): string {
    return `/article.html?longname=${encodeURIComponent(longname).replace(/%20/g, '+')}`
}

export async function openUniverseSelector(page: Page): Promise<void> {
    await page.locator('img.universe-selector').click()
    await expect(page.locator('img.universe-selector-option').first()).toBeVisible()
}

export function geographies(...universes: string[]): { universe: string, geographyKind: string }[] {
    return universes.map(universe => ({ universe, geographyKind: 'Subnational Region' }))
}

export function geographyRows(page: Page): Locator {
    return page.locator('[data-test-id=test-geography-row]')
}

export function rowInput(page: Page, row: number, which: 0 | 1): Locator {
    return geographyRows(page).nth(row).locator('input').nth(which)
}

let screenshotNumber = 0

const failTestConsoleMessagesByPage = new WeakMap<Page, string[]>()

/** Takes the messages that would otherwise fail the test, for a test that means to provoke one */
export async function takeFailTestConsoleMessages(page: Page, expected: number): Promise<string[]> {
    const messages = failTestConsoleMessagesByPage.get(page)!
    await expect.poll(() => messages.length).toBeGreaterThanOrEqual(expected)
    return messages.splice(0)
}

let a11yViolations: { state: string, violations: AxeViolation[] }[] = []
let a11yCheckMs = 0
const endOfTestLoadingTimeoutMs = 15000

// Violations fail the test once its body is done, so they don't hide failures later in the test
async function checkA11y(page: Page, state: string): Promise<void> {
    if (!page.url().startsWith(target)) {
        return
    }
    const start = Date.now()
    const violations = await page.evaluate(runAxeInPage, { axeSource })
    a11yCheckMs += Date.now() - start
    if (violations.length > 0) {
        a11yViolations.push({ state, violations })
    }
}

export const test = base.extend<{ allowedPageErrors: string[] }>({
    // Page errors whose message contains one of these don't fail the test
    allowedPageErrors: [[], { option: true }],
    page: async ({ page, allowedPageErrors }, runTest, testInfo) => {
        screenshotNumber = 0
        a11yViolations = []
        a11yCheckMs = 0
        const failTestConsoleMessages: string[] = []
        failTestConsoleMessagesByPage.set(page, failTestConsoleMessages)
        const pageErrors: Error[] = []

        // The context rather than the page, so that tabs the page opens are checked too
        page.context().on('console', (message) => {
            // MapLibre logs the second when a style expression reads a property the feature doesn't have
            if (['[failtest]', 'Expected value to be of type'].some(failing => message.text().includes(failing))) {
                failTestConsoleMessages.push(message.text())
            }
        })
        page.context().on('weberror', (webError) => {
            if (!webError.page()?.url().includes('google.com') && !allowedPageErrors.some(allowed => webError.error().message.includes(allowed))) {
                pageErrors.push(webError.error())
            }
        })
        page.on('console', (message) => {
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
        page.on('requestfailed', (request) => {
            const errorText = request.failure()?.errorText
            if (errorText !== 'net::ERR_ABORTED') {
                console.error(chalkTemplate`{red Request failed} ${request.method()} ${request.url()}: ${errorText}`)
            }
        })
        // The context rather than the page, so that tabs the page opens are in test mode too
        await page.context().addInitScript(() => { (window as unknown as TestWindow).playwrightTest = true })

        await runTest(page)

        if (testInfo.status !== testInfo.expectedStatus || pageErrors.length > 0 || failTestConsoleMessages.length > 0) {
            // First, since the screenshot throws if the page has closed
            await saveDebugLog(page, testInfo)
            await page.screenshot({ path: path.join(snapshotsFolder(testInfo), `${titleForFileName(testInfo)}.error.png`), fullPage: true })
        }
        expect(pageErrors).toEqual([])
        expect(failTestConsoleMessages).toEqual([])

        if (page.url().startsWith(target)) {
            // Bounded, since some tests end with a request held open
            const settled = await page.evaluate(timeoutMs => Promise.race([
                (window as unknown as TestWindow).testUtils.waitForLoading('end of test').then(() => true),
                new Promise<boolean>((resolve) => { setTimeout(() => { resolve(false) }, timeoutMs) }),
            ]), endOfTestLoadingTimeoutMs)
            if (!settled) {
                console.warn(chalkTemplate`{gray Loading did not settle within ${endOfTestLoadingTimeoutMs}ms of the end of the test}`)
            }
        }
        await checkA11y(page, 'end of test')
        console.warn(chalkTemplate`{gray a11y checks took ${a11yCheckMs}ms}`)
        if (a11yViolations.length > 0 && testInfo.status === testInfo.expectedStatus) {
            const testName = path.basename(testInfo.titlePath[0], '.spec.ts')
            await setA11yOnlyFailures(testName, await getA11yOnlyFailures(testName) + 1)
        }
        expect(a11yViolations).toEqual([])
    },
})

/** The log is in IndexedDB, shared by every tab of the origin. Each page flushes its own writes, so the last read has every page's. */
async function saveDebugLog(page: Page, testInfo: TestInfo): Promise<void> {
    let text: string | undefined
    for (const candidate of page.context().pages()) {
        text = await candidate.evaluate(() => (window as unknown as TestWindow).testUtils.debugLogText()).catch(() => text)
    }
    if (text === undefined) {
        console.warn('No page could provide the debug log')
        return
    }
    const file = path.join('debug_logs', path.basename(testInfo.titlePath[0], '.spec.ts'), `${titleForFileName(testInfo)}.txt`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
}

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

// `Chrome` is the browser folder TestCafe wrote, which the reference snapshots kept
export function snapshotsFolder(testInfo: TestInfo): string {
    // Not `testInfo.file`, which is the template for a test declared in one
    return path.join('test_snapshots', path.basename(testInfo.titlePath[0], '.spec.ts'), 'Chrome')
}

// actions/upload-artifact fails on any path with one of these characters
export function titleForFileName(testInfo: TestInfo): string {
    return testInfo.title.replaceAll(/[":<>|*?]/g, '-')
}

function screenshotPath(testInfo: TestInfo, suffix = ''): string {
    screenshotNumber++
    return path.join(snapshotsFolder(testInfo), `${titleForFileName(testInfo)}${suffix}-${screenshotNumber}.png`)
}

/** Puts a file the browser never wrote in front of the snapshot comparison. */
export function saveSnapshot(testInfo: TestInfo, fileName: string, contents: Buffer | string): void {
    const dest = path.join(snapshotsFolder(testInfo), fileName)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, contents)
}

/** Saves an image that isn't a screenshot under the name the next screenshot would take. */
export function saveImage(testInfo: TestInfo, image: Buffer): void {
    saveSnapshot(testInfo, path.basename(screenshotPath(testInfo)), image)
}

export async function saveHistogram(page: Page, testInfo: TestInfo, name: string): Promise<void> {
    const output = await page.locator('.histogram-svg-panel').first().innerHTML()
    saveSnapshot(testInfo, `${name}.xml.gz`, gzipSync(xmlFormat(output)))
}

export async function waitForLoading(page: Page): Promise<void> {
    await page.evaluate(() => (window as unknown as TestWindow).testUtils.waitForLoading('test_utils'))
}

export const loaded = { beforeEach: waitForLoading }

export async function goto(page: Page, url: string): Promise<void> {
    await page.goto(url)
    await waitForLoading(page)
}

export async function dataValues(page: Page): Promise<string[]> {
    return await page.locator('span[class*=testing-statistic-value]').allInnerTexts()
}

export async function waitForMapsToRender(page: Page): Promise<void> {
    await page.evaluate(() => (window as unknown as TestWindow).testUtils.waitForMapsToRender())
}

/**
 * Rounds an element's edges to the nearest pixel, as TestCafe did for the references. `locator.screenshot()` rounds them outwards.
 * The clip also covers content that overflows the element, as TestCafe's element screenshots did.
 */
async function elementClip(locator: Locator): Promise<{ x: number, y: number, width: number, height: number }> {
    await locator.scrollIntoViewIfNeeded()
    return await locator.evaluate((element) => {
        const { left, top, right, bottom } = element.getBoundingClientRect()
        const style = getComputedStyle(element)
        const scrollRight = left + element.scrollWidth + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth)
        let scrollBottom = top + element.scrollHeight + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth)
        if (style.overflowY === 'scroll') {
            // TestCafe cropped a scrolling pane's overflow at the bottom of the window
            scrollBottom = Math.min(scrollBottom, window.innerHeight)
        }
        const [x, y] = [Math.round(left), Math.round(top)]
        return { x, y, width: Math.round(Math.max(right, scrollRight)) - x, height: Math.round(Math.max(bottom, scrollBottom)) - y }
    })
}

/** Scrolling panes start each screenshot at the top. `scrollPaneTo` scrolls one to bring a lower subject into view. */
export async function screencap(
    page: Page,
    testInfo: TestInfo,
    { fullPage = true, wait = true, removeEntireMap = true, suffix = '', scrollPaneTo, locator }: { fullPage?: boolean, wait?: boolean, removeEntireMap?: boolean, suffix?: string, scrollPaneTo?: { pane: Locator, subject: Locator }, locator?: Locator } = {},
): Promise<void> {
    if (wait) {
        await waitForLoading(page)
    }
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
    if (scrollPaneTo !== undefined) {
        // The reference screenshots were taken by TestCafe, whose scrollIntoView leaves a subject that is
        // already in view, and otherwise leaves up to 50px between it and the pane's edge
        await scrollPaneTo.pane.evaluate((pane, subject) => {
            const { top, bottom, height } = subject.getBoundingClientRect()
            const paneTop = pane.getBoundingClientRect().top + pane.clientTop
            const fromTop = Math.ceil(top - paneTop)
            const fromBottom = Math.floor(paneTop + pane.clientHeight - bottom)
            if (fromTop >= 0 && fromBottom >= 0) {
                return
            }
            const margin = Math.min(50, pane.clientHeight - height)
            if (fromTop < margin) {
                pane.scrollTop += fromTop - margin
            }
            else if (fromBottom < margin) {
                pane.scrollTop += Math.min(fromTop, margin - fromBottom)
            }
        }, await scrollPaneTo.subject.elementHandle())
    }
    // Switching theme changes image URLs, and the old image shows until the new one loads
    await page.evaluate(() => Promise.allSettled(Array.from(document.images, image => image.decode())))
    // Finishes the transitions still running, such as an edit tree category's expansion
    await page.screenshot({
        path: screenshotPath(testInfo, suffix),
        animations: 'disabled',
        ...locator === undefined ? { fullPage } : { clip: await elementClip(locator) },
    })
}

export async function download(page: Page, button: Locator): Promise<string> {
    // Drawing a large comparison's image can take longer than actionTimeout on a busy machine
    const downloading = page.waitForEvent('download', { timeout: 0 })
    await button.click()
    return await (await downloading).path()
}

export async function downloadImage(page: Page, testInfo: TestInfo): Promise<void> {
    // Map content layers are only drawn once something waits for the maps
    await waitForMapsToRender(page)
    const dest = screenshotPath(testInfo)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(await download(page, page.locator('button[aria-label="Take screenshot"]')), dest)
}

export async function downloadHistogram(page: Page, testInfo: TestInfo, nth: number): Promise<void> {
    // Map content layers are only drawn once something waits for the maps
    await waitForMapsToRender(page)
    const dest = screenshotPath(testInfo)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.copyFileSync(await download(page, page.locator('img[src="/download.png"]').nth(nth)), dest)
}

export async function downloadCSV(page: Page): Promise<string> {
    return fs.readFileSync(await download(page, page.locator('button[aria-label="Export as CSV"]')), 'utf-8')
}

export async function clickUniverseFlag(page: Page, universe: string): Promise<void> {
    await page.locator(`img.universe-selector-option[src="/icons/flags/${encodeURIComponent(universe)}.png"]`).click()
}

export async function clickMapFeature(page: Page, feature: RegExp): Promise<void> {
    await page.evaluate((regex) => {
        for (const { features, clickFeature } of (window as unknown as TestWindow).testUtils.clickableMaps.values()) {
            const name = features.find(candidate => regex.test(candidate))
            if (name !== undefined) {
                clickFeature(name)
                return
            }
        }
        throw new Error(`No feature clicked, none matching ${regex}`)
    }, feature)
}

// dnd-kit listens for pointer events, which Playwright's dragTo doesn't produce
export async function drag(page: Page, from: Locator, to: Locator): Promise<void> {
    const fromBox = (await from.boundingBox())!
    const toBox = (await to.boundingBox())!
    await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 10 })
    await page.mouse.up()
}

export async function waitForSelectedSearchResult(page: Page): Promise<void> {
    await waitForLoading(page)
    // The search worker can take longer than the default 5s when another lane shares the runner's CPUs
    await expect(page.locator('[data-test-id=selected-search-result]')).toBeAttached({ timeout: 20_000 })
}

export async function createComparison(page: Page, searchTerm: string, expectResult?: string): Promise<void> {
    const otherRegion = page.locator('input[placeholder="Other region..."],input[placeholder="Name"]')
    await otherRegion.click()
    await otherRegion.pressSequentially(searchTerm)
    await waitForSelectedSearchResult(page)
    if (expectResult !== undefined) {
        await expect(page.locator('[data-test-id=selected-search-result]')).toHaveText(expectResult)
    }
    await page.keyboard.press('Enter')
}

export async function doSearch(page: Page, searchTerm: string): Promise<void> {
    await page.locator('input[placeholder="Search Urban Stats"]').fill(searchTerm)
    await waitForSelectedSearchResult(page)
    await page.keyboard.press('Enter')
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

export async function expectLocationWithoutSettings(page: Page, expected: string): Promise<void> {
    // An article's URL keeps its default universe until it loads, which can take longer than the default 5s
    await expect.poll(() => {
        const url = new URL(page.url())
        url.searchParams.delete('s')
        return url.toString()
    }, { timeout: 20_000 }).toBe(expected)
}

export async function withHamburgerMenu(page: Page, block: () => Promise<void>): Promise<void> {
    // isVisible doesn't wait for the menu to appear
    await waitForLoading(page)
    const hamburgerMenu = page.locator('.hamburgermenu')
    if (await hamburgerMenu.isVisible()) {
        await hamburgerMenu.click()
    }
    await block()
    // The block can navigate or close the menu, so look again
    if (await hamburgerMenu.isVisible()) {
        await hamburgerMenu.click()
    }
}

/** For the checkboxes that are still in the sidebar: the settings, appearance and random ones. */
export async function checkSidebarTextboxes(page: Page, names: string[]): Promise<void> {
    await withHamburgerMenu(page, async () => {
        for (const name of names) {
            const checkbox = page.locator('div.checkbox-setting:not([inert] *)').getByRole('checkbox', { name, exact: true })
            const wasChecked = await checkbox.isChecked()
            await checkbox.click()
            await expect(checkbox, `Clicking ${name} did not toggle it`).toBeChecked({ checked: !wasChecked })
        }
    })
}

async function checkUncheckedStatBoxes(page: Page): Promise<boolean> {
    let checkedAny = false
    for (const prefix of ['edit_category_', 'edit_year_', 'edit_source ']) {
        for (const checkbox of await page.locator(`input[data-test-id^="${prefix}"]`).all()) {
            // Forced-on sources are disabled, and clicking a checked category would cycle it off.
            if (!await checkbox.isChecked() && !await checkbox.isDisabled()) {
                await checkbox.click()
                checkedAny = true
            }
        }
    }
    return checkedAny
}

export async function checkAllCategoryBoxes(page: Page): Promise<void> {
    await withEditMode(page, async () => {
        // Enabling a category can reveal years and sources that only its statistics have,
        // so keep passing over them until nothing is left unchecked.
        for (let pass = 0; pass < 5; pass++) {
            if (!await checkUncheckedStatBoxes(page)) {
                break
            }
        }
    })
    // The appearance settings, which are still in the sidebar. The years and sources are there
    // too, so this skips whatever the pass above already turned on rather than undoing it.
    await withHamburgerMenu(page, async () => {
        const checkboxes = page.locator('div.checkbox-setting:not([inert] *)')
            .filter({ hasNot: page.locator('label', { hasText: /^(Use Imperial Units|Include Historical Districts|Simple Ordinals)$/ }) })
            .locator('input')
        await expect(checkboxes.first()).toBeAttached()
        for (const checkbox of await checkboxes.all()) {
            if (!await checkbox.isChecked()) {
                await checkbox.click()
            }
        }
    })
    await page.reload()
    await waitForLoading(page)
}

export async function uncheckAllCategories(page: Page): Promise<void> {
    for (const category of await page.locator('input[data-test-id^=edit_category_]').all()) {
        if (await category.isChecked()) {
            await category.click()
        }
    }
}

export async function selectOnlyCategory(page: Page, categoryId: string): Promise<void> {
    await uncheckAllCategories(page)
    await page.locator(`input[data-test-id=edit_category_${categoryId}]`).click()
}

/**
 * Leaves Main selected with no year selected, so its groups that have years are all missing and
 * its year-less groups -- Area and Compactness -- are all that is left in the table.
 */
export async function selectMainWithoutYears(page: Page): Promise<void> {
    await withEditMode(page, async () => {
        await selectOnlyCategory(page, 'main')
        await page.locator('input[data-test-id=edit_year_2020]').click()
    })
}

export function getInput(page: Page, value: string, nth = 0): Locator {
    return page.locator(`input[value="${value}"]:not([inert] *)`).nth(nth)
}

export function linkWithExactText(page: Page, text: string): Locator {
    return page.locator('a', { hasText: new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) })
}

export async function replaceInput(page: Page, original: string, replacement: string, nth = 0): Promise<void> {
    const input = getInput(page, original, nth)
    // `fill` alone would leave the mouse where it was, and the options menu highlights the option it opens under
    await input.click()
    await input.fill(replacement)
    // Not `input.press`, since the input no longer has the original value
    await page.keyboard.press('Enter')
}

// Since memory accumulates across tests, each memory test must be in its own file
export async function memoryUsage(page: Page, filterTargets: (targetInfo: Protocol.Target.TargetInfo) => boolean = () => true): Promise<number> {
    const cdp = await page.context().newCDPSession(page)
    await page.waitForTimeout(5000) // Wait for page to load + stabilize

    // Playwright's sessions can't address a worker, so this uses the non-flattened target protocol
    interface Reply { id?: number, result?: unknown, error?: { message: string } }
    const pending = new Map<string, { resolve: (reply: Reply) => void, reject: (error: Error) => void }>()
    cdp.on('Target.receivedMessageFromTarget', ({ sessionId, message }) => {
        const reply = JSON.parse(message) as Reply
        // Events don't have an id
        if (reply.id !== undefined) {
            pending.get(sessionId)?.resolve(reply)
        }
    })
    // A worker can exit before it replies
    cdp.on('Target.detachedFromTarget', ({ sessionId }) => {
        pending.get(sessionId)?.reject(new Error('Target detached before replying'))
    })
    async function sendToTarget<Method extends keyof ProtocolMapping.Commands>(targetId: string, method: Method): Promise<ProtocolMapping.Commands[Method]['returnType']> {
        const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: false })
        const reply = new Promise<Reply>((resolve, reject) => { pending.set(sessionId, { resolve, reject }) })
            .finally(() => pending.delete(sessionId))
        // Together, so that a detach while the send is in flight isn't an unhandled rejection
        const [, { result, error }] = await Promise.all([
            cdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id: 0, method }) }),
            reply,
        ])
        await cdp.send('Target.detachFromTarget', { sessionId })
        if (error !== undefined) {
            throw new Error(`${method}: ${error.message}`)
        }
        return result as ProtocolMapping.Commands[Method]['returnType']
    }

    // The browser's own UI has targets too
    const { browserContextId } = (await cdp.send('Target.getTargetInfo')).targetInfo
    const pageTargets = async (): Promise<Protocol.Target.TargetInfo[]> =>
        (await cdp.send('Target.getTargets')).targetInfos.filter(targetInfo => targetInfo.browserContextId === browserContextId && targetInfo.type !== 'browser_ui')

    // An idle worker can be terminated at any point while its target is being used
    async function sendUnlessGone<Method extends keyof ProtocolMapping.Commands>(targetId: string, method: Method): Promise<ProtocolMapping.Commands[Method]['returnType'] | undefined> {
        try {
            return await sendToTarget(targetId, method)
        }
        catch (error) {
            if ((await pageTargets()).some(targetInfo => targetInfo.targetId === targetId)) {
                throw error
            }
            return undefined
        }
    }

    for (const targetInfo of await pageTargets()) {
        await sendUnlessGone(targetInfo.targetId, 'HeapProfiler.collectGarbage')
    }

    // Wait for garbage collection
    await page.waitForTimeout(1000)

    let bytesUsed = 0
    const targetsWithMemory: (Protocol.Target.TargetInfo & { bytes: number })[] = []

    // Targets may be cleaned up as the result of garbage collection
    for (const targetInfo of await pageTargets()) {
        if (!filterTargets(targetInfo)) {
            continue
        }
        const heapUsage = await sendUnlessGone(targetInfo.targetId, 'Runtime.getHeapUsage')
        if (heapUsage === undefined) {
            continue
        }
        const { usedSize } = heapUsage
        targetsWithMemory.push({ ...targetInfo, bytes: usedSize })
        bytesUsed += usedSize
    }

    await cdp.detach()
    console.warn(targetsWithMemory)
    console.warn(`total bytes: ${bytesUsed}`)
    return bytesUsed
}
