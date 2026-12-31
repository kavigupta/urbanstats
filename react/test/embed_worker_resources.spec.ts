import { expect } from '@playwright/test'

import { measuredPort, ogRenderCost, ogWorkerBundleCost, runOgWorkerForTest } from './og_worker_test_utils'
import { test } from './test_utils'

const article = '/article.html?longname=San Marino city, California, USA'
// Two regions close enough to share a map, which is what makes this the expensive comparison.
const comparison = '/comparison.html?longnames=["San Marino city, California, USA","Pasadena city, California, USA"]'
const table = 'customNode(""); condition (population > 100000); table(columns=[column(values=density_pw_1km), column(values=population), column(values=area, name="Area")])'
const statistic = `/statistic.html?uss=${encodeURIComponent(table)}&article_type=City&start=1&amount=20&order=descending&universe=USA`
// The map the mapper opens on: the USA's states, over its five insets.
const map = '/mapper.html'

/*
 * Render costs are invisible on the page, so they fail a test here rather than show up on a bill. Bounds
 * are loose since CI and laptops disagree; the logs show smaller drift. Its own Worker keeps others out.
 */
test.beforeAll(async () => {
    await runOgWorkerForTest(measuredPort)
})

/** The two numbers Cloudflare checks before the Worker is allowed to run at all. */
test('embed-worker-startup-cost', async () => {
    // Whatever else the machine is running only adds time, so take the cheapest of several.
    const costs = []
    for (let i = 0; i < 5; i++) {
        costs.push(await ogWorkerBundleCost())
    }
    const { gzipKiB } = costs[0]
    const startups = costs.map(cost => cost.startupCpuMs)
    const startupCpuMs = Math.min(...startups)
    console.warn(`Embed Worker bundle: ${gzipKiB} KiB gzip, ${startupCpuMs} ms startup CPU (cheapest of ${startups.join(', ')})`)
    // Currently ~1720. Dropping the panel stubs would add ~900. Cloudflare's ceiling is 3 MiB on free.
    expect(gzipKiB).toBeLessThan(2_000)
    // Currently 25-55 in CI. Importing render.ts eagerly would make it over 350. Cloudflare allows
    // 1000, but every cold start pays this.
    expect(startupCpuMs).toBeLessThan(100)
})

test('embed-worker-article-render-cost', async () => {
    const { cpuMs, subrequests, originBytes } = await ogRenderCost(article)
    console.warn(`Embed Worker article render: ${cpuMs} ms CPU, ${subrequests} subrequests, ${originBytes} bytes from the site`)
    // Currently ~230, and the whole of what a render is billed for once the response is cached.
    expect(cpuMs).toBeLessThan(1_000)
    // Currently 8, out of the 50 a free-plan request is allowed.
    expect(subrequests).toBeLessThan(20)
    expect(originBytes).toBeLessThan(800_000)
})

// A map card draws a whole geography rather than one shape, so it is the expensive end of a render.
test('embed-worker-map-render-cost', async () => {
    const { cpuMs, subrequests, originBytes } = await ogRenderCost(map)
    console.warn(`Embed Worker map render: ${cpuMs} ms CPU, ${subrequests} subrequests, ${originBytes} bytes from the site`)
    // Currently ~620, closer to three times an article's.
    expect(cpuMs).toBeLessThan(2_000)
    // Currently 25, out of the 50 a free-plan request is allowed.
    expect(subrequests).toBeLessThan(35)
    // Currently ~13 MB, against an article's 0.7: shapes and tiles for the whole country.
    expect(originBytes).toBeLessThan(20_000_000)
})

// Both regions' shapes on one map, which is the comparison layout that draws a map at all.
test('embed-worker-comparison-render-cost', async () => {
    const { cpuMs, subrequests, originBytes } = await ogRenderCost(comparison)
    console.warn(`Embed Worker comparison render: ${cpuMs} ms CPU, ${subrequests} subrequests, ${originBytes} bytes from the site`)
    // Currently ~380: an article's, plus a second shape and the tiles the two of them span.
    expect(cpuMs).toBeLessThan(1_500)
    // Currently 14, out of the 50 a free-plan request is allowed.
    expect(subrequests).toBeLessThan(25)
    // Currently ~0.8 MB, which two regions' shapes and their tiles come to.
    expect(originBytes).toBeLessThan(2_000_000)
})

test('embed-worker-statistic-render-cost', async () => {
    const { cpuMs, subrequests, originBytes } = await ogRenderCost(statistic)
    console.warn(`Embed Worker statistic render: ${cpuMs} ms CPU, ${subrequests} subrequests, ${originBytes} bytes from the site`)
    // Currently ~400, most of it the interpreter's rather than the card's.
    expect(cpuMs).toBeLessThan(2_000)
    // Currently 16, out of the 50 a free-plan request is allowed.
    expect(subrequests).toBeLessThan(30)
    // Currently ~2 MB: every city's value for each of the columns, to rank 20 of them.
    expect(originBytes).toBeLessThan(5_000_000)
})
