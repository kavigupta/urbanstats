import fs from 'fs'
import path from 'path'
import { gzipSync } from 'zlib'

import chalkTemplate from 'chalk-template'
import type { Protocol } from 'devtools-protocol'
import downloadsFolder from 'downloads-folder'
import { ClientFunction, Selector } from 'testcafe'
import xmlFormat from 'xml-formatter'

import { port } from '../port'
import type { TestWindow } from '../src/utils/TestUtils'

import { collapseAnimationMs, editCheckbox, editCheckboxPrefixes, withEditMode } from './edit_mode_test_utils'
import { urlFromCode } from './mapper-utils'
import { getA11yOnlyFailures, setA11yOnlyFailures } from './scripts/util'

export const target = process.env.URBANSTATS_TEST_TARGET ?? `http://localhost:${port()}`
export const searchField = Selector('input').withAttribute('placeholder', 'Search Urban Stats')
export const getLocation = ClientFunction(() => document.location.href)
export const getLocationWithoutSettings = ClientFunction(() => {
    const url = new URL(document.location.href)
    url.searchParams.delete('s')
    return url.toString()
})

export function comparisonPage(locations: string[]): string {
    const params = new URLSearchParams()
    params.set('longnames', JSON.stringify(locations))
    return `${target}/comparison.html?${params.toString()}`
}

export async function checkTextboxesDirect(t: TestController, txts: string[], nth: number = 0): Promise<void> {
    for (const txt of txts) {
        const checkbox = Selector('div.checkbox-setting:not([inert] *)')
        // filter for label
            .filter(node => node.querySelector('label')!.innerText === txt, { txt })
        // get nth
            .nth(nth)
        // find checkbox
            .find('input')
        // a click that lands while the panel is still moving misses, leaving the setting as it was
        await flaky(t, async () => {
            const wasChecked = await checkbox.checked
            await t.click(checkbox)
            await t.expect(checkbox.checked).eql(!wasChecked, `Clicking ${txt} did not toggle it`)
        })
    }
}
/** For the checkboxes that are still in the sidebar: the settings, appearance and random ones. */
export async function checkSidebarTextboxes(t: TestController, txts: string[]): Promise<void> {
    await withHamburgerMenu(t, async () => {
        await checkTextboxesDirect(t, txts)
    })
}

export const hamburgerMenu = Selector('div').withAttribute('class', 'hamburgermenu')

export async function withHamburgerMenu(t: TestController, block: () => Promise<void>): Promise<void> {
    if (await hamburgerMenu.exists) {
        await t.click(hamburgerMenu)
    }
    await block()
    if (await hamburgerMenu.exists) {
        await t.click(hamburgerMenu)
    }
}

const colorModes = [
    { suffix: 'light', theme: 'Light Mode', colorblind: false },
    { suffix: 'dark', theme: 'Dark Mode', colorblind: false },
    { suffix: 'colorblind', theme: 'Light Mode', colorblind: true },
    { suffix: 'colorblind-dark', theme: 'Dark Mode', colorblind: true },
]

const themeSelect = Selector('.theme-setting').find('select')
const colorblindCheckbox = Selector('div.checkbox-setting:not([inert] *)')
    .filter(node => node.querySelector('label')!.innerText === 'Colorblind Mode')
    .find('input')

async function setColorMode(t: TestController, theme: string, colorblind: boolean): Promise<void> {
    await withHamburgerMenu(t, async () => {
        await t.click(themeSelect).click(themeSelect.find('option').withExactText(theme))
        await t.expect(themeSelect.value).eql(theme)
        if (await colorblindCheckbox.checked !== colorblind) {
            // a click that lands while the panel is still moving misses
            await flaky(t, async () => {
                await t.click(colorblindCheckbox)
                await t.expect(colorblindCheckbox.checked).eql(colorblind)
            })
        }
    })
}

/** Screenshots the current page in light, dark, colorblind and colorblind dark mode, then restores the settings. */
export async function screencapAllModes(t: TestController, take: (t: TestController, options: { suffix: string }) => Promise<void>): Promise<void> {
    let originalTheme = ''
    let originalColorblind = false
    await withHamburgerMenu(t, async () => {
        originalTheme = await themeSelect.value ?? ''
        originalColorblind = await colorblindCheckbox.checked === true
    })
    for (const { suffix, theme, colorblind } of colorModes) {
        await setColorMode(t, theme, colorblind)
        await take(t, { suffix })
    }
    await setColorMode(t, originalTheme, originalColorblind)
}

export function warningNamed(message: string, name: string): Selector {
    return Selector('.for-testing-table-row')
        .withText(message)
        .find('[data-test-id=article-warning-name]')
        .withExactText(name)
}

export async function warningRowNames(): Promise<string[]> {
    const cells = await arrayFromSelector(Selector('[data-test-id=article-warning-name]'))
    return Promise.all(cells.map(async cell => (await cell.innerText).trim()))
}

/**
 * Categories, years and sources are always reachable on the edit tree; a group inside a
 * collapsed category is not (see checkIndividualStat).
 */
export async function checkTextboxes(t: TestController, txts: string[]): Promise<void> {
    await withEditMode(t, async () => {
        for (const txt of txts) {
            await t.click(editCheckbox(txt))
        }
    })
}

// individual (non-category) stat checkboxes -- e.g. "Mean high temp" within the "Weather"
// category -- are nested inside their category's collapsible section and only become
// interactable once the category itself is expanded.
export async function checkIndividualStat(t: TestController, category: string, stat: string): Promise<void> {
    await withEditMode(t, async () => {
        await t.click(Selector(`[aria-label="Expand ${category} category"]`))
        // wait for the open animation
        await t.wait(collapseAnimationMs)
        await t.click(editCheckbox(stat))
    })
}

async function checkUncheckedStatBoxes(t: TestController): Promise<boolean> {
    const { category, year, source } = editCheckboxPrefixes
    let checkedAny = false
    for (const prefix of [category, year, source]) {
        for (const check of await arrayFromSelector(Selector(`input[data-test-id^="${prefix}"]`))) {
            // Forced-on sources are disabled, and clicking a checked category would cycle it off.
            if (!await check.checked && !await check.hasAttribute('disabled')) {
                await t.click(check)
                checkedAny = true
            }
        }
    }
    return checkedAny
}

export async function checkAllCategoryBoxes(t: TestController): Promise<void> {
    await withEditMode(t, async () => {
        // Enabling a category can reveal years and sources that only its statistics have,
        // so keep passing over them until nothing is left unchecked.
        for (let pass = 0; pass < 5; pass++) {
            if (!await checkUncheckedStatBoxes(t)) {
                break
            }
        }
    })
    // The appearance settings, which are still in the sidebar. The years and sources are there
    // too, so this skips whatever the pass above already turned on rather than undoing it.
    await withHamburgerMenu(t, async () => {
        const checkboxes = Selector('div.checkbox-setting:not([inert] *)')
            .filter((node) => {
                const label = node.querySelector('label')!.innerText
                return (
                    label !== 'Use Imperial Units'
                    && label !== 'Include Historical Districts'
                    && label !== 'Simple Ordinals'
                )
            }).find('input')
        for (let i = 0; i < await checkboxes.count; i++) {
            if (!await checkboxes.nth(i).checked) {
                await t.click(checkboxes.nth(i))
            }
        }
    })
    // reload
    await safeReload(t)
}

export async function waitForQuizLoading(t: TestController): Promise<void> {
    // Wait for various components that need to load
    while (await Selector(`[data-test-loading-quiz=true]`).exists) {
        // this really shouldn't take that long to load, a few extra checks should be fine
        await t.wait(100)
    }
}

export async function waitForLoading(): Promise<void> {
    return ClientFunction(() => (window as unknown as TestWindow).testUtils.waitForLoading('test_utils'))()
}

export async function debugLog(): Promise<{ tab: string, text: string }[]> {
    return ClientFunction(() => (window as unknown as TestWindow).testUtils.debugLog())()
}

export async function waitForMapsToRender(): Promise<void> {
    return ClientFunction(() => (window as unknown as TestWindow).testUtils.waitForMapsToRender())()
}

async function prepForImage(t: TestController, options: { hover: boolean, removeEntireMap: boolean, resetPaneScroll: boolean }): Promise<void> {
    if (options.hover) {
        await t.hover('body', { offsetX: 0, offsetY: 0 }) // Ensure the mouse pointer isn't hovering over any elements that change appearance when hovered over
    }
    await t.eval(() => {
        if (options.removeEntireMap) {
            // disable the map, so that we're not testing the tiles
            for (const x of document.getElementsByClassName('maplibregl-canvas-container')) {
                if (x instanceof HTMLElement) {
                    x.style.visibility = 'hidden'
                }
            }
        }
        else {
            // disable the basemap layers, so that we're not testing the tiles
            (window as unknown as TestWindow).testUtils.disableBasemapLayers()
        }

        for (const x of document.getElementsByClassName('juxtastat-user-id')) {
            x.innerHTML = '&lt;USER ID&gt;'
        }

        // remove the flashing text caret
        document.querySelectorAll('input[type=text],textarea,[contenteditable]:not([contenteditable="false"])').forEach((element) => { element.setAttribute('style', `${element.getAttribute('style')} caret-color: transparent;`) })

        // stop all animations (intended for moving spinners)
        document.querySelectorAll('[style*=animation]').forEach((element) => { (element as HTMLElement).style.animation = 'none' })

        // hide corners on some elements where having corners causes screenshot comparison flakes
        document.querySelectorAll('[data-test-hide-corners]').forEach((element) => { (element as HTMLElement).style.borderRadius = '0px' })

        // A pane that scrolls on its own would otherwise photograph wherever the last click left it
        if (options.resetPaneScroll) {
            document.querySelectorAll('[data-test=split-left]').forEach((pane) => { (pane as HTMLElement).scrollTop = 0 })
        }
    }, { dependencies: { options } })
}

let screenshotNumber = 0

function screenshotPath(t: TestController, suffix: string): string {
    screenshotNumber++
    return `${t.browser.name}/${t.test.name}${suffix === '' ? '' : `-${suffix}`}-${screenshotNumber}.png`
}

/** Scrolling panes start each screenshot at the top. `scrollPaneTo` scrolls a lower subject into view. */
export type ScreencapOptions = { suffix?: string, wait?: boolean, fullPage?: boolean, removeEntireMap?: boolean, scrollPaneTo?: Selector } & ({ selector?: undefined } | ({ selector?: Selector } & TakeElementScreenshotOptions))

export async function screencap(t: TestController, { fullPage = true, wait = true, selector, removeEntireMap = true, scrollPaneTo, suffix = '', ...options }: ScreencapOptions = {}): Promise<void> {
    if (wait) {
        await waitForLoading()
    }
    await checkA11y(`screenshot ${screenshotNumber + 1}`)
    await prepForImage(t, { hover: fullPage, removeEntireMap, resetPaneScroll: selector === undefined })
    if (!removeEntireMap) {
        await waitForMapsToRender()
    }
    if (scrollPaneTo !== undefined) {
        await t.scrollIntoView(scrollPaneTo)
    }
    if (selector !== undefined) {
        await t.takeElementScreenshot(selector, screenshotPath(t, suffix), options)
    }
    else {
        await t.takeScreenshot({
            path: screenshotPath(t, suffix),
            fullPage,
        })
    }
}

export async function grabDownload(t: TestController, button: Selector, suffix: string): Promise<void> {
    // Map content layers are only drawn once something waits for the maps
    await waitForMapsToRender()
    const laterThan = new Date().getTime()
    await t.click(button)
    await copyMostRecentFile(t, laterThan, suffix)
}

export async function downloadImage(t: TestController): Promise<void> {
    const download = Selector('button').withAttribute('aria-label', 'Take screenshot')
    await grabDownload(t, download, '.png')
}

export async function downloadHistogram(t: TestController, nth: number): Promise<void> {
    const download = Selector('img').withAttribute('src', '/download.png').nth(nth)
    await grabDownload(t, download, '.png')
}

export async function downloadCSV(t: TestController): Promise<string> {
    const laterThan = Date.now()
    const csvButton = Selector('button').withAttribute('aria-label', 'Export as CSV')
    await t.click(csvButton)

    const downloadedFilePath = await waitForDownload(t, laterThan, '.csv')
    const csvContent = fs.readFileSync(downloadedFilePath, 'utf-8')
    return csvContent
}

function mostRecentDownload(suffix: string): { path: string, mtime: number } | undefined {
    // get the most recent file in the downloads folder
    const files = fs.readdirSync(downloadsFolder())
    const sorted = files
        .filter(x => !x.startsWith('.') && !x.endsWith('.crdownload') && x.endsWith(suffix))
        .map(x => path.join(downloadsFolder(), x))
        .sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
    if (sorted.length === 0) {
        return undefined
    }
    const latest = sorted[0]
    const mtime = fs.statSync(latest).mtimeMs
    return { path: latest, mtime }
}

export async function waitForDownload(t: TestController, laterThan: number, suffix: string): Promise<string> {
    while (true) {
        const download = mostRecentDownload(suffix)
        if (download !== undefined && download.mtime > laterThan) {
            return download.path
        }
        console.warn(chalkTemplate`{yellow No file found in downloads folder, waiting for download to complete}`)
        // wait for the download to finish
        await t.wait(100)
    }
}

/** Puts a file the browser never wrote in front of the snapshot comparison. */
function saveSnapshot(t: TestController, relativePath: string, contents: Buffer | string): void {
    // @ts-expect-error -- TestCafe doesn't have a public API for the screenshots folder
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- TestCafe doesn't have a public API for the screenshots folder
    const snapshotsFolder: string = t.testRun.opts.screenshots.path ?? (() => { throw new Error() })()
    const dest = path.join(snapshotsFolder, relativePath)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, contents)
}

export function saveImage(t: TestController, image: Buffer): void {
    saveSnapshot(t, screenshotPath(t, ''), image)
}

async function copyMostRecentFile(t: TestController, laterThan: number, suffix: string): Promise<void> {
    const mrdp = await waitForDownload(t, laterThan, suffix)
    saveImage(t, fs.readFileSync(mrdp))
}

/** Compared against the reference of the same name by `checkSnapshots`. */
export function saveString(t: TestController, string: string, name: string, format: 'json' | 'xml' | 'txt' | 'csv', gzip = true): void {
    switch (format) {
        case 'json':
            string = JSON.stringify(JSON.parse(string), null, 2)
            break
        case 'xml':
            string = xmlFormat(string)
            break
        case 'txt':
        case 'csv':
            break
    }

    saveSnapshot(t, `${t.browser.name}/${name}.${format}${gzip ? '.gz' : ''}`, gzip ? gzipSync(string) : string)
}

export async function safeClearLocalStorage(t: TestController): Promise<void> {
    await flaky(t, () =>
        ClientFunction(() => {
            (window as unknown as TestWindow).testUtils.safeClearLocalStorage()
        })(),
    )
}

const consoleEnabled = new WeakSet()
let failTestConsoleMessages: string[] = []

async function printConsoleMessages(t: TestController): Promise<void> {
    const cdp = await t.getCurrentCDPSession()
    if (consoleEnabled.has(cdp)) {
        return
    }
    consoleEnabled.add(cdp)
    cdp.Console.on('messageAdded', (event) => {
        const timestamp = new Date().toISOString()
        if (event.message.text.includes('[failtest]')) {
            failTestConsoleMessages.push(event.message.text)
        }
        let text: string
        switch (event.message.level) {
            case 'error':
                text = chalkTemplate`{red ${event.message.text}}`
                break
            case 'warning':
                text = chalkTemplate`{yellow ${event.message.text}}`
                break
            default:
                text = event.message.text
        }
        console.warn(chalkTemplate`{gray ${timestamp} From Browser:} ${text}`)
    })
    await cdp.Console.enable()
}

/** Takes the messages that would otherwise fail the test, for a test that means to provoke one */
export async function takeFailTestConsoleMessages(t: TestController, expected: number): Promise<string[]> {
    const deadline = Date.now() + 5000
    while (failTestConsoleMessages.length < expected && Date.now() < deadline) {
        await t.wait(100)
    }
    const messages = failTestConsoleMessages
    failTestConsoleMessages = []
    return messages
}

async function throwIfTestFailFromConsole(t: TestController): Promise<void> {
    try {
        await t.expect(failTestConsoleMessages).eql([])
    }
    finally {
        failTestConsoleMessages = []
    }
}

const networkEnabled = new WeakSet()

async function printFailedNetworkRequests(t: TestController): Promise<void> {
    const cdp = await t.getCurrentCDPSession()
    if (networkEnabled.has(cdp)) {
        return
    }
    networkEnabled.add(cdp)

    const inFlight = new Map<Protocol.Network.RequestId, { sent: Protocol.Network.RequestWillBeSentEvent, response?: Protocol.Network.Response }>()

    cdp.Network.on('requestWillBeSent', (sent) => {
        inFlight.set(sent.requestId, { sent })
    })
    cdp.Network.on('responseReceived', (event) => {
        const inFlightRequest = inFlight.get(event.requestId)
        if (inFlightRequest !== undefined) {
            inFlightRequest.response = event.response
        }
    })
    cdp.Network.on('loadingFinished', (event) => {
        inFlight.delete(event.requestId)
    })
    cdp.Network.on('loadingFailed', (event) => {
        const inFlightRequest = inFlight.get(event.requestId)
        inFlight.delete(event.requestId)
        // `inspector` means withInterceptedRequests failed this one on purpose
        if (event.canceled || event.blockedReason === 'inspector') {
            return
        }
        const { sent, response } = inFlightRequest ?? {}
        const details = [
            `${event.errorText} after ${Math.round((event.timestamp - (sent?.timestamp ?? event.timestamp)) * 1000)}ms, type ${event.type}`,
            ...event.blockedReason === undefined ? [] : [`blocked: ${event.blockedReason}`],
            ...event.corsErrorStatus === undefined ? [] : [`cors: ${event.corsErrorStatus.corsError} (${event.corsErrorStatus.failedParameter})`],
            // A response means the headers arrived and the failure was partway through the body
            ...response === undefined ? [] : [`response: ${response.status} ${response.statusText} from ${response.remoteIPAddress}, headers ${JSON.stringify(response.headers)}`],
            ...(sent?.initiator.stack?.callFrames ?? []).slice(0, 5).map(frame => `at ${frame.functionName || '<anonymous>'} (${frame.url}:${frame.lineNumber})`),
        ]
        console.error(chalkTemplate`{red Request failed} ${sent?.request.method ?? '???'} ${sent?.request.url ?? event.requestId}\n${details.map(line => `    ${line}`).join('\n')}`)
    })

    await cdp.Network.enable({ })

    // The search and script workers fetch too, and requests are only reported on the session of
    // the target that made them
    await cdp.Target.setDiscoverTargets({ discover: true })
    cdp.Target.on('targetCreated', ({ targetInfo }) => {
        if (targetInfo.type !== 'worker' && targetInfo.type !== 'service_worker') {
            return
        }
        void (async () => {
            const { sessionId } = await cdp.Target.attachToTarget({ ...targetInfo, flatten: true })
            await cdpSessionWithSessionId(cdp, sessionId).Network.enable({})
        })().catch((error: unknown) => {
            console.warn(chalkTemplate`{yellow Could not watch requests of ${targetInfo.url}}`, error)
        })
    })
}

export function urbanstatsFixture(name: string, url: string, beforeEach?: (t: TestController) => Promise<void>, { afterEach, requestHooks = [] }: {
    afterEach?: (t: TestController) => Promise<void>
    requestHooks?: object[]
} = {}): FixtureFn {
    if (url.startsWith('/')) {
        url = target + url
    }
    else {
        // assert url starts with TARGET
        if (!url.startsWith(target)) {
            throw new Error(`URL ${url} does not start with ${target}`)
        }
    }
    return fixture(name)
        .page(url)
        .beforeEach(async (t) => {
            await printConsoleMessages(t)
            await printFailedNetworkRequests(t)
            screenshotNumber = 0
            a11yViolations = []
            a11yCheckMs = 0
            await safeClearLocalStorage(t)
            await t.resizeWindow(1400, 800)
            await beforeEach?.(t)
        }).skipJsErrors({ pageUrl: /google\.com/ }).afterEach(async (t) => {
            await throwIfTestFailFromConsole(t)
            await checkA11y('end of test')
            console.warn(chalkTemplate`{gray a11y checks took ${a11yCheckMs}ms}`)
            if (a11yViolations.length > 0) {
                // @ts-expect-error -- TestCafe private API
                // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access -- TestCafe private API
                const testBodyPassed = (t.testRun.errs as unknown[]).length === 0
                if (testBodyPassed) {
                    const test = getCurrentTest(t)
                    await setA11yOnlyFailures(test, await getA11yOnlyFailures(test) + 1)
                }
            }
            await afterEach?.(t)
            await t.expect(a11yViolations.length).eql(0, JSON.stringify(a11yViolations, undefined, 2))
        }).requestHooks(requestHooks)
}

let totalTOTPWait = 0

// A flaky block containing a TOTP wait would otherwise spend its whole budget sleeping, and never get a second attempt
export function creditTOTPWait(wait: number): void {
    totalTOTPWait += wait
}

export async function flaky<T>(t: TestController, doThing: () => Promise<T>): Promise<T> {
    const start = Date.now()
    const startTOTPWait = totalTOTPWait
    while (true) {
        try {
            return await doThing()
        }
        catch (error) {
            console.error(chalkTemplate`{red flaky failed with error}`, error)
            await t.takeScreenshot({
                path: `${t.browser.name}/${t.test.name}.flaky.error.png`,
                fullPage: true,
            })
            if (Date.now() - (totalTOTPWait - startTOTPWait) > start + 30 * 1000) {
                console.error(chalkTemplate`{red flaky timed out}`)
                throw error
            }
        }
    }
}

export async function arrayFromSelector(selector: Selector): Promise<Selector[]> {
    return Array.from({ length: await selector.count }, (_, n) => selector.nth(n))
}

export function pageDescriptorKind(): Promise<string | undefined> {
    return Selector('#pageState_current_descriptor_kind').value
}

export async function safeReload(t: TestController): Promise<void> {
    // eslint-disable-next-line no-restricted-syntax -- This is the utility that replaces location.reload()
    await t.eval(() => setTimeout(() => { location.reload() }, 0))
    await flaky(t, async () => {
        await waitForLoading() // This is flaky since the page can unload while it's running
    })
}

export const openInNewTabModifiers = process.platform === 'darwin' ? { meta: true } : { ctrl: true }

// The search worker can take longer than the default 5s when another lane shares the runner's CPUs
export const searchResultsTimeout = { timeout: 20_000 }

export async function waitForSelectedSearchResult(t: TestController): Promise<string> {
    await waitForLoading()
    const selectedSearchResult = Selector('[data-test-id=selected-search-result]')
    await t.expect(selectedSearchResult.exists).ok(searchResultsTimeout)
    return await selectedSearchResult.textContent
}

export async function doSearch(t: TestController, searchTerm: string): Promise<void> {
    await t.typeText(searchField, searchTerm)
    await waitForSelectedSearchResult(t)
    await t.pressKey('enter')
}

export async function createComparison(t: TestController, searchTerm: string, expectResult?: string): Promise<void> {
    const otherRegion = Selector('input[placeholder="Other region..."],input[placeholder="Name"]')
    await t
        .click(otherRegion)
        .typeText(otherRegion, searchTerm)
    const result = await waitForSelectedSearchResult(t)
    if (expectResult !== undefined) {
        await t.expect(result).eql(expectResult)
    }
    await t.pressKey('enter')
}

export function mapFeatureName(r: RegExp): Promise<string | undefined> {
    return ClientFunction(() => {
        for (const { features } of (window as unknown as TestWindow).testUtils.clickableMaps.values()) {
            for (const feature of features) {
                if (r.test(feature)) {
                    return feature
                }
            }
        }
        return
    }, { dependencies: { r } })()
}

export async function clickMapFeature(r: RegExp): Promise<void> {
    return ClientFunction(() => {
        for (const { features, clickFeature } of (window as unknown as TestWindow).testUtils.clickableMaps.values()) {
            for (const feature of features) {
                if (r.test(feature)) {
                    clickFeature(feature)
                    return
                }
            }
        }
        throw new Error(`No feature clicked, none matching ${r}`)
    }, { dependencies: { r } })()
}

export async function dataValues(): Promise<string[]> {
    const selector = Selector('span').withAttribute('class', /testing-statistic-value/)
    const values = [] as string[]
    for (let i = 0; i < await selector.count; i++) {
        values.push(await selector.nth(i).innerText)
    }
    return values
}

export function cdpSessionWithSessionId<T extends Object>(cdpSession: T, sessionId: string): T {
    // https://issues.chromium.org/issues/406821212#comment2
    return new Proxy(cdpSession, {
        get(s, prop: keyof Object) {
            // eslint-disable-next-line @typescript-eslint/unbound-method -- the proxy binds it to the target below
            const value: unknown = s[prop]
            if (value instanceof Function) {
                return function (...args: unknown[]) {
                    return value.apply(s, args.concat([sessionId])) as unknown
                }
            }
            if (value instanceof Object) {
                return cdpSessionWithSessionId(value, sessionId)
            }
            return value
        },
    })
}

export async function clickUniverseFlag(t: TestController, universe: string): Promise<void> {
    await flaky(t, async () => { // Universe flag sometimes isn't loaded
        await t.click(
            Selector('img')
                .withAttribute('class', 'universe-selector-option')
                .withAttribute('src', `/icons/flags/${encodeURIComponent(universe)}.png`))
    })
}

export async function resizeForPlatform(t: TestController, platform: 'mobile' | 'desktop'): Promise<void> {
    switch (platform) {
        case 'mobile':
            await t.resizeWindow(400, 800)
            break
        case 'desktop':
            await t.resizeWindow(1400, 800)
            break
    }
}

export async function uncheckAllCategories(t: TestController): Promise<void> {
    for (const check of await arrayFromSelector(Selector(`input[data-test-id^=${editCheckboxPrefixes.category}]`))) {
        if (await check.checked) {
            await t.click(check)
        }
    }
}

// Gets the non-extension part of the test file, e.g. if running search.test.ts -> search
export function getCurrentTest(t: TestController): string {
    // @ts-expect-error -- TestCafe private API
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access -- TestCafe private API
    const testFileName: string = t.testRun.test.testFile.filename
    return /([^/]+)\.test\.ts$/.exec(testFileName)![1]
}

export const mapper = (testFn: () => TestFn) => (
    name: string,
    { code, geo = 'Urban Center', universe = 'Iceland' }: { code: string, geo?: string, universe?: string },
    testBlock: (t: TestController) => Promise<void>,
): void => {
    // use Iceland and Urban Center as a quick test (less data to load)
    urbanstatsFixture(`quick-${code}`, urlFromCode(geo, universe, code))
    testFn()(name, testBlock)
}

export const goBack = ClientFunction(() => { window.history.back() })
export const goForward = ClientFunction(() => { window.history.forward() })
export const getScroll = ClientFunction(() => window.scrollY)

export function dragHandle(n: number): Selector {
    return Selector('button[aria-roledescription="sortable"]:not([inert] *)').nth(n)
}

type RequestHandler = (request: Protocol.Network.Request) => 'continue' | 'fail'

const interceptors = new WeakMap<object, (h: RequestHandler) => void>()

// Exists to simplify request interception for tests, since Fetch CDP is carried over between tests
export async function withInterceptedRequests(t: TestController, requestHandler: RequestHandler, testBlock: () => void | Promise<void>): Promise<void> {
    const cdp = await t.getCurrentCDPSession()
    let interceptor = interceptors.get(cdp)
    if (interceptor === undefined) {
        // Interceptor's default state is to continue
        let interceptorRequestHandler: RequestHandler = () => 'continue'
        interceptor = (newRequestHandler) => {
            interceptorRequestHandler = newRequestHandler
        }
        cdp.Fetch.on('requestPaused', async ({ requestId, request }) => {
            switch (interceptorRequestHandler(request)) {
                case 'continue':
                    await cdp.Fetch.continueRequest({ requestId })
                    break
                case 'fail':
                    await cdp.Fetch.failRequest({ requestId, errorReason: 'BlockedByClient' })
                    break
            }
        })
        interceptors.set(cdp, interceptor)
    }
    interceptor(requestHandler)
    await cdp.Fetch.enable({})
    try {
        await testBlock()
    }
    finally {
        interceptor(() => 'continue')
        await cdp.Fetch.disable()
    }
}

export async function wheel(t: TestController, selector: string, deltaY: number, offset: { x: number, y: number }): Promise<void> {
    return ClientFunction(() => {
        const element = document.querySelector(`${selector} .maplibregl-canvas-container`)!
        const elementRect = element.getBoundingClientRect()
        const eventLocation = {
            clientX: ((elementRect.left + elementRect.right) / 2) + offset.x,
            clientY: ((elementRect.bottom + elementRect.top) / 2) + offset.y,
        }
        // Magic constant simulates a scroll wheel so our events are processed properly
        element.dispatchEvent(new WheelEvent('wheel', { deltaY: deltaY * 4.000244140625, ...eventLocation }))
    }, { dependencies: { selector, deltaY, offset } })()
}

const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf-8')

// color-contrast only has to pass in colorblind mode, so it runs separately with that mode switched on
const runAxe = ClientFunction((contrast: boolean) => {
    if (!('axe' in window)) {
        (0, eval)(axeSource)
    }
    // Importing the real Settings type makes TestCafe's compiler type-check much of src/ under its own options, which fails
    const settings = (window as unknown as { testSettings: { get: (key: 'colorblind_mode') => boolean, setSetting: (key: 'colorblind_mode', value: boolean, save: boolean) => void } }).testSettings
    const colorblindMode = settings.get('colorblind_mode')
    if (contrast) {
        settings.setSetting('colorblind_mode', true, false)
    }
    const nextFrame = (): Promise<void> => new Promise((resolve) => {
        requestAnimationFrame(() => { requestAnimationFrame(() => { resolve() }) })
    })
    // color-contrast and screenshots read the colours mid-fade otherwise. Spinners never finish, so skip infinite ones.
    const settle = (): Promise<unknown> => nextFrame().then(() => {
        const finiteAnimations = document.getAnimations().filter(animation => animation.effect?.getComputedTiming().endTime !== Infinity)
        return Promise.all(finiteAnimations.map(animation => animation.finished.catch(() => undefined)))
    })
    const restore = (): Promise<unknown> => {
        if (contrast) {
            settings.setSetting('colorblind_mode', colorblindMode, false)
        }
        return settle()
    }
    return settle()
        .then(() => (window as unknown as { axe: typeof import('axe-core') }).axe.run(contrast
            ? { runOnly: ['color-contrast'], resultTypes: ['violations'] }
            : { rules: { 'color-contrast': { enabled: false } }, resultTypes: ['violations'] }))
        .then(
            results => restore().then(() => results),
            (error: unknown) => restore().then(() => { throw error }),
        )
        .then(results => results.violations.map(violation => ({
            id: violation.id,
            help: violation.help,
            targets: violation.nodes.map(node => node.target.join(' ')),
        })))
}, { dependencies: { axeSource } })

let a11yViolations: { state: string, violations: Awaited<ReturnType<typeof runAxe>> }[] = []
let a11yCheckMs = 0

// Violations fail the test in afterEach, so they don't hide failures later in the test
async function checkA11y(state: string): Promise<void> {
    if (!(await getLocation()).startsWith(target)) {
        return
    }
    const start = Date.now()
    const violations = [...await runAxe(false), ...await runAxe(true)]
    a11yCheckMs += Date.now() - start
    if (violations.length > 0) {
        a11yViolations.push({ state, violations })
    }
}
