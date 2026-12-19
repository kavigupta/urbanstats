import { expect, Locator, Page, Route } from '@playwright/test'

import { clickMapFeature, saveSnapshot, screencap, target, test, urbanstatsFixture, waitForLoading, waitForSelectedSearchResult } from './playwright_utils'

const loaded = { beforeEach: waitForLoading }

function link(page: Page, text: string): Locator {
    return page.getByRole('link', { name: text, exact: true })
}

async function expectScroll(page: Page, expected: number): Promise<void> {
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(expected)
}

async function scrollTo(page: Page, top: number): Promise<void> {
    // A navigation sets the scroll position as it finishes, which would overwrite this one
    await waitForLoading(page)
    await page.evaluate((y) => { window.scrollTo(0, y) }, top)
    await expectScroll(page, top)
}

urbanstatsFixture('navigation test', `${target}/`, loaded, () => {
    test('two randoms mobile', async ({ page }) => {
        /**
         * Sidebar should close when going to two articles
         */
        await page.setViewportSize({ width: 400, height: 800 })
        for (let i = 0; i < 2; i++) {
            await page.locator('.hamburgermenu').click()
            await link(page, 'Weighted by Population').click()
            await waitForLoading(page)
            await expect(link(page, 'Weighted by Population')).toHaveCount(0)
        }
    })

    test('maintain and restore scroll position back-forward', async ({ page }, testInfo) => {
        const articleHeader = (name: RegExp): Locator => page.locator('.headertext', { hasText: name })
        const statisticHeader = page.locator('.subheadertext', { hasText: /^Population \[National Census\]$/ })

        await page.goto(`${target}/article.html?longname=Texas%2C+USA`)
        await waitForLoading(page)
        await expect(articleHeader(/Texas/)).toBeVisible()
        await scrollTo(page, 200)
        await link(page, 'Population').click()
        await screencap(page, testInfo)
        await expect(statisticHeader).toBeVisible()
        await expectScroll(page, 0) // Resets scroll on different page type
        await scrollTo(page, 100)
        await page.locator('a', { hasText: /New York/ }).first().click()
        await expect(articleHeader(/New York/)).toBeVisible()
        await scrollTo(page, 400)
        // The map's features can load after the page does
        await expect(async () => { await clickMapFeature(page, /Connecticut/) }).toPass({ timeout: 30_000 })
        await expect(articleHeader(/Connecticut/)).toBeVisible()
        await expectScroll(page, 400) // Does not reset scroll on map navigation
        await scrollTo(page, 500)
        await page.goBack()
        await expect(articleHeader(/New York/)).toBeVisible()
        await expectScroll(page, 400)
        await page.goBack()
        await expect(statisticHeader).toBeVisible()
        await expectScroll(page, 100)
        await page.goForward()
        await expect(articleHeader(/New York/)).toBeVisible()
        await expectScroll(page, 400)
        await page.goBack()
        await expect(statisticHeader).toBeVisible()
        await expectScroll(page, 100)
        await page.goBack()
        await expect(articleHeader(/Texas/)).toBeVisible()
        await expectScroll(page, 200)
        await page.goForward()
        await expect(statisticHeader).toBeVisible()
        await expectScroll(page, 100)
    })

    test('control click new tab', async ({ page, context }) => {
        const newTab = context.waitForEvent('page')
        await link(page, 'Data Credit').first().click({ modifiers: ['ControlOrMeta'] })
        await newTab
        await expect(page).toHaveURL(`${target}/`)
    })

    test('retro link', async ({ page }) => {
        await expect(page.locator('a[href="/quiz.html#mode=retro"]').first()).toBeAttached()
    })

    test('navigates to hash', async ({ page }, testInfo) => {
        await page.goto(`${target}/data-credit.html#explanation_population`)
        await waitForLoading(page)
        await expect(page).toHaveURL(`${target}/data-credit.html#explanation_population`)
        await screencap(page, testInfo, { fullPage: false })
    })

    test('navigates to hash 2', async ({ page }, testInfo) => {
        // One at the bottom of the page to really that the scroll position holds up as things load
        await page.goto(`${target}/data-credit.html#explanation_gpw`)
        await waitForLoading(page)
        await expect(page).toHaveURL(`${target}/data-credit.html#explanation_gpw`)
        await screencap(page, testInfo, { fullPage: false })
    })
})

urbanstatsFixture('stats page', `${target}/statistic.html?statname=Population&article_type=Judicial+District&start=1&amount=20&universe=USA`, loaded, () => {
    test('data credit hash from stats page', async ({ page }, testInfo) => {
        // The link has target=_blank, which TestCafe opened in the same tab
        const newTab = page.waitForEvent('popup')
        await link(page, 'What is Population [National Census]?').click()
        const dataCredit = await newTab
        await expect(dataCredit).toHaveURL(`${target}/data-credit.html#explanation_population`)
        await dataCredit.waitForLoadState()
        await screencap(dataCredit, testInfo, { fullPage: false })
    })
})

urbanstatsFixture('article page', `${target}/article.html?longname=MN-08+in+Washington+County%2C+USA&s=CPiCUKKL5WuCCLpM24V`, loaded, () => {
    test('going to related resets scroll', async ({ page }) => {
        const related = link(page, 'WI-07 (2023)')
        await related.scrollIntoViewIfNeeded()
        expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
        await related.click()
        await expectScroll(page, 0)
    })

    test('using pointers preserves the scroll position of the pointer', async ({ page }) => {
        const lastPointer = page.locator('button[data-test-id="1"]').last()
        // Scrolls to the pointer, so that the click doesn't
        await lastPointer.hover()
        const viewportTop = (): Promise<number> => lastPointer.evaluate(element => element.getBoundingClientRect().top)
        const viewportTopBefore = await viewportTop()
        await lastPointer.click()
        await waitForLoading(page)
        await expect.poll(viewportTop).toBe(viewportTopBefore)
    })
})

/** Holds requests matching `filter` until `release`. Like any `page.route`, this also turns off the HTTP cache. */
async function delayRequests(page: Page, filter: (url: URL) => boolean): Promise<{ count: () => number, release: () => Promise<void> }> {
    const delayed: Route[] = []
    let released = false
    await page.route(filter, async (route) => {
        if (released) {
            await route.continue()
        }
        else {
            delayed.push(route)
        }
    })
    return {
        count: () => delayed.length,
        release: async () => {
            released = true
            await Promise.all(delayed.map(route => route.continue()))
        },
    }
}

const isData = (url: URL): boolean => url.pathname.startsWith('/data')

async function searchKalamazoo(page: Page): Promise<void> {
    await page.getByPlaceholder('Search Urban Stats').fill('Kalamazoo city')
    await waitForSelectedSearchResult(page)
}

urbanstatsFixture('loading tests', `${target}/`, loaded, () => {
    // Prevents flashes when navigating to a hash below MathJax on the data credit page (MathJax loads from CloudFlare)
    // Also prevents test flakiness on the data credit page
    test('data credit page height should be the same before and after cloudflare load', async ({ page }, testInfo) => {
        const bodyHeight = (): Promise<number> => page.evaluate(() => document.body.getBoundingClientRect().height)
        // The delimiters of a formula MathJax hasn't replaced yet
        const unrenderedFormula = /\\[[(]/

        const cloudflare = await delayRequests(page, url => url.hostname === 'cdnjs.cloudflare.com')
        // The load event can wait for MathJax
        await page.goto(`${target}/data-credit.html#explanation_population`, { waitUntil: 'commit' })
        await expect(page.locator('#explanation_population')).toBeVisible({ timeout: 30_000 })
        await expect.poll(cloudflare.count).toBeGreaterThan(0)
        await screencap(page, testInfo)
        await expect(page.locator('body')).toContainText(unrenderedFormula)
        const heightBefore = await bodyHeight()
        await cloudflare.release()
        await expect(page.locator('body')).not.toContainText(unrenderedFormula, { timeout: 30_000 })
        await screencap(page, testInfo)
        expect(await bodyHeight()).toBe(heightBefore)
    })

    test('initial load', async ({ page }, testInfo) => {
        const data = await delayRequests(page, isData)
        await page.goto(`${target}/article.html?longname=Avon+Central+School+District%2C+New+York%2C+USA`)
        await expect(page.locator('[data-test-id=initialLoad]')).toBeVisible()
        await screencap(page, testInfo, { fullPage: false, wait: false })
        await data.release()
        await waitForLoading(page)
        await expect(page.locator('[data-test-id=initialLoad]')).toHaveCount(0)
    })

    test('quick load', async ({ page }, testInfo) => {
        await page.evaluate(() => {
            (window as { testQuickNavigationDuration?: number }).testQuickNavigationDuration = 10000
        })
        await searchKalamazoo(page)
        const data = await delayRequests(page, isData)
        await page.keyboard.press('Enter')
        await expect(page.locator('[data-test-id=quickLoad]')).toBeVisible()
        await screencap(page, testInfo, { fullPage: false, wait: false })
        // there are no longer symlinks in separate files, so it's just one request
        await expect.poll(data.count).toBe(1)
        await data.release()
        await waitForLoading(page)
        await expect(page.locator('[data-test-id=quickLoad]')).toHaveCount(0)
    })

    test('long load', async ({ page }, testInfo) => {
        await searchKalamazoo(page)
        const data = await delayRequests(page, isData)
        await page.keyboard.press('Enter')
        await expect(page.locator('[data-test-id=subsequentLongLoad]')).toBeVisible()
        await screencap(page, testInfo, { fullPage: false, wait: false })
        await data.release()
        await waitForLoading(page)
        await expect(page.locator('[data-test-id=subsequentLongLoad]')).toHaveCount(0)
    })

    test('invalid url', async ({ page }, testInfo) => {
        await page.goto(`${target}/article.html`)
        await waitForLoading(page)
        await expect(page.locator('li', { hasText: /^Parameter longname is Required$/ })).toBeVisible()
        await screencap(page, testInfo, { wait: false })
    })

    test('loading error', async ({ page }, testInfo) => {
        await page.goto(`${target}/article.html?longname=Kalamazoo+city%2C+Michigan%2C+US`) // Should be USA
        await waitForLoading(page)
        await expect(page.locator('h1', { hasText: /^Error Loading Page$/ })).toBeVisible()
        await screencap(page, testInfo, { wait: false })
    })

    test('before main bundle loads', async ({ page }, testInfo) => {
        const bundle = await delayRequests(page, url => url.pathname === '/scripts/index.js')
        // The load event waits for the bundle
        await page.goto(target, { waitUntil: 'commit' })
        await expect(page.locator('#loading')).toBeAttached()
        await page.evaluate(() => {
            document.querySelectorAll<HTMLElement>('[style*=animation]').forEach((element) => { element.style.animation = 'none' })
        })
        // Not `screencap`, since `page.screenshot` waits for `document.fonts.ready`, which waits for the bundle
        const cdp = await page.context().newCDPSession(page)
        const { data } = await cdp.send('Page.captureScreenshot')
        saveSnapshot(testInfo, `${testInfo.title}-1.png`, Buffer.from(data, 'base64'))
        await bundle.release()
        await expect(page.locator('#loading')).toHaveCount(0, { timeout: 30_000 })
    })
})
