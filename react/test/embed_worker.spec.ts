import { gzipSync } from 'zlib'

import { expect, TestInfo } from '@playwright/test'

import { overlappingInsetsCode } from './mapper_playwright_utils'
import { noTiles, ogPort, runOgWorkerForTest, runTileServerForTest, snapshotTiles } from './og_worker_test_utils'
import { saveImage, target, test, waitForLoading } from './playwright_utils'

const article = '/article.html?longname=San Marino city, California, USA'
const comparison = '/comparison.html?longnames=["San Marino city, California, USA","Chicago city, Illinois, USA"]'
// Two regions close enough to share a map, which the two above are not.
const nearbyComparison = '/comparison.html?longnames=["San Marino city, California, USA","Pasadena city, California, USA"]'
// More regions than the table gives a column to, and more than it keeps the map for.
const manyRegions = '/comparison.html?longnames=["San Marino city, California, USA","Pasadena city, California, USA","Alhambra city, California, USA","Burbank city, California, USA","Glendale city, California, USA","Monterey Park city, California, USA"]'
const statistic = '/statistic.html?statname=Population&article_type=City&start=1&amount=20&order=descending&universe=USA'
// A table of several columns, whose own header row the single-column one above has no need of.
const multiColumnStatistic = `/statistic.html?uss=${encodeURIComponent('customNode(""); condition (true); table(columns=[column(values=density_pw_1km), column(values=population), column(values=area, name="Area")])')}&article_type=City&start=1&amount=20&order=descending&universe=USA`
// A table filtered by a condition, which the card states after the geographies it ranks.
const filteredStatistic = `/statistic.html?uss=${encodeURIComponent('customNode(""); condition (population > 100000); table(columns=[column(values=density_pw_1km), column(values=population), column(values=area, name="Area")])')}&article_type=City&start=1&amount=20&order=descending&universe=USA`
// The same as one column, whose title drops the condition its subtitle then states.
const filteredSingleColumnStatistic = `/statistic.html?uss=${encodeURIComponent('customNode(""); condition (population > 100000); table(columns=[column(values=density_pw_1km)])')}&article_type=City&start=1&amount=20&order=descending&universe=USA`
// A name too long for one line of the names column, which takes two rather than shrinking the
// whole column's text to fit it.
const longNamedStatistic = filteredStatistic.replaceAll('order=descending', 'order=ascending')
// Sorted by a column past the few the card fits, which takes the last slot since the rows show its rank.
const lateSortedStatistic = `/statistic.html?uss=${encodeURIComponent('customNode(""); condition (true); table(columns=[column(values=density_pw_1km), column(values=population), column(values=area, name="Area"), column(values=elevation)])')}&article_type=City&start=1&amount=20&order=descending&universe=USA&sort_column=3`
// A link that carries several statistic categories, which the article shows more of than fit.
const manyStats = `${article}&s=29ZqGgHgeNSXMA9`
// Statistic categories one of whose names is too long for a line of the table.
const wrappingStats = 's=4p35PVcBRRMpKmQoVviY4dY'
// A name too long for one line of the title, which shrinks to fit rather than wrapping and
// pushing the table off the card.
const longNamedArticle = `/article.html?longname=Taipei-Taoyuan Metropolitan Cluster, China&${wrappingStats}`
// The same rows under a title with no shrinking left to do, where the wrapped one costs the table
// its last row rather than running off the card.
const droppedRow = `${article}&${wrappingStats}`
// A shape crossing the antimeridian, stored as 178.3E to 180.4E rather than wrapping to -179.7.
const antimeridian = '/article.html?longname=Northern, Fiji'
// The default map, which is over the USA's five insets. Guam's is narrower than one tile of the
// zoom it draws at, so the ocean under it arrives as a polygon with no corner inside the inset.
const insetMap = '/mapper.html'
const workerOrigin = `http://localhost:${ogPort}`

function usaMap(geographyKind: string, uss: string): string {
    return `/mapper.html?settings=${encodeURIComponent(gzipSync(JSON.stringify({
        geographyKind,
        universe: 'USA',
        script: { uss },
    })).toString('base64'))}`
}

/** Rows from two universes, which the card names in place of the one universe and its flag. */
const multiGeographyStatistic = `/statistic.html?uss=${encodeURIComponent('customNode(""); condition (true); table(columns=[column(values=density_pw_1km), column(values=population)])')}&geographies=${encodeURIComponent(JSON.stringify([{ universe: 'USA', geographyKind: 'Subnational Region' }, { universe: 'Canada', geographyKind: 'Subnational Region' }]))}&start=1&amount=20&order=descending`

/** Two universes too far apart to share a main map, so the card lays out two side by side. */
const multiGeographyMap = `/mapper.html?settings=${encodeURIComponent(gzipSync(JSON.stringify({
    geographies: [{ universe: 'USA', geographyKind: 'Subnational Region' }, { universe: 'France', geographyKind: 'Subnational Region' }],
    script: { uss: 'cMap(data=population, scale=linearScale(), ramp=rampUridis)' },
})).toString('base64'))}`

/** A script stating its own label, rather than the default map, whose label has to be derived. */
const labelledMap = usaMap('County', 'cMap(data=density_pw_1km, label="How dense is it")')
const scriptLabelledMap = usaMap('County', 'cMap(data=density_pw_1km, label="log_{10}(Density)^{2}")')
// A circle per geography rather than a filled shape, sized by population so the radii differ.
const pointMap = usaMap('Urban Center', 'pMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, relativeArea=population)')
// Counties, dense enough that markers actually merge.
const clusterMap = usaMap('County', 'clusterMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)')
const overlappingInsetsMap = usaMap('County', overlappingInsetsCode)
// The default map with only the largest states, none of them outside the contiguous US, so the
// card keeps the main map and drops every inset.
const contiguousMap = usaMap('Subnational Region', 'customNode("");\ncondition (population > 5000000)\ncMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)')

/** Fetched directly, since the preview panel may have followed its frame elsewhere by then. */
async function cardPng(page: string, tiles?: string): Promise<Buffer> {
    const url = new URL(`/og${page}`, workerOrigin)
    if (tiles !== undefined) {
        url.searchParams.set('__tiles', tiles)
    }
    // The card's day of cache-control outlives the site build it was drawn from.
    url.searchParams.set('__preview', Date.now().toString())
    const response = await fetch(url)
    return Buffer.from(await response.arrayBuffer())
}

/** Unlike other screenshots, keeps the basemap, drawn from a pinned tile snapshot. */
async function snapshotCard(testInfo: TestInfo, page: string): Promise<void> {
    saveImage(testInfo, await cardPng(page, snapshotTiles))
}

test.beforeAll(async () => {
    await runTileServerForTest()
    await runOgWorkerForTest()
})

// Nothing here goes through the dev panel, which is embed_preview's; the browser is barely used.
test.beforeEach(async ({ page }) => {
    await page.goto(`${target}/index.html`)
    await waitForLoading(page)
})

test('embed-worker-article-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, article)
})

test('embed-worker-card-cut-off', async ({ page }, testInfo) => {
    // The rows the card is drawn from are the article's own, so this is the premise of the shot.
    await page.goto(`${target}${manyStats}`)
    await waitForLoading(page)
    await expect(page.locator('[data-test-id=statistic-link]').nth(6)).toBeAttached()
    await snapshotCard(testInfo, manyStats)
})

test('embed-worker-long-named-article-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, longNamedArticle)
})

test('embed-worker-dropped-row-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, droppedRow)
})

// Unwrapped longitudes are what keep the fit tight here: rewrapping them into [-180, 180] would
// spread the ring across the whole world and collapse the shape to nothing.
test('embed-worker-antimeridian-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, antimeridian)
})

// The regions' shapes on one map, each in the colour the comparison table gives its column.
test('embed-worker-comparison-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, nearbyComparison)
})

/*
 * The same card with the map gone: regions this far apart fail the fill the comparison page
 * partitions on, so a map fitted around them would show neither of them.
 */
test('embed-worker-far-apart-comparison-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, comparison)
})

// Satori measures no text, so the columns and the rows that fit are worked out by hand.
test('embed-worker-many-region-comparison-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, manyRegions)
})

// The rows the page's first screenful holds, run through the interpreter the way the page runs it.
test('embed-worker-statistic-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, statistic)
})

test('embed-worker-multi-column-statistic-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, multiColumnStatistic)
})

test('embed-worker-filtered-statistic-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, filteredStatistic)
})

test('embed-worker-filtered-single-column-statistic-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, filteredSingleColumnStatistic)
})

test('embed-worker-long-named-statistic-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, longNamedStatistic)
})

test('embed-worker-late-sorted-statistic-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, lateSortedStatistic)
})

test('embed-worker-multi-geography-statistic-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, multiGeographyStatistic)
})

test('embed-worker-multi-geography-map-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, multiGeographyMap)
})

test('embed-worker-inset-map-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, insetMap)
})

test('embed-worker-overlapping-insets-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, overlappingInsetsMap)
})

test('embed-worker-empty-insets-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, contiguousMap)
})

test('embed-worker-point-map-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, pointMap)
})

// The card's clustering is maplibre's configuration rewritten by hand, so this is what notices it
// drifting from what the page groups.
test('embed-worker-cluster-map-card', async ({}, testInfo) => {
    await snapshotCard(testInfo, clusterMap)
})

/** The shots above are drawn from a snapshot, so this is what notices openfreemap moving. */
test('embed-worker-live-tiles', async () => {
    const live = await cardPng(article)
    // What a render that threw falls back to, which is what unreachable tiles would produce.
    const staticPreview = await fetch(new URL('/link-preview.png', workerOrigin))
    expect(live.equals(Buffer.from(await staticPreview.arrayBuffer()))).toBe(false)
    // Same card with no tiles to draw from, so what differs is the basemap.
    expect(live.equals(await cardPng(article, noTiles))).toBe(false)
})

interface CrawlerTags {
    title?: string
    ogTitle?: string
    ogDescription?: string
    ogImage?: string
}

/** What a crawler reads off a page, once the Worker has rewritten it. */
async function crawlerTags(path: string): Promise<CrawlerTags> {
    const html = await (await fetch(new URL(path, workerOrigin))).text()
    const meta = (property: string): string | undefined =>
        new RegExp(`<meta property="${property}" content="([^"]*)"`).exec(html)?.[1]
    return {
        title: /<title>([^<]*)<\/title>/.exec(html)?.[1],
        ogTitle: meta('og:title'),
        ogDescription: meta('og:description'),
        ogImage: meta('og:image'),
    }
}

test('embed-worker-crawler-tags', async () => {
    expect(await crawlerTags(article)).toStrictEqual({
        title: 'San Marino city',
        ogTitle: 'San Marino city',
        ogDescription: 'Statistics for San Marino city, California, USA on Urban Stats.',
        ogImage: `${workerOrigin}/og/article.html?longname=San%20Marino%20city,%20California,%20USA`,
    })
    expect(await crawlerTags(comparison)).toStrictEqual({
        title: 'San Marino city vs Chicago city',
        ogTitle: 'San Marino city vs Chicago city',
        ogDescription: 'Comparing San Marino city, California, USA, Chicago city, Illinois, USA on Urban Stats.',
        ogImage: `${workerOrigin}/og/comparison.html?longnames=[%22San%20Marino%20city,%20California,%20USA%22,%22Chicago%20city,%20Illinois,%20USA%22]`,
    })
    expect(await crawlerTags(statistic)).toStrictEqual({
        title: 'Population',
        ogTitle: 'Population',
        ogDescription: 'Population rankings on Urban Stats.',
        ogImage: `${workerOrigin}/og${statistic}`,
    })
    // A table naming no statistic, titled from its script rather than 'Urban Stats: Custom Table'.
    expect(await crawlerTags(multiColumnStatistic)).toStrictEqual({
        title: 'PW Density (r=1km), Population, Area',
        ogTitle: 'PW Density (r=1km), Population, Area',
        ogDescription: 'PW Density (r=1km), Population, Area rankings on Urban Stats.',
        ogImage: `${workerOrigin}/og${multiColumnStatistic}`,
    })
    // The default map states no label, so it's derived from the statistic.
    expect(await crawlerTags('/mapper.html')).toStrictEqual({
        title: 'PW Density (r=1km)',
        ogTitle: 'PW Density (r=1km)',
        // 'States', not 'Subnational Regions': the geography's name is the universe's own.
        ogDescription: 'PW Density (r=1km) mapped over States in USA, on Urban Stats.',
        ogImage: `${workerOrigin}/og/mapper.html`,
    })
    expect(await crawlerTags(labelledMap)).toStrictEqual({
        title: 'How dense is it',
        ogTitle: 'How dense is it',
        ogDescription: 'How dense is it mapped over Counties in USA, on Urban Stats.',
        ogImage: `${workerOrigin}/og${labelledMap}`,
    })
    expect(await crawlerTags(scriptLabelledMap)).toStrictEqual({
        title: 'log₁₀(Density)²',
        ogTitle: 'log₁₀(Density)²',
        ogDescription: 'log₁₀(Density)² mapped over Counties in USA, on Urban Stats.',
        ogImage: `${workerOrigin}/og${scriptLabelledMap}`,
    })
    // The quiz has embed tags of its own, which the Worker has nothing to add to.
    expect(await crawlerTags('/quiz.html')).toStrictEqual({
        title: 'Juxtastat',
        ogTitle: 'Juxtastat',
        ogDescription: undefined,
        ogImage: 'https://urbanstats.org/juxtastat-link-preview.png',
    })
    // A page kind the Worker has nothing to say about passes through untouched.
    expect(await crawlerTags('/index.html')).toStrictEqual({
        title: 'Urban Stats',
        ogTitle: 'Urban Stats',
        ogDescription: undefined,
        ogImage: '/link-preview.png',
    })
})

test('embed-worker-image-endpoint', async () => {
    const png = await fetch(new URL(`/og${article}`, workerOrigin))
    expect(png.status).toBe(200)
    expect(png.headers.get('content-type')).toBe('image/png')
    expect(png.headers.get('cache-control')).toBe('public, max-age=86400')

    // A page kind with tags of its own and nothing for the Worker to draw.
    const notDrawn = await fetch(new URL('/og/quiz.html', workerOrigin))
    expect(notDrawn.status).toBe(404)

    const notAPage = await fetch(new URL('/og/nonsense.html', workerOrigin))
    expect(notAPage.status).toBe(400)

    // An article whose data will not load stands in for any failed render.
    const failed = await fetch(new URL('/og/article.html?longname=Nowhere city, Nowhere, USA', workerOrigin))
    expect(failed.status).toBe(200)
    expect(failed.headers.get('content-type')).toBe('image/png')
    const staticPreview = await fetch(new URL('/link-preview.png', workerOrigin))
    expect((await failed.arrayBuffer()).byteLength).toBe((await staticPreview.arrayBuffer()).byteLength)
})
