import { expect, Page } from '@playwright/test'

import type { TestWindow } from '../src/utils/TestUtils'

import { editButton } from './edit_mode_test_template'
import { comparisonPage, target, test, urbanstatsFixture, waitForLoading } from './playwright_utils'
import { quizFixture } from './quiz_playwright_utils'

async function idleUsage(page: Page): Promise<{ infiniteAnimations: string[], animationFrames: number, taskMs: number }> {
    const cdpSession = await page.context().newCDPSession(page)
    await cdpSession.send('Performance.enable')
    await waitForLoading(page)
    // CI's software WebGL can still be drawing the basemap 5 seconds after load
    await page.waitForFunction(() => Array.from((window as unknown as TestWindow).testUtils.maps.values()).every(map => map.loaded()))
    await page.waitForTimeout(5000) // Wait for page to load + stabilize

    await page.evaluate(() => {
        const win = window as unknown as { idleAnimationFrames: number }
        win.idleAnimationFrames = 0
        const original = window.requestAnimationFrame.bind(window)
        window.requestAnimationFrame = (callback) => {
            win.idleAnimationFrames++
            return original(callback)
        }
    })
    // Excludes time spent serving this test's own CDP commands
    const taskDuration = async (): Promise<number> => {
        const { metrics } = await cdpSession.send('Performance.getMetrics')
        const metric = (name: string): number => metrics.find(candidate => candidate.name === name)!.value
        return metric('TaskDuration') - metric('DevToolsCommandDuration')
    }
    // Otherwise a one-off major GC of page-load garbage can land in the window
    await cdpSession.send('HeapProfiler.collectGarbage')
    const taskBefore = await taskDuration()
    await page.waitForTimeout(3000)
    const taskAfter = await taskDuration()

    const usage = {
        infiniteAnimations: await page.evaluate(() => document.getAnimations()
            .filter(animation => animation.playState === 'running' && animation.effect?.getTiming().iterations === Infinity)
            .map(animation => (animation as CSSAnimation).animationName)),
        animationFrames: await page.evaluate(() => (window as unknown as { idleAnimationFrames: number }).idleAnimationFrames),
        taskMs: (taskAfter - taskBefore) * 1000,
    }
    console.warn(usage)
    return usage
}

async function expectIdle({ page }: { page: Page }): Promise<void> {
    const usage = await idleUsage(page)
    expect(usage.infiniteAnimations).toStrictEqual([])
    expect(usage.animationFrames).toBeLessThan(10)
    expect(usage.taskMs).toBeLessThan(50)
}

urbanstatsFixture('idle home', `${target}/`, {}, () => {
    test('home is idle', expectIdle)
})

urbanstatsFixture('idle article', `${target}/article.html?longname=California%2C+USA`, {}, () => {
    test('article is idle', expectIdle)

    test('article edit mode is idle', async ({ page }) => {
        await page.locator(editButton).click()
        await expectIdle({ page })
    })
})

urbanstatsFixture('idle comparison', comparisonPage(['Sunset CCD [CCD], San Francisco County, California, USA', 'South San Francisco CCD [CCD], San Mateo County, California, USA']), {}, () => {
    test('comparison is idle', expectIdle)
})

urbanstatsFixture('idle statistic', `${target}/statistic.html?statname=Population&article_type=County&start=1&amount=20&universe=California%2C+USA`, {}, () => {
    test('statistic is idle', expectIdle)
})

urbanstatsFixture('idle statistic edit mode', `${target}/statistic.html?uss=${encodeURIComponent('customNode(""); condition (true); table(columns=[column(values=density_pw_1km)])')}&article_type=County&start=1&amount=5&universe=California%2C+USA&edit=true`, {}, () => {
    test('statistic edit mode is idle', expectIdle)
})

urbanstatsFixture('idle mapper', `${target}/mapper.html`, {}, () => {
    test('mapper is idle', expectIdle)
})

urbanstatsFixture('idle mapper view mode', `${target}/mapper.html?view=true`, {}, () => {
    test('mapper view mode is idle', expectIdle)
})

urbanstatsFixture('idle syau', `${target}/syau.html#typ=County&universe=California%2C+USA`, {}, () => {
    test('syau is idle', expectIdle)
})

urbanstatsFixture('idle uss documentation', `${target}/uss-documentation.html`, {}, () => {
    test('uss documentation is idle', expectIdle)
})

urbanstatsFixture('idle editor', `${target}/editor.html`, {}, () => {
    test('editor is idle', expectIdle)
})

quizFixture('idle quiz', `${target}/quiz.html#date=90`, {}, () => {
    test('quiz is idle', expectIdle)
})

quizFixture('idle infinite quiz', `${target}/quiz.html#mode=infinite&seed=hi&v=1`, {}, () => {
    test('infinite quiz is idle', expectIdle)
})
