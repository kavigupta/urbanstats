import { ClientFunction, Selector } from 'testcafe'

import { constantCategories } from '../src/urban-stats-script/documentation-category'

import { nthEditor, selectionNotPoint } from './editor_test_utils'
import { screencap, target, urbanstatsFixture } from './test_utils'

urbanstatsFixture('uss documentation', '/uss-documentation.html')

const describeSelection = ClientFunction(() => {
    const selection = window.getSelection()!
    const describeNode = (node: Node | null): string => `${node?.nodeName} ${JSON.stringify(node?.textContent?.slice(0, 20))}`
    return {
        isCollapsed: selection.isCollapsed,
        anchor: `${describeNode(selection.anchorNode)} @${selection.anchorOffset}`,
        focus: `${describeNode(selection.focusNode)} @${selection.focusOffset}`,
        activeElement: describeNode(document.activeElement),
    }
})

test('undo is scoped by editor', async (t) => {
    // Results rerender the editor and reset its selection, which can race with ctrl+a
    await t.expect(Selector('#test-editor-panel').nth(0).find('#test-editor-result').textContent).eql('22')
    await t.click(nthEditor(0))
    await t.pressKey('ctrl+a')
    try {
        await t.expect(selectionNotPoint()).eql(true)
    }
    catch (error) {
        console.error('Selection after ctrl+a:', await describeSelection())
        throw error
    }
    await t.pressKey('backspace')
    await t.expect(nthEditor(0).textContent).eql('Enter Urban Stats Script\n')
    await t.pressKey('ctrl+z')
    await t.expect(nthEditor(0).textContent).notEql('Enter Urban Stats Script\n')
    await t.pressKey('ctrl+y')
    await t.expect(nthEditor(0).textContent).eql('Enter Urban Stats Script\n')
    await t.click('h1')
    await t.pressKey('ctrl+z')
    await t.expect(nthEditor(0).textContent).eql('Enter Urban Stats Script\n')
    await t.click(nthEditor(1))
    await t.pressKey('ctrl+z')
    await t.expect(nthEditor(0).textContent).eql('Enter Urban Stats Script\n')
    await t.click(nthEditor(0))
    await t.pressKey('ctrl+z')
    await t.expect(nthEditor(0).textContent).notEql('Enter Urban Stats Script\n')
})

test('documentation screenshot collapsed', async (t) => {
    await screencap(t)
})

for (const category of constantCategories) {
    test(`documentation screenshot constants category page (${category})`, async (t) => {
        await t.navigateTo(`${target}/uss-documentation.html?doc=${category}`)
        await screencap(t)
    })
}
