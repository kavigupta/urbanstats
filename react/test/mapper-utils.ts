import { ClientFunction, Selector } from 'testcafe'

import { grabDownload, waitForLoading } from './test_utils'

export async function downloadPNG(t: TestController): Promise<void> {
    await waitForLoading()
    const download = Selector('button:not(:disabled)').withExactText('Export as PNG')
    await grabDownload(t, download, '.png')
}

export function checkSelector(label: RegExp): Selector {
    const labelEl = Selector('label:not([inert] *)').withText(label)
    const parent = labelEl.parent()
    const checkbox = parent.find('input[type="checkbox"]')
    return checkbox
}

export async function checkBox(t: TestController, label: RegExp): Promise<void> {
    await t.click(checkSelector(label))
}

export async function toggleCustomScript(t: TestController): Promise<void> {
    await checkBox(t, /^Enable custom script/)
}

export function getCodeFromMainField(): Promise<string> {
    return Selector('#test-editor-body').textContent
}

export function getErrors(): Promise<string[]> {
    return ClientFunction(() =>
        Array.from(document.querySelectorAll('#test-editor-result:not([inert] *)')).map(element => element.textContent!),
    )()
}

export function getInput(original: string | RegExp, nth = 0): Selector {
    return Selector('input:not([inert] *)').withAttribute('value', original).nth(nth)
}

export async function replaceInput(t: TestController, original: string | RegExp, newv: string, nth = 0): Promise<void> {
    const inputSelector = getInput(original, nth)
    await t.click(inputSelector)
    await t.selectText(inputSelector)
    await t.typeText(inputSelector, newv)
    await t.pressKey('enter')
}
