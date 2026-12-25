import { expect, Page } from '@playwright/test'

import { TestWindow } from '../src/utils/TestUtils'

import { target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'

function getTestingId(page: Page): Promise<string | undefined> {
    return page.evaluate(() => (window as unknown as TestWindow).testUtils.testIterationId)
}

let testingId: string | undefined

urbanstatsFixture('test_utils', target, { beforeEach: waitForLoading }, () => {
    test('we are in testing mode', async ({ page }) => {
        expect(await page.evaluate(() => (window as unknown as TestWindow).testUtils.isTesting)).toBe(true)
    })

    test('there is a testing id', async ({ page }) => {
        testingId = await getTestingId(page)
        expect(testingId).toBeTruthy()
    })

    test('it changes every test', async ({ page }) => {
        expect(await getTestingId(page)).not.toEqual(testingId)
    })
})
