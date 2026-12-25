import { downloadPNG } from './mapper_playwright_utils'
import { urlFromCode } from './mapper_test_shared'
import { screencap, test, urbanstatsFixture, waitForLoading } from './playwright_utils'
import { expectNoErrors } from './uss_editor_playwright_utils'

// Argentina is much taller than it is wide, so it is laid out at 1200 tall rather than 1200 wide.
const argentina = `
pMap(
    data=density_pw_1km,
    scale=logScale(),
    ramp=rampUridis,
    relativeArea=population,
    maxRadius=20,
    basemap=noBasemap()
)
`

urbanstatsFixture('tall map', urlFromCode('Urban Center', 'Argentina', argentina), { beforeEach: waitForLoading }, () => {
    test('tall-map-argentina', async ({ page }, testInfo) => {
        await expectNoErrors(page)
        await screencap(page, testInfo, { removeEntireMap: false })
        await downloadPNG(page, testInfo)
    })
})
