import { Selector } from 'testcafe'

import { getLocation, screencap, target, urbanstatsFixture, waitForLoading } from './test_utils'

urbanstatsFixture('article map attribution', `${target}/article.html?longname=Boston+Urban+Center%2C+USA`)

test('map attribution links to the type\'s credit page', async (t) => {
    const link = Selector('a').withExactText('What is an Urban Center?')
    await t.expect(link.getAttribute('href')).eql(`${target}/data-credit.html?tile=urban-center`)
    await t.expect(link.getAttribute('target')).eql('_blank')
    await t.click(link)
    await waitForLoading()
    await t.expect(getLocation()).eql(`${target}/data-credit.html?tile=urban-center`)
    await t.expect(Selector('.centered_text').withExactText('Urban Center').exists).ok()
    await screencap(t)
})

urbanstatsFixture('legacy shapefile anchor', `${target}/data-credit.html#shapefile_Urban%20Center`)

test('a legacy shapefile anchor loads the main credit page', async (t) => {
    await t.expect(Selector('h2').withExactText('Region Boundaries').exists).ok()
})

urbanstatsFixture('shared credit', `${target}/data-credit.html?tile=city`)

test('a type that shares its credits embeds the tile for all of them', async (t) => {
    await t.expect(Selector('.centered_text').withExactText('City').exists).ok()
    const group = Selector('h2').withExactText('US Census Cartographic Boundaries').parent('section')
    await t.click(group.find('a').withExactText('see more...'))
    await t.expect(getLocation()).eql(`${target}/data-credit.html?tile=us-census-cartographic-boundaries`)
    await t.expect(Selector('h2').withExactText('CCD').exists).ok()
})

test('the side nav lists the siblings of each tile on the path', async (t) => {
    const creditNav = Selector('nav').withAttribute('aria-label', 'Data credits')
    await t.expect(creditNav.find('[aria-current="page"]').withExactText('City').exists).ok()
    await t.expect(creditNav.find('a').withExactText('County').exists).ok()
    await t.expect(creditNav.find('a').withExactText('US Census Cartographic Boundaries').exists).ok()
    await t.expect(creditNav.find('a').withExactText('USDA Economic Research Service').exists).ok()
    await screencap(t)
})

urbanstatsFixture('credit tiles', `${target}/data-credit.html`)

test('the main credit page embeds the region boundaries tile', async (t) => {
    const regionBoundaries = Selector('h2').withExactText('Region Boundaries').parent('section')
    await t.expect(regionBoundaries.find('a').withExactText('see more...').getAttribute('href')).eql('/data-credit.html?tile=region-boundaries')
    await t.expect(regionBoundaries.find('a').withExactText('Urban Center').exists).notOk()
})

urbanstatsFixture('credit tile page', `${target}/data-credit.html?tile=urban-center`)

test('credit tile pages link back through the side nav', async (t) => {
    await t.click(Selector('nav a').withExactText('Region Boundaries'))
    await t.expect(getLocation()).eql(`${target}/data-credit.html?tile=region-boundaries`)
    await screencap(t)
    await t.click(Selector('nav a').withExactText('All credits'))
    await t.expect(getLocation()).eql(`${target}/data-credit.html`)
})
