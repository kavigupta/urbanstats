import { ClientFunction, Selector } from 'testcafe'

function checkSelector(label: RegExp): Selector {
    const labelEl = Selector('label:not([inert] *)').withText(label)
    const parent = labelEl.parent()
    const checkbox = parent.find('input[type="checkbox"]')
    return checkbox
}

async function checkBox(t: TestController, label: RegExp): Promise<void> {
    await t.click(checkSelector(label))
}

export async function toggleCustomScript(t: TestController): Promise<void> {
    await checkBox(t, /^Enable custom script/)
}

export function getErrors(): Promise<string[]> {
    return ClientFunction(() =>
        Array.from(document.querySelectorAll('#test-editor-result:not([inert] *)')).map(element => element.textContent!),
    )()
}
