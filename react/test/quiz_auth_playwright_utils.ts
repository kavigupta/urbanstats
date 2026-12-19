import path from 'path'

import { BrowserContext, expect, Locator, Page } from '@playwright/test'
import chalkTemplate from 'chalk-template'
import { TOTP } from 'totp-generator'
import { z } from 'zod'

import type { TestWindow } from '../src/utils/TestUtils'

import { snapshotsFolder, target, test, waitForLoading } from './playwright_utils'
import { quizFixture } from './quiz_playwright_utils'
import { getTOTPWait, setTOTPWait } from './scripts/util'

export const email = 'urban.stats.test@pavonine.co'

export const signOutLink = (page: Page): Locator => page.locator('a', { hasText: /^Sign Out$/ })

export const signInLink = (page: Page): Locator => page.locator('a[data-test="googleSignIn"]')

const signInButton = (page: Page): Locator => page.locator('button', { hasText: /^Sign In$/ })

// Google's pages repeat these elements, and TestCafe's selectors took the first
const chooseEmail = (page: Page): Locator => page.locator(`[data-identifier="${email}"]`).first()

const continueButton = (page: Page): Locator => page.locator('button', { hasText: /^Continue$/ }).first()

const totpInput = (page: Page): Locator => page.locator('input[type=tel]').first()

const nextButton = (page: Page): Locator => page.locator('button', { hasText: /^Next$/ }).first()

const emailInput = (page: Page): Locator => page.locator('input[type=text][aria-label*=email i]:not([aria-hidden="true"])').first()

const passwordInput = (page: Page): Locator => page.locator('input[type=password]').first()

const signedInHeading = (page: Page): Locator => page.locator('h1', { hasText: /^Signed In!$/ })

let totalTOTPWait = 0

// A flaky block containing a TOTP wait would otherwise spend its whole budget sleeping, and never get a second attempt
async function flaky<T>(page: Page, doThing: () => Promise<T>): Promise<T> {
    const start = Date.now()
    const startTOTPWait = totalTOTPWait
    while (true) {
        try {
            return await doThing()
        }
        catch (error) {
            console.error(chalkTemplate`{red flaky failed with error}`, error)
            await page.screenshot({
                path: path.join(snapshotsFolder(test.info()), `${test.info().title}.flaky.error.png`),
                fullPage: true,
            })
            if (Date.now() - (totalTOTPWait - startTOTPWait) > start + 30 * 1000) {
                console.error(chalkTemplate`{red flaky timed out}`)
                throw error
            }
        }
    }
}

// Google's interstitials look much alike in the error screenshot; the URL is what tells them apart.
async function expectOrWarn(page: Page, locator: Locator, what: string, timeout?: number): Promise<void> {
    try {
        await expect(locator).toBeAttached({ timeout })
    }
    catch (error) {
        console.warn(`${what}, at ${page.url()}`)
        console.warn(`showing: ${await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 300))}`)
        const entries = await page.evaluate(() => (window as unknown as TestWindow).testUtils.debugLog()).catch(() => undefined)
        console.warn(entries === undefined
            ? 'quizAuth debug log: unavailable from this page'
            : `quizAuth debug log:\n${entries.filter(entry => entry.categories === 'quizAuth').map(entry => `${entry.tab} ${entry.text}`).join('\n')}`)
        throw error
    }
}

// A slot is a 30-second TOTP step nobody else has been given. See ../totp-worker.
async function popTOTP(page: Page): Promise<string> {
    const response = await fetch('https://dev-totp.urbanstats.org/totp-slot')
    const body = await response.text()
    let useAfter: number
    try {
        useAfter = z.object({ useAfter: z.number() }).parse(JSON.parse(body)).useAfter
    }
    catch {
        throw new Error(`TOTP endpoint failed: ${response.status} ${response.statusText}: ${body}`)
    }
    const wait = useAfter - Date.now()
    if (wait > 0) {
        console.warn(`TOTP waiting ${wait} ms...`)
        const testName = path.basename(test.info().titlePath[0], '.spec.ts')
        await setTOTPWait(testName, await getTOTPWait(testName) + wait)
        totalTOTPWait += wait
        test.info().setTimeout(test.info().timeout + wait)
        await page.waitForTimeout(wait)
    }
    console.warn(`Using TOTP for ${useAfter}`)
    const { otp } = await TOTP.generate(z.string().parse(process.env.URBAN_STATS_TEST_TOTP))
    return otp
}

async function fillTOTP(page: Page): Promise<void> {
    await expect(totpInput(page)).toBeAttached()
    await totpInput(page).fill(await popTOTP(page))
    await nextButton(page).click()
    try {
        await expect(totpInput(page)).toHaveCount(0)
        console.warn('TOTP Success')
    }
    catch (error) {
        console.warn(`TOTP Failure!`)
        throw error
    }
}

// Playwright's contexts start with no cookies, so Google's are kept between tests
let googleCookies: Awaited<ReturnType<BrowserContext['cookies']>> | undefined
async function googleSignIn(page: Page): Promise<void> {
    if (googleCookies !== undefined) {
        await page.context().addCookies(googleCookies)
    }
    await flaky(page, async () => {
        await page.goto('https://accounts.google.com')
    })
    await flaky(page, async () => {
        while (true) {
            await page.waitForTimeout(1000) // Wait for animation
            if (await chooseEmail(page).count() > 0) {
                await chooseEmail(page).click()
            }
            else if (await emailInput(page).count() > 0) {
                await emailInput(page).fill(email)
                await nextButton(page).click()
            }
            else if (await passwordInput(page).count() > 0) {
                await passwordInput(page).fill(z.string().parse(process.env.URBAN_STATS_TEST_PASSWORD))
                await nextButton(page).click()
            }
            else if (await totpInput(page).count() > 0) {
                await fillTOTP(page)
            }
            else {
                await expectOrWarn(page, page.locator('h1', { hasText: /^Urban Stats$/ }).first(), 'Google sign in reached an unhandled page')
                break
            }
        }
    })

    googleCookies = (await page.context().cookies()).filter(cookie => cookie.domain.includes('google'))
}

export async function corruptTokens(page: Page): Promise<void> {
    await page.evaluate((testEmail) => {
        const { persistentId } = JSON.parse(localStorage.getItem('quizAuthenticationState')!) as { persistentId: string }
        localStorage.setItem('quizAuthenticationState', JSON.stringify({
            state: 'signedIn',
            email: testEmail,
            persistentId,
            token: {
                accessToken: 'abc',
                refreshToken: '123',
                expiresAt: 0,
            },
        }))
    }, email)
    await page.reload()
    await expect(page.locator('h1', { hasText: /^You were signed out$/ })).toBeAttached()
}

async function signInPopup(page: Page): Promise<Page> {
    const opener = await signInLink(page).count() > 0 ? signInLink(page).first() : signInButton(page)
    const [popup] = await Promise.all([page.waitForEvent('popup'), opener.click()])
    await popup.waitForTimeout(1000) // wait for loading
    await chooseEmail(popup).click()
    await flaky(popup, async () => {
        if (await totpInput(popup).count() > 0) {
            await fillTOTP(popup)
        }
        await expect(continueButton(popup)).toBeAttached()
    })
    const outcome = popup.locator('h1', { hasText: /^(Signed In!|Sign In Failed)$/ })
    const checkBox = popup.locator('input[type=checkbox]:not([disabled])').first()
    // Each consent page renders after the last one's button is gone, so an empty page is polled rather than taken as the end
    const deadline = Date.now() + 30_000
    while (await outcome.count() === 0 && Date.now() < deadline) {
        try {
            if (await checkBox.count() > 0) {
                await checkBox.check({ timeout: 5000 })
            }
            if (await continueButton(popup).count() > 0) {
                await continueButton(popup).click({ timeout: 5000 })
            }
        }
        catch {
            // Google's page navigated away mid-action
        }
        await popup.waitForTimeout(500)
    }
    // Waiting on the outcome first, since waitForLoading needs the callback page to have replaced Google's.
    // Google Drive has taken 5s to answer during sign in, well past the default assertion timeout.
    await expectOrWarn(popup, outcome, 'Sign in popup ended on neither Signed In! nor Sign In Failed', 30000)
    await waitForLoading(popup)
    return popup
}

export async function urbanStatsGoogleSignIn(page: Page): Promise<void> {
    let popup: Page
    // Google occasionally fails the token exchange, which spends the authorization code, so the whole flow has to start over
    for (let attemptsLeft = 3; ; attemptsLeft--) {
        popup = await signInPopup(page)
        if (attemptsLeft === 1 || await signedInHeading(popup).count() > 0) {
            break
        }
        console.warn(`Sign in failed: ${await popup.locator('code').innerText()}. Retrying...`)
        await popup.close()
        await page.goto(`${target}/quiz.html`)
        await waitForLoading(page)
    }
    await expect(signedInHeading(popup)).toBeAttached()
    const closed = popup.waitForEvent('close')
    try {
        await popup.locator('button', { hasText: /^Close Window$/ }).click()
    }
    catch (error) {
        // The popup can close before the click action reports back
        if (!popup.isClosed()) {
            throw error
        }
    }
    await closed
    await page.goto(`${target}/quiz.html`)
    await waitForLoading(page)
    await waitForSync(page)
}

export function quizAuthFixture(name: string, url: string, newLocalStorage: Record<string, string>, body: () => void): void {
    quizFixture(name, url, newLocalStorage, () => {
        test.beforeEach(async ({ page }) => {
            await googleSignIn(page)
            await page.goto(url)
            await waitForLoading(page)
        })
        body()
    })
}

export async function waitForSync(page: Page): Promise<void> {
    // A sync starts 1s after a change, so testSyncing can still be false until then
    await page.waitForTimeout(1500)
    while (await page.evaluate(() => (window as unknown as TestWindow).testUtils.testSyncing)) {
        await page.waitForTimeout(1000)
    }
}
