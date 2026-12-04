import { ClientFunction, Selector } from 'testcafe'

import { nthEditor, typeInEditor } from './editor_test_utils'
import { checkBox, checkSelector, getCodeFromMainField, getErrors, getInput, replaceInput, toggleCustomScript } from './mapper-utils'
import { checkTextboxesDirect, mapper, screencap } from './test_utils'

const base = 'cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)'

// Errors render as #test-editor-result, so the count inside a subtree says where one was routed
const errorsWithin = ClientFunction((id: string) => document.getElementById(id)?.querySelectorAll('#test-editor-result').length)

function addConditionButton(nth = 0): Selector {
    return Selector('button').withAttribute('data-test-id', 'test-add-condition-button').nth(nth)
}

mapper(() => test)('build a comparison', { code: base }, async (t) => {
    await toggleCustomScript(t)
    await checkTextboxesDirect(t, ['Filter?'])
    // Checking the box gives a comparison to start from, rather than an empty code box
    await t.expect(getInput('Comparison').exists).ok()
    await t.expect(getInput('PW Density (r=1km)').exists).ok()
    await t.expect(getErrors()).eql([])

    await replaceInput(t, 'PW Density (r=1km)', 'Population')
    await replaceInput(t, '>', '≤')
    await replaceInput(t, '0', '1000000')
    await t.expect(getErrors()).eql([])
    await screencap(t, { removeEntireMap: true })

    await toggleCustomScript(t)
    await t.expect(getCodeFromMainField()).contains('condition (population <= 1000000)')
})

const optionIsVisible = ClientFunction((inputValue: string, optionIndex: number) => {
    const input = document.querySelector(`input[value="${inputValue}"]`)!
    const menu = Array.from(input.parentElement!.children).find(child => getComputedStyle(child).overflowY === 'auto')!
    const menuRect = menu.getBoundingClientRect()
    const optionRect = menu.children[optionIndex].getBoundingClientRect()
    return optionRect.top >= menuRect.top && optionRect.bottom <= menuRect.bottom
})

mapper(() => test)('arrow keys scroll the highlighted option into view', { code: base }, async (t) => {
    await toggleCustomScript(t)
    await checkTextboxesDirect(t, ['Filter?'])
    await t.click(getInput('PW Density (r=1km)'))
    const optionIndex = 20
    await t.expect(optionIsVisible('PW Density (r=1km)', optionIndex)).notOk()
    for (let i = 0; i < optionIndex; i++) {
        await t.pressKey('down')
    }
    await t.expect(optionIsVisible('PW Density (r=1km)', optionIndex)).ok()
})

mapper(() => test)('a comparison against another statistic', { code: base }, async (t) => {
    await toggleCustomScript(t)
    await checkTextboxesDirect(t, ['Filter?'])
    await replaceInput(t, 'PW Density (r=1km)', 'Population')
    await replaceInput(t, 'Constant', 'PW Density (r=1km)')
    await t.expect(getErrors()).eql([])
    await toggleCustomScript(t)
    await t.expect(getCodeFromMainField()).contains('condition (population > density_pw_1km)')
})

mapper(() => test)('filter on a name', { code: base }, async (t) => {
    await toggleCustomScript(t)
    await checkTextboxesDirect(t, ['Filter?'])
    // A string predicate compares names, so the operands restart as the geography names and a search box
    await replaceInput(t, '>', 'starts with')
    await t.expect(getInput('Name').exists).ok()
    const needle = Selector('textarea').withAttribute('placeholder', 'Enter string')
    await t.click(needle)
    await t.typeText(needle, 'Rey')
    await t.expect(getErrors()).eql([])
    await screencap(t, { removeEntireMap: true })

    await toggleCustomScript(t)
    await t.expect(getCodeFromMainField()).contains('condition (startsWith(geoName, "Rey"))')
})

// The needle's box shares a row with the operand and the operator, so the three have to line up
mapper(() => test)('a saved name filter lines up with the rest of its row', {
    code: `customNode("");\ncondition (startsWith(geoName, "A"))\n${base}`,
    geo: 'Subnational Region',
    universe: 'USA',
}, async (t) => {
    await t.expect(getInput('starts with').exists).ok()
    await t.expect(getErrors()).eql([])
    await screencap(t, { removeEntireMap: true })
})

mapper(() => test)('a name filter written as code comes up graphically', {
    code: `customNode("");\ncondition (customNode("fuzzyMatch(geoName, \\"reykyavik\\")"))\n${base}`,
}, async (t) => {
    await t.expect(getInput('fuzzy match').exists).ok()
    await t.expect(getInput('Name').exists).ok()
    await t.expect(getErrors()).eql([])

    // Switching back to comparing numbers starts the comparison over rather than keeping a name where a number goes
    await replaceInput(t, 'fuzzy match', '≥')
    await t.expect(getInput('PW Density (r=1km)').exists).ok()
    await t.expect(getErrors()).eql([])
})

mapper(() => test)('group conditions and nest them', { code: base }, async (t) => {
    await toggleCustomScript(t)
    await checkTextboxesDirect(t, ['Filter?'])
    await replaceInput(t, 'Comparison', 'All of')
    await t.expect(getErrors()).eql([])

    // Grouping keeps the comparison that was already there and offers a second
    await replaceInput(t, '0', '10')
    await replaceInput(t, '0', '100')
    await toggleCustomScript(t)
    await t.expect(getCodeFromMainField()).contains('condition (density_pw_1km > 10 & density_pw_1km > 100)')
    await toggleCustomScript(t)

    // A third condition, made into an "any of" group of its own
    await t.click(addConditionButton())
    await replaceInput(t, 'Comparison', 'Any of', 2)
    await t.expect(getErrors()).eql([])
    await screencap(t, { removeEntireMap: true })
    await toggleCustomScript(t)
    await t.expect(getCodeFromMainField()).contains(
        'condition (density_pw_1km > 10 & density_pw_1km > 100 & (density_pw_1km > 0 | density_pw_1km > 0))',
    )
})

mapper(() => test)('removing the second of two conditions ungroups', { code: base }, async (t) => {
    await toggleCustomScript(t)
    await checkTextboxesDirect(t, ['Filter?'])
    await replaceInput(t, 'Comparison', 'All of')
    await replaceInput(t, '0', '10')
    await t.click(Selector('button').withAttribute('title', 'Remove condition').nth(1))
    await t.expect(getErrors()).eql([])
    await toggleCustomScript(t)
    await t.expect(getCodeFromMainField()).contains('condition (density_pw_1km > 10)')
})

mapper(() => test)('a condition written as code comes up graphically', {
    code: `customNode("");\ncondition (customNode("population > 1000 & density_pw_1km > 5"))\n${base}`,
}, async (t) => {
    // Already structured, so it opens in auto UX. Not a code box: the saved condition is read back into the grammar
    await t.expect(getInput('All of').exists).ok()
    await t.expect(getInput('Population').exists).ok()
    await t.expect(getInput('1000').exists).ok()
    await t.expect(getErrors()).eql([])
})

mapper(() => test)('leaving custom reads the code as a condition', { code: base }, async (t) => {
    await toggleCustomScript(t)
    await checkTextboxesDirect(t, ['Filter?'])
    await replaceInput(t, 'Comparison', 'Custom Expression')
    await typeInEditor(t, 0, 'population > 50 & density_pw_1km < 8000', true)
    await t.expect(getErrors()).eql([])

    await replaceInput(t, 'Custom Expression', 'All of')
    await t.expect(getInput('Population').exists).ok()
    await t.expect(getInput('50').exists).ok()
    await t.expect(getInput('8000').exists).ok()
    await toggleCustomScript(t)
    await t.expect(getCodeFromMainField()).contains('condition (population > 50 & density_pw_1km < 8000)')
})

mapper(() => test)('an expression outside the grammar stays a code box', { code: base }, async (t) => {
    await toggleCustomScript(t)
    await checkTextboxesDirect(t, ['Filter?'])
    await replaceInput(t, 'Comparison', 'Custom Expression')
    await typeInEditor(t, 0, '!(population < 1000)', true)
    await replaceInput(t, 'Custom Expression', 'All of')
    // The code becomes the first operand rather than being thrown away
    await t.expect(nthEditor(0).textContent).eql('!(population < 1000)\n')
    await t.expect(getErrors()).eql([])
})

mapper(() => test)('unchecking the filter clears it', { code: base }, async (t) => {
    await toggleCustomScript(t)
    await checkTextboxesDirect(t, ['Filter?'])
    await replaceInput(t, '0', '10')
    await checkTextboxesDirect(t, ['Filter?'])
    await t.expect(getInput('Comparison').exists).notOk()
    await toggleCustomScript(t)
    await t.expect(getCodeFromMainField()).notContains('condition')
})

mapper(() => test)('a parse error in one side of a comparison is reported there', { code: base }, async (t) => {
    await toggleCustomScript(t)
    await checkTextboxesDirect(t, ['Filter?'])
    await replaceInput(t, 'PW Density (r=1km)', 'Custom Expression')
    await typeInEditor(t, 0, 'density_pw_1km +', true)

    await t.expect(getErrors()).eql(['Unexpected end of input at 1:16'])
    // Against the operand that has the problem, and only there
    await t.expect(errorsWithin('auto-ux-editor-rc_pos_0')).eql(1)
    await t.expect(errorsWithin('condition-editor-rc')).eql(1)
})

mapper(() => test)('an error in one condition of a group is reported there', { code: base }, async (t) => {
    await toggleCustomScript(t)
    await checkTextboxesDirect(t, ['Filter?'])
    await replaceInput(t, 'Comparison', 'All of')
    await replaceInput(t, 'PW Density (r=1km)', 'Custom Expression', 1)
    await typeInEditor(t, 0, 'density_pw_1km +', true)

    await t.expect(errorsWithin('condition-editor-rc_el_1')).eql(1)
    await t.expect(errorsWithin('condition-editor-rc_el_0')).eql(0)
})

mapper(() => test)('a value given only where a condition holds edits as the value and the condition', { code: 'pMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, relativeArea=if (population > 100000) { population })' }, async (t) => {
    await toggleCustomScript(t)
    await t.expect(checkSelector(/^Only Some\?/).checked).ok()
    // the value, and the comparison's left side
    await t.expect(getInput('Population', 1).exists).ok()
    await t.expect(getErrors()).eql([])

    // unticking drops the condition entirely, rather than leaving `if (true)` behind
    await checkBox(t, /^Only Some\?/)
    await t.expect(checkSelector(/^Only Some\?/).exists).notOk()
    await toggleCustomScript(t)
    await t.expect(getCodeFromMainField()).contains('relativeArea=population')
    await t.expect(getCodeFromMainField()).notContains('if (')
})

mapper(() => test)('switching custom code holding a value given only where a condition holds to a variable', { code: 'pMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, relativeArea=population)' }, async (t) => {
    await toggleCustomScript(t)
    await replaceInput(t, 'Population', 'Custom Expression')
    await typeInEditor(t, 0, 'if (population > 100000) { population }', true)
    await replaceInput(t, 'Custom Expression', 'Population')
    await t.expect(getErrors()).eql([])
    await toggleCustomScript(t)
    await t.expect(getCodeFromMainField()).contains('relativeArea=population')
})
