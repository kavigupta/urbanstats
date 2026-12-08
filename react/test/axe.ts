import fs from 'fs'
import { createRequire } from 'module'
import path from 'path'

// Imported by both TestCafe and Playwright tests, so this can't import either framework

// TestCafe compiles this to CommonJS and Playwright to ESM, so neither `require` nor `import.meta` works in both
export const axeSource = fs.readFileSync(createRequire(path.resolve('package.json')).resolve('axe-core/axe.min.js'), 'utf-8')

export interface AxeViolation { id: string, help: string, targets: string[] }

// The real Settings type makes TestCafe's compiler type-check much of src/ under its own options, which fails
interface TestSettings {
    get: (key: 'colorblind_mode') => boolean
    setSetting: (key: 'colorblind_mode', value: boolean, save: boolean) => void
}

/**
 * Serialized and run in the browser, so it can't refer to anything outside itself.
 *
 * color-contrast only has to pass in colorblind mode, so every rule runs with that mode switched on.
 */
export function runAxeInPage({ axeSource: source }: { axeSource: string }): Promise<AxeViolation[]> {
    if (!('axe' in window)) {
        (0, eval)(source)
    }
    const axe = (window as unknown as { axe: typeof import('axe-core') }).axe
    axe.configure({ rules: [{ id: 'color-contrast', selector: '[data-axe-contrast]' }] })
    const settings = (window as unknown as { testSettings: TestSettings | undefined }).testSettings
    // The main bundle creates the settings and removes the loading page, which looks the same in colorblind mode
    if ((settings === undefined) !== (document.getElementById('loading') !== null)) {
        throw new Error('testSettings should be missing on the loading page and nowhere else')
    }
    const colorblindMode = settings?.get('colorblind_mode')
    // Otherwise React can still be rerendering a big page in the new mode when axe runs or the screenshot is taken
    const setColorblindMode = (value: boolean): void => {
        (window as unknown as { testFlushSync: (update: () => void) => void }).testFlushSync(() => { settings?.setSetting('colorblind_mode', value, false) })
    }
    // Rerendering in the other mode can reset these
    const scrollPositions = Array.from(document.querySelectorAll('*'))
        .filter(element => element.scrollTop !== 0 || element.scrollLeft !== 0)
        .map(element => ({ element, top: element.scrollTop, left: element.scrollLeft }))
    if (colorblindMode !== undefined) {
        setColorblindMode(true)
    }
    const nextFrame = (): Promise<void> => new Promise((resolve) => {
        requestAnimationFrame(() => { requestAnimationFrame(() => { resolve() }) })
    })
    // color-contrast and screenshots read the colours mid-fade otherwise. Spinners never finish, so skip infinite ones.
    const settle = (): Promise<void> => nextFrame().then(() => {
        document.getAnimations()
            .filter(animation => animation.effect?.getComputedTiming().endTime !== Infinity)
            .forEach((animation) => { animation.finish() })
    })
    // color-contrast is slow, and big tables repeat a few styles thousands of times, so it checks a few elements of each.
    // More than one, because axe can't judge text that something else overlaps.
    const markContrastExamples = (): void => {
        const styleIds = new Map<string, number>()
        const elementStyleIds = new Map<Element | null, number>()
        const exampleCounts = new Map<string, number>()
        document.querySelectorAll('*').forEach((element) => {
            const style = getComputedStyle(element)
            const key = [
                // Backgrounds and opacity come from ancestors, which querySelectorAll returns first
                elementStyleIds.get(element.parentElement),
                style.color, style.backgroundColor, style.backgroundImage, style.opacity, style.fontSize, style.fontWeight, style.textShadow,
                // axe skips hidden and disabled elements, so they can't stand for the others
                style.display, style.visibility, element.matches(':disabled, [aria-disabled=true], [inert]'),
            ].join('|')
            const styleId = styleIds.get(key) ?? styleIds.size
            styleIds.set(key, styleId)
            elementStyleIds.set(element, styleId)

            const text = Array.from(element.childNodes).filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join('').trim()
            if (text === '' && !element.matches('input, select, textarea')) {
                return
            }
            // axe doesn't judge single characters
            const exampleKey = `${styleId}|${text.length === 1}`
            const exampleCount = exampleCounts.get(exampleKey) ?? 0
            if (exampleCount < 3) {
                element.setAttribute('data-axe-contrast', '')
                exampleCounts.set(exampleKey, exampleCount + 1)
            }
        })
    }
    const restore = (): Promise<unknown> => {
        document.querySelectorAll('[data-axe-contrast]').forEach((element) => { element.removeAttribute('data-axe-contrast') })
        if (colorblindMode !== undefined) {
            setColorblindMode(colorblindMode)
        }
        return settle().then(() => {
            scrollPositions.forEach(({ element, top, left }) => { element.scrollTo({ top, left, behavior: 'instant' }) })
            return nextFrame()
        })
    }
    return settle()
        .then(() => {
            markContrastExamples()
            return axe.run({ resultTypes: ['violations'], elementRef: true })
        })
        // Filtered before switching the mode back, which can replace elements too
        .then(results => results.violations.map(violation => ({
            id: violation.id,
            help: violation.help,
            // Elements a rerender removed while axe was running have no meaningful colours or target
            targets: violation.nodes.filter(node => node.element?.isConnected !== false).map(node => node.target.join(' ').replace(/\[data-axe-contrast=""\]/g, '')),
        })).filter(violation => violation.targets.length > 0))
        .then(
            violations => restore().then(() => violations),
            (error: unknown) => restore().then(() => { throw error }),
        )
}
