/* eslint-disable no-restricted-syntax -- Color constants for tests */
import assert from 'assert/strict'
import { test } from 'node:test'

import './util/localStorage'
import './util/window'
import { styleFromBasemap } from '../src/mapper/components/Colorbar'
import { colorThemes } from '../src/page_template/color-themes'

function textColor(backgroundColor: string, theme: keyof typeof colorThemes): string | undefined {
    return styleFromBasemap({ type: 'none', backgroundColor, textColor: null }, colorThemes[theme]).color
}

void test('default text is white on a dark opaque background', () => {
    assert.equal(textColor('#101010', 'Light Mode'), '#FFFFFF')
})

void test('default text is black on a light opaque background', () => {
    assert.equal(textColor('#f0f0f0', 'Dark Mode'), '#000000')
})

void test('default text for a translucent background depends on the page behind it', () => {
    // rgb(0.7, 0.3, 0.2, a=0.5)
    const translucent = '#b34c3380'
    assert.equal(textColor(translucent, 'Light Mode'), '#000000')
    assert.equal(textColor(translucent, 'Dark Mode'), '#FFFFFF')
})

void test('an explicit text colour is kept', () => {
    assert.equal(styleFromBasemap({ type: 'none', backgroundColor: '#101010', textColor: '#123456' }, colorThemes['Light Mode']).color, '#123456')
})
/* eslint-enable no-restricted-syntax */
