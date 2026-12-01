import { Selector } from 'testcafe'

import { checkTextboxes, screencap, screencapAllModes, target, urbanstatsFixture } from './test_utils'

urbanstatsFixture('color modes article', `${target}/article.html?longname=TN-07+%282023%29%2C+USA`)

test('article election margins', async (t) => {
    await checkTextboxes(t, ['Election'])
    await screencapAllModes(t, screencap)
})

urbanstatsFixture(
    'color modes comparison',
    `${target}/comparison.html?longnames=%5B%22Orleans+CDP%2C+Massachusetts%2C+USA%22%2C%22York+Regional+municipality%2C+Ontario%2C+Canada%22%5D&s=6FK4R8LraoXimmdF9X`,
)

test('comparison highlighted margins', async (t) => {
    await screencapAllModes(t, screencap)
})

urbanstatsFixture('color modes statistic table', `${target}/article.html?longname=Indianapolis+IN+HRR%2C+USA`)

test('statistic table highlighted row', async (t) => {
    await t.click(Selector('a').withText(/^Population$/))
    await screencapAllModes(t, screencap)
})

urbanstatsFixture('color modes histogram', `${target}/article.html?longname=Germany&universe=world`)

test('histogram', async (t) => {
    await t.resizeWindow(400, 800)
    await t.click(Selector('.expand-toggle'))
    await screencapAllModes(t, screencap)
})

urbanstatsFixture('color modes syau', `${target}/syau.html#typ=City&universe=California%2C+USA`)

test('syau named places', async (t) => {
    const syauInput = Selector('input[id="syau-input"]')
    for (const city of ['los angeles', 'san diego']) {
        await t.typeText(syauInput, city)
        // a recognised place is added to the list and the input clears
        await t.expect(syauInput.value).eql('')
    }
    await screencapAllModes(t, screencap)
})

urbanstatsFixture('color modes mapper', `${target}/mapper.html`)

test('mapper', async (t) => {
    await screencapAllModes(t, async (_, options) => { await screencap(t, { ...options, removeEntireMap: false }) })
})
