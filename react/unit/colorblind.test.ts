import './util/localStorage'

import assert from 'assert/strict'
import test from 'node:test'

import Color from 'color'

import { Theme, colorThemes } from '../src/page_template/color-themes'
import { mixWithBackground } from '../src/utils/color'

// Machado, Oliveira and Fernandes (2009), severity 1, applied to linear RGB
const deficiencies = {
    protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
    tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
}

function toLinear(channel: number): number {
    const value = channel / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

function fromLinear(value: number): number {
    const clamped = Math.min(1, Math.max(0, value))
    return 255 * (clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * clamped ** (1 / 2.4) - 0.055)
}

// Returns CIELAB
function simulate(color: string, matrix: number[][]): number[] {
    const linear = Color(color).rgb().array().map(toLinear)
    return Color.rgb(matrix.map(row => fromLinear(row[0] * linear[0] + row[1] * linear[1] + row[2] * linear[2]))).lab().array()
}

// CIE76 ΔE, where about 2.3 is just noticeable
function deltaE([l1, a1, b1]: number[], [l2, a2, b2]: number[]): number {
    return Math.hypot(l1 - l2, a1 - a2, b1 - b2)
}

const minDeltaE = 20

for (const theme of ['Light Mode', 'Dark Mode'] satisfies Theme[]) {
    const colors = colorThemes(theme, true)
    const pairs = {
        'quiz correct vs incorrect': [colors.juxtastat.correct, colors.juxtastat.incorrect],
        'quiz correct vs unanswered': [colors.juxtastat.correct, colors.unselectedButton],
        'quiz incorrect vs unanswered': [colors.juxtastat.incorrect, colors.unselectedButton],
        'democratic vs republican': [colors.hueColors.blue, colors.hueColors.red],
    }
    for (const [pairName, [first, second]] of Object.entries(pairs)) {
        for (const [deficiency, matrix] of Object.entries(deficiencies)) {
            void test(`${theme}: ${pairName} under ${deficiency}`, () => {
                const distance = deltaE(simulate(first, matrix), simulate(second, matrix))
                assert(distance >= minDeltaE, `${first} vs ${second}: ΔE ${distance.toFixed(1)}`)
            })
        }
    }
}

const minContrast = 4.5

function assertContrast(what: string, text: string, background: string): void {
    const ratio = Color(text).contrast(Color(background))
    assert(ratio >= minContrast, `${what}: ${text} on ${background} is ${ratio.toFixed(2)}:1, needs ${minContrast}:1`)
}

for (const theme of ['Light Mode', 'Dark Mode'] satisfies Theme[]) {
    const colors = colorThemes(theme, true)
    const pages = [colors.background, colors.cleanBackground, colors.slightlyDifferentBackground, colors.cleanSlightlyDifferentBackground]
    const hues = Object.entries<string>({ ...colors.hueColors })

    void test(`${theme}: hue text on pages, quiz rows and its own tint`, () => {
        const quizRows = [colors.juxtastat.correct, colors.juxtastat.incorrect].map(result => mixWithBackground(result, 0.88, colors.background))
        for (const [name, hue] of hues) {
            for (const background of [...pages, ...quizRows, mixWithBackground(hue, 0.8, colors.cleanBackground)]) {
                assertContrast(`hue ${name}`, hue, background)
            }
        }
    })

    void test(`${theme}: text on the highlighted table row`, () => {
        for (const [name, text] of [['textMain', colors.textMain], ['blueLink', colors.blueLink], ...hues.map(([hueName, hue]): [string, string] => [`hue ${hueName}`, hue])]) {
            assertContrast(name, text, colors.highlight)
        }
    })

    void test(`${theme}: branding on pages`, () => {
        for (const page of pages) {
            assertContrast('brandingColor', colors.brandingColor, page)
        }
    })

    void test(`${theme}: text on comparison highlights (mixPct ${colors.mixPct})`, () => {
        const texts: [string, string][] = [['textMain', colors.textMain], ...hues.map(([name, hue]): [string, string] => [`hue ${name}`, hue])]
        for (const page of [colors.background, colors.cleanBackground]) {
            for (const [highlightName, hue] of hues) {
                const highlight = mixWithBackground(hue, colors.mixPct / 100, page)
                for (const [name, text] of texts) {
                    assertContrast(`${name} on ${highlightName} highlight`, text, highlight)
                }
            }
        }
    })

    void test(`${theme}: quiz correct text`, () => {
        assertContrast('juxtastat.correctText', colors.juxtastat.correctText, colors.juxtastat.correct)
    })

    void test(`${theme}: button text on hues`, () => {
        for (const [name, hue] of hues) {
            assertContrast(`buttonTextWhite on hue ${name}`, colors.buttonTextWhite, hue)
        }
    })
}
