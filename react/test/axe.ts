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
 * color-contrast only has to pass in colorblind mode, so it runs separately with that mode switched on.
 */
export function runAxeInPage({ axeSource: source, contrast }: { axeSource: string, contrast: boolean }): Promise<AxeViolation[]> {
    if (!('axe' in window)) {
        (0, eval)(source)
    }
    const settings = (window as unknown as { testSettings: TestSettings | undefined }).testSettings
    // The main bundle creates the settings and removes the loading page, which looks the same in colorblind mode
    if ((settings === undefined) !== (document.getElementById('loading') !== null)) {
        throw new Error('testSettings should be missing on the loading page and nowhere else')
    }
    const colorblindMode = settings?.get('colorblind_mode')
    // Rerendering in the other mode can reset these
    const scrollPositions = Array.from(document.querySelectorAll('*'))
        .filter(element => element.scrollTop !== 0 || element.scrollLeft !== 0)
        .map(element => ({ element, top: element.scrollTop, left: element.scrollLeft }))
    if (contrast) {
        settings?.setSetting('colorblind_mode', true, false)
    }
    const nextFrame = (): Promise<void> => new Promise((resolve) => {
        requestAnimationFrame(() => { requestAnimationFrame(() => { resolve() }) })
    })
    // color-contrast and screenshots read the colours mid-fade otherwise. Spinners never finish, so skip infinite ones.
    const settle = (): Promise<unknown> => nextFrame().then(() => {
        const finiteAnimations = document.getAnimations().filter(animation => animation.effect?.getComputedTiming().endTime !== Infinity)
        return Promise.all(finiteAnimations.map(animation => animation.finished.catch(() => undefined)))
    })
    const restore = (): Promise<unknown> => {
        if (contrast && colorblindMode !== undefined) {
            settings?.setSetting('colorblind_mode', colorblindMode, false)
        }
        return settle().then(() => {
            scrollPositions.forEach(({ element, top, left }) => { element.scrollTo({ top, left, behavior: 'instant' }) })
            return nextFrame()
        })
    }
    return settle()
        .then(() => (window as unknown as { axe: typeof import('axe-core') }).axe.run(contrast
            ? { runOnly: ['color-contrast'], resultTypes: ['violations'], elementRef: true }
            : { rules: { 'color-contrast': { enabled: false } }, resultTypes: ['violations'], elementRef: true }))
        // Filtered before switching the mode back, which can replace elements too
        .then(results => results.violations.map(violation => ({
            id: violation.id,
            help: violation.help,
            // Elements a rerender removed while axe was running have no meaningful colours or target
            targets: violation.nodes.filter(node => node.element?.isConnected !== false).map(node => node.target.join(' ')),
        })).filter(violation => violation.targets.length > 0))
        .then(
            violations => restore().then(() => violations),
            (error: unknown) => restore().then(() => { throw error }),
        )
}
