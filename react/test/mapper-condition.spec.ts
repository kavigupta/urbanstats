import { gzipSync } from 'zlib'

import { expect, Locator, Page } from '@playwright/test'

import { expectCode, screencap, target, test, typeInEditor, urbanstatsFixture, waitForLoading } from './playwright_utils'

const base = 'cMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis)'

function mapperTest(
    testFn: typeof test.only,
    name: string,
    { code, geo = 'Urban Center', universe = 'Iceland' }: { code: string, geo?: string, universe?: string },
    body: (page: Page) => Promise<void>,
): void {
    const settings = JSON.stringify({ geographies: [{ universe, geographyKind: geo }], script: { uss: code } })
    const url = `${target}/mapper.html?settings=${encodeURIComponent(gzipSync(settings).toString('base64'))}`
    urbanstatsFixture(`quick-${code}`, url, { beforeEach: waitForLoading }, () => {
        testFn(name, ({ page }) => body(page))
    })
}

function checkSelector(page: Page, label: RegExp): Locator {
    return page.locator('label:not([inert] *)', { hasText: label }).locator('..').locator('input[type="checkbox"]')
}

async function toggleCustomScript(page: Page): Promise<void> {
    await checkSelector(page, /^Enable custom script/).click()
}

async function checkTextboxesDirect(page: Page, names: string[]): Promise<void> {
    for (const name of names) {
        const label = page.locator('label', { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) })
        const checkbox = page.locator('div.checkbox-setting:not([inert] *)').filter({ has: label }).first().locator('input')
        const wasChecked = await checkbox.isChecked()
        await checkbox.click()
        await expect(checkbox).toBeChecked({ checked: !wasChecked })
    }
}

function getInput(page: Page, original: string, nth = 0): Locator {
    return page.locator(`input:not([inert] *)[value=${JSON.stringify(original)}]`).nth(nth)
}

async function replaceInput(page: Page, original: string, newValue: string, nth = 0): Promise<void> {
    await getInput(page, original, nth).fill(newValue)
    await page.keyboard.press('Enter')
}

async function expectErrors(page: Page, errors: string[]): Promise<void> {
    await expect(page.locator('#test-editor-result:not([inert] *)')).toHaveText(errors)
}

function mainCode(page: Page): Locator {
    return page.locator('#test-editor-body')
}

// Errors render as #test-editor-result, so the count inside a subtree says where one was routed
async function expectErrorsWithin(page: Page, id: string, count: number): Promise<void> {
    await expect(page.locator(`#${id}`)).toBeAttached()
    await expect(page.locator(`#${id} #test-editor-result`)).toHaveCount(count)
}

function addConditionButton(page: Page, nth = 0): Locator {
    return page.locator('button[data-test-id=test-add-condition-button]').nth(nth)
}

mapperTest(test, 'build a comparison', { code: base }, async (page) => {
    await toggleCustomScript(page)
    await checkTextboxesDirect(page, ['Filter?'])
    // Checking the box gives a comparison to start from, rather than an empty code box
    await expect(getInput(page, 'Comparison')).toBeVisible()
    await expect(getInput(page, 'PW Density (r=1km)')).toBeVisible()
    await expectErrors(page, [])

    await replaceInput(page, 'PW Density (r=1km)', 'Population')
    await replaceInput(page, '>', '≤')
    await replaceInput(page, '0', '1000000')
    await expectErrors(page, [])
    await screencap(page, test.info(), { removeEntireMap: true })

    await toggleCustomScript(page)
    await expect(mainCode(page)).toContainText('condition (population <= 1000000)')
})

mapperTest(test, 'arrow keys scroll the highlighted option into view', { code: base }, async (page) => {
    await toggleCustomScript(page)
    await checkTextboxesDirect(page, ['Filter?'])
    await getInput(page, 'PW Density (r=1km)').click()
    const optionIndex = 20
    const optionIsVisible = (): Promise<boolean> => page.evaluate(({ inputValue, index }) => {
        const input = document.querySelector(`input[value="${inputValue}"]`)!
        const menu = Array.from(input.parentElement!.children).find(child => getComputedStyle(child).overflowY === 'auto')!
        const menuRect = menu.getBoundingClientRect()
        const optionRect = menu.children[index].getBoundingClientRect()
        return optionRect.top >= menuRect.top && optionRect.bottom <= menuRect.bottom
    }, { inputValue: 'PW Density (r=1km)', index: optionIndex })
    await expect.poll(optionIsVisible).toBe(false)
    for (let i = 0; i < optionIndex; i++) {
        await page.keyboard.press('ArrowDown')
    }
    await expect.poll(optionIsVisible).toBe(true)
})

mapperTest(test, 'a comparison against another statistic', { code: base }, async (page) => {
    await toggleCustomScript(page)
    await checkTextboxesDirect(page, ['Filter?'])
    await replaceInput(page, 'PW Density (r=1km)', 'Population')
    await replaceInput(page, 'Constant', 'PW Density (r=1km)')
    await expectErrors(page, [])
    await toggleCustomScript(page)
    await expect(mainCode(page)).toContainText('condition (population > density_pw_1km)')
})

mapperTest(test, 'filter on a name', { code: base }, async (page) => {
    await toggleCustomScript(page)
    await checkTextboxesDirect(page, ['Filter?'])
    // A string predicate compares names, so the operands restart as the geography names and a search box
    await replaceInput(page, '>', 'starts with')
    await expect(getInput(page, 'Name')).toBeVisible()
    await page.locator('textarea[placeholder="Enter string"]').fill('Rey')
    await expectErrors(page, [])
    await screencap(page, test.info(), { removeEntireMap: true })

    await toggleCustomScript(page)
    await expect(mainCode(page)).toContainText('condition (startsWith(geoName, "Rey"))')
})

// The needle's box shares a row with the operand and the operator, so the three have to line up
mapperTest(test, 'a saved name filter lines up with the rest of its row', {
    code: `customNode("");\ncondition (startsWith(geoName, "A"))\n${base}`,
    geo: 'Subnational Region',
    universe: 'USA',
}, async (page) => {
    await expect(getInput(page, 'starts with')).toBeVisible()
    await expectErrors(page, [])
    await screencap(page, test.info(), { removeEntireMap: true })
})

mapperTest(test, 'a name filter written as code comes up graphically', {
    code: `customNode("");\ncondition (customNode("fuzzyMatch(geoName, \\"reykyavik\\")"))\n${base}`,
}, async (page) => {
    await expect(getInput(page, 'fuzzy match')).toBeVisible()
    await expect(getInput(page, 'Name')).toBeVisible()
    await expectErrors(page, [])

    // Switching back to comparing numbers starts the comparison over rather than keeping a name where a number goes
    await replaceInput(page, 'fuzzy match', '≥')
    await expect(getInput(page, 'PW Density (r=1km)')).toBeVisible()
    await expectErrors(page, [])
})

mapperTest(test, 'group conditions and nest them', { code: base }, async (page) => {
    await toggleCustomScript(page)
    await checkTextboxesDirect(page, ['Filter?'])
    await replaceInput(page, 'Comparison', 'All of')
    await expectErrors(page, [])

    // Grouping keeps the comparison that was already there and offers a second
    await replaceInput(page, '0', '10')
    await replaceInput(page, '0', '100')
    await toggleCustomScript(page)
    await expect(mainCode(page)).toContainText('condition (density_pw_1km > 10 & density_pw_1km > 100)')
    await toggleCustomScript(page)

    // A third condition, made into an "any of" group of its own
    await addConditionButton(page).click()
    await replaceInput(page, 'Comparison', 'Any of', 2)
    await expectErrors(page, [])
    await screencap(page, test.info(), { removeEntireMap: true })
    await toggleCustomScript(page)
    await expect(mainCode(page)).toContainText(
        'condition (density_pw_1km > 10 & density_pw_1km > 100 & (density_pw_1km > 0 | density_pw_1km > 0))',
    )
})

mapperTest(test, 'removing the second of two conditions ungroups', { code: base }, async (page) => {
    await toggleCustomScript(page)
    await checkTextboxesDirect(page, ['Filter?'])
    await replaceInput(page, 'Comparison', 'All of')
    await replaceInput(page, '0', '10')
    await page.locator('button[title="Remove condition"]').nth(1).click()
    await expectErrors(page, [])
    await toggleCustomScript(page)
    await expect(mainCode(page)).toContainText('condition (density_pw_1km > 10)')
})

mapperTest(test, 'a condition written as code comes up graphically', {
    code: `customNode("");\ncondition (customNode("population > 1000 & density_pw_1km > 5"))\n${base}`,
}, async (page) => {
    // Already structured, so it opens in auto UX. Not a code box: the saved condition is read back into the grammar
    await expect(getInput(page, 'All of')).toBeVisible()
    await expect(getInput(page, 'Population')).toBeVisible()
    await expect(getInput(page, '1000')).toBeVisible()
    await expectErrors(page, [])
})

mapperTest(test, 'leaving custom reads the code as a condition', { code: base }, async (page) => {
    await toggleCustomScript(page)
    await checkTextboxesDirect(page, ['Filter?'])
    await replaceInput(page, 'Comparison', 'Custom Expression')
    await typeInEditor(page, 0, 'population > 50 & density_pw_1km < 8000', { clear: true })
    await expectErrors(page, [])

    await replaceInput(page, 'Custom Expression', 'All of')
    await expect(getInput(page, 'Population')).toBeVisible()
    await expect(getInput(page, '50')).toBeVisible()
    await expect(getInput(page, '8000')).toBeVisible()
    await toggleCustomScript(page)
    await expect(mainCode(page)).toContainText('condition (population > 50 & density_pw_1km < 8000)')
})

mapperTest(test, 'an expression outside the grammar stays a code box', { code: base }, async (page) => {
    await toggleCustomScript(page)
    await checkTextboxesDirect(page, ['Filter?'])
    await replaceInput(page, 'Comparison', 'Custom Expression')
    await typeInEditor(page, 0, '!(population < 1000)', { clear: true })
    await replaceInput(page, 'Custom Expression', 'All of')
    // The code becomes the first operand rather than being thrown away
    await expectCode(page, '!(population < 1000)\n')
    await expectErrors(page, [])
})

mapperTest(test, 'unchecking the filter clears it', { code: base }, async (page) => {
    await toggleCustomScript(page)
    await checkTextboxesDirect(page, ['Filter?'])
    await replaceInput(page, '0', '10')
    await checkTextboxesDirect(page, ['Filter?'])
    await expect(getInput(page, 'Comparison')).toHaveCount(0)
    await toggleCustomScript(page)
    await expect(mainCode(page)).toContainText(base)
    await expect(mainCode(page)).not.toContainText('condition')
})

mapperTest(test, 'a parse error in one side of a comparison is reported there', { code: base }, async (page) => {
    await toggleCustomScript(page)
    await checkTextboxesDirect(page, ['Filter?'])
    await replaceInput(page, 'PW Density (r=1km)', 'Custom Expression')
    await typeInEditor(page, 0, 'density_pw_1km +', { clear: true })

    await expectErrors(page, ['Unexpected end of input at 1:16'])
    // Against the operand that has the problem, and only there
    await expectErrorsWithin(page, 'auto-ux-editor-rc_pos_0', 1)
    await expectErrorsWithin(page, 'condition-editor-rc', 1)
})

mapperTest(test, 'an error in one condition of a group is reported there', { code: base }, async (page) => {
    await toggleCustomScript(page)
    await checkTextboxesDirect(page, ['Filter?'])
    await replaceInput(page, 'Comparison', 'All of')
    await replaceInput(page, 'PW Density (r=1km)', 'Custom Expression', 1)
    await typeInEditor(page, 0, 'density_pw_1km +', { clear: true })

    await expectErrorsWithin(page, 'condition-editor-rc_el_1', 1)
    await expectErrorsWithin(page, 'condition-editor-rc_el_0', 0)
})

mapperTest(test, 'a value given only where a condition holds edits as the value and the condition', { code: 'pMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, relativeArea=if (population > 100000) { population })' }, async (page) => {
    await toggleCustomScript(page)
    await expect(checkSelector(page, /^Only Some\?/)).toBeChecked()
    // the value, and the comparison's left side
    await expect(getInput(page, 'Population', 1)).toBeVisible()
    await expectErrors(page, [])

    // unticking drops the condition entirely, rather than leaving `if (true)` behind
    await checkSelector(page, /^Only Some\?/).click()
    await expect(checkSelector(page, /^Only Some\?/)).toHaveCount(0)
    await toggleCustomScript(page)
    await expect(mainCode(page)).toContainText('relativeArea=population')
    await expect(mainCode(page)).not.toContainText('if (')
})

mapperTest(test, 'switching custom code holding a value given only where a condition holds to a variable', { code: 'pMap(data=density_pw_1km, scale=linearScale(), ramp=rampUridis, relativeArea=population)' }, async (page) => {
    await toggleCustomScript(page)
    await replaceInput(page, 'Population', 'Custom Expression')
    await typeInEditor(page, 0, 'if (population > 100000) { population }', { clear: true })
    await replaceInput(page, 'Custom Expression', 'Population')
    await expectErrors(page, [])
    await toggleCustomScript(page)
    await expect(mainCode(page)).toContainText('relativeArea=population')
})
