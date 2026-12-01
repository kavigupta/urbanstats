import './util/localStorage'

import assert from 'assert/strict'
import test from 'node:test'

import Color from 'color'

import { Theme } from '../src/page_template/color-themes'
import { colorblindCorrect, colorblindIncorrect, colorblindThemes } from '../src/page_template/colors'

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
    const colors = colorblindThemes[theme]
    const pairs = {
        'quiz correct vs incorrect': [colorblindCorrect, colorblindIncorrect],
        'quiz correct vs unanswered': [colorblindCorrect, colors.unselectedButton],
        'quiz incorrect vs unanswered': [colorblindIncorrect, colors.unselectedButton],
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
